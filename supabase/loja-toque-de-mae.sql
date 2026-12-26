-- =====================================================================
--  LOJA + PAINEL TOQUE DE MÃE — banco completo (Supabase / Postgres)
--  Cole tudo no SQL Editor do Supabase e clique em "Run".
--  Pode rodar de novo sem quebrar, e também atualiza o banco do painel
--  de novembro (status novos, estoque, fotos, endereço de entrega).
--
--  Tabelas:
--    perfis ........... quem usa o painel (admin | vendedor | pendente)
--    clientes ......... nome, WhatsApp, e-mail e endereço
--    produtos ......... catálogo da loja: preço, estoque, fotos, cores, modelos
--    pedidos .......... pedidos (novo, em andamento, enviado, concluído, cancelado)
--    itens_pedido ..... produtos de cada pedido
--    boletos .......... boletos guardados no Google Drive
--    google_conexao ... token do Google (só o servidor lê)
--  Funções que o SITE chama (anon key, sem login):
--    criar_pedido_site(dados)  grava o pedido, confere estoque e preço
--    mais_vendidos(n)          ranking para a vitrine
--  Fotos dos produtos: bucket público "produtos" no Storage (só admin envia).
--
--  Segurança: RLS ligado em TODAS as tabelas. O site não lê nem grava
--  tabela nenhuma direto, só lê produtos ativos e chama as funções acima.
--  Preço, total e estoque são decididos pelo banco, nunca pelo navegador.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. PERFIS (equipe do painel)
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null default '',
  papel      text not null default 'pendente'
             check (papel in ('admin','vendedor','pendente')),
  criado_em  timestamptz not null default now()
);

-- Funções de apoio para as políticas. security definer evita recursão
-- de RLS ao consultar a própria tabela perfis.
create or replace function public.eh_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'admin');
$$;

create or replace function public.eh_equipe()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel in ('admin','vendedor'));
$$;

-- Todo usuário novo do Auth ganha um perfil "pendente" (sem acesso).
-- O PRIMEIRO usuário criado vira admin automaticamente.
-- Desligue o cadastro público em Authentication > Sign In / Providers
-- ("Allow new users to sign up") e crie os usuários pelo painel do Supabase.
create or replace function public.criar_perfil_novo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome, papel)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.perfis where papel = 'admin') then 'pendente' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists tg_novo_usuario on auth.users;
create trigger tg_novo_usuario after insert on auth.users
  for each row execute function public.criar_perfil_novo_usuario();

-- Impede que alguém que não é admin mude o próprio papel.
create or replace function public.proteger_papel()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.papel is distinct from old.papel and auth.uid() is not null and not public.eh_admin() then
    raise exception 'Só um admin pode mudar o papel de alguém.';
  end if;
  return new;
end $$;

drop trigger if exists tg_proteger_papel on public.perfis;
create trigger tg_proteger_papel before update on public.perfis
  for each row execute function public.proteger_papel();

-- ---------------------------------------------------------------------
-- 2. CLIENTES
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(nome) between 2 and 80),
  whatsapp    text unique check (whatsapp ~ '^[0-9]{12,13}$'),
  cidade      text check (char_length(cidade) <= 80),
  observacoes text check (char_length(observacoes) <= 500),
  criado_em   timestamptz not null default now()
);
alter table public.clientes add column if not exists email       text check (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
alter table public.clientes add column if not exists cep         text check (cep is null or cep ~ '^[0-9]{8}$');
alter table public.clientes add column if not exists logradouro  text check (char_length(logradouro) <= 120);
alter table public.clientes add column if not exists numero      text check (char_length(numero) <= 20);
alter table public.clientes add column if not exists complemento text check (char_length(complemento) <= 80);
alter table public.clientes add column if not exists bairro      text check (char_length(bairro) <= 80);
alter table public.clientes add column if not exists uf          text check (uf is null or uf ~ '^[A-Z]{2}$');

-- ---------------------------------------------------------------------
-- 3. PRODUTOS (o site busca os preços daqui)
-- ---------------------------------------------------------------------
create table if not exists public.produtos (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique check (codigo ~ '^[a-z0-9_-]{2,30}$'),
  nome          text not null check (char_length(nome) between 2 and 80),
  preco         numeric(10,2) not null check (preco >= 0),
  preco_atacado numeric(10,2) check (preco_atacado >= 0),
  atacado_min   int not null default 10 check (atacado_min >= 1),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);

alter table public.produtos add column if not exists descricao  text check (char_length(descricao) <= 1500);
alter table public.produtos add column if not exists categoria  text check (categoria in ('simples','premium','faixa','duplas','acessorios','kits'));
alter table public.produtos add column if not exists estoque    int  not null default 0 check (estoque >= 0);
alter table public.produtos add column if not exists foto_url   text check (foto_url is null or foto_url ~ '^(https://|img/)');
alter table public.produtos add column if not exists cores      text[] not null default '{}';
alter table public.produtos add column if not exists modelos    text[] not null default '{}';
alter table public.produtos add column if not exists duas_cores boolean not null default false;  -- pede cor da faixa
alter table public.produtos add column if not exists destaque   boolean not null default false;  -- aparece em "Mais vendidos"
alter table public.produtos add column if not exists ordem      int not null default 100;
alter table public.produtos add column if not exists atualizado_em timestamptz not null default now();

-- Catálogo inicial (mesmos preços do site antigo). Rodar de novo NÃO apaga
-- o que você mudou no painel: só preenche o que estiver vazio.
-- [TROCAR] estoques iniciais e o preço do kit.
with cores_base(lista) as (values (array['Rosa bebê','Rosa antigo','Lilás','Roxo','Vinho','Vermelho','Nude','Marrom','Dourado','Verde oliva','Petróleo','Azul sereno','Cinza','Preto','Branco']))
insert into public.produtos (codigo, nome, preco, preco_atacado, atacado_min, categoria, descricao, estoque, foto_url, cores, modelos, duas_cores, destaque, ordem)
select v.codigo, v.nome, v.preco, v.preco_atacado, 10, v.categoria, v.descricao, v.estoque, v.foto,
       case when v.usa_cores then (select lista from cores_base) else '{}' end, v.modelos, v.duas, v.destaque, v.ordem
from (values
  ('simples','Touca Simples',10.00,12.00,'simples','Touca de cetim costurada à mão, com elástico macio que não marca a testa. Protege os cachos e o alisado durante a noite e evita o frizz. Escolha a cor que combina com você.',20,'img/touca-simples.webp',true,array['Padrão','G (cabelo volumoso)'],false,true,1),
  ('dupla','Touca Faixa Dupla Cor',20.00,12.00,'faixa','Touca de cetim com faixa e forro em uma segunda cor. Você escolhe as duas cores e monta a combinação do seu jeito. Acabamento reforçado e elástico confortável.',20,'img/touca-dupla.webp',true,array['Padrão','G (cabelo volumoso)'],true,true,2),
  ('xuxinha','Xuxinha de Cetim',3.00,null,'acessorios','Xuxinha de cetim que prende sem quebrar nem marcar o cabelo. Ótima para o dia a dia e para dormir com o cabelo preso.',40,'img/xuxinha.webp',true,array[]::text[],false,true,3),
  ('kit-touca-xuxinha','Kit Touca + Xuxinha',12.00,null,'kits','Touca de cetim com xuxinhas combinando. Um presente pronto para quem cuida do cabelo.',10,'img/galeria-1.webp',true,array['Padrão','G (cabelo volumoso)'],false,false,4),
  ('premium-nude-nude','Premium Nude & Nude',20.00,null,'premium','Touca de cetim nude por fora e por dentro. Discreta e elegante, combina com qualquer look.',8,'img/premium-1.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,10),
  ('premium-lilas-lilas','Premium Lilás & Lilás',20.00,null,'premium','Touca toda em cetim lilás, delicada e cheia de brilho.',8,'img/premium-2.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,11),
  ('premium-rosa-lilas','Premium Rosa & Lilás',20.00,null,'premium','Cetim rosa por fora com faixa lilás. Uma combinação suave e feminina.',8,'img/premium-3.webp',false,array['Padrão','G (cabelo volumoso)'],false,true,12),
  ('premium-petroleo-cinza','Premium Petróleo & Cinza',20.00,null,'premium','Petróleo intenso com faixa cinza. Moderna e marcante.',8,'img/premium-4.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,13),
  ('premium-nude-vinho','Premium Nude & Vinho',20.00,null,'premium','Nude com detalhe vinho. Clássica e sofisticada.',8,'img/premium-5.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,14),
  ('premium-petroleo-petroleo','Premium Petróleo & Petróleo',20.00,null,'premium','Toda em cetim petróleo, com brilho profundo.',8,'img/premium-6.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,15),
  ('premium-preto-petroleo','Premium Preto & Petróleo',20.00,null,'premium','Preto por fora e faixa petróleo. Elegante e cheia de personalidade.',8,'img/premium-7.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,16),
  ('premium-rosa-rosa','Premium Rosa & Rosa',20.00,null,'premium','Toda em cetim rosa, a queridinha das clientes.',8,'img/premium-8.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,17),
  ('premium-preto-cinza','Premium Preto & Cinza',20.00,null,'premium','Preto com faixa cinza. Sóbria e fácil de combinar.',8,'img/premium-9.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,18),
  ('premium-roxo-branco','Premium Roxo & Branco',20.00,null,'premium','Roxo vibrante com faixa clara.',8,'img/premium-10.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,19),
  ('premium-roxo-vinho','Premium Roxo & Vinho',20.00,null,'premium','Roxo com faixa vinho, um tom sobre tom elegante.',8,'img/premium-11.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,20),
  ('premium-marrom-nude','Premium Marrom & Nude',20.00,null,'premium','Marrom chocolate com faixa nude.',8,'img/premium-12.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,21),
  ('premium-preto-preto','Premium Preto & Preto',20.00,null,'premium','Toda em cetim preto. Básica que nunca sai de moda.',8,'img/premium-13.webp',false,array['Padrão','G (cabelo volumoso)'],false,false,22)
) as v(codigo,nome,preco,preco_atacado,categoria,descricao,estoque,foto,usa_cores,modelos,duas,destaque,ordem)
on conflict (codigo) do update set
  categoria = coalesce(public.produtos.categoria, excluded.categoria),
  descricao = coalesce(public.produtos.descricao, excluded.descricao),
  foto_url  = coalesce(public.produtos.foto_url,  excluded.foto_url),
  cores     = case when cardinality(public.produtos.cores) = 0 then excluded.cores else public.produtos.cores end,
  modelos   = case when cardinality(public.produtos.modelos) = 0 then excluded.modelos else public.produtos.modelos end,
  duas_cores = public.produtos.duas_cores or excluded.duas_cores,
  destaque  = public.produtos.destaque or excluded.destaque,
  ordem     = case when public.produtos.ordem = 100 then excluded.ordem else public.produtos.ordem end,
  estoque   = case when public.produtos.estoque = 0 then excluded.estoque else public.produtos.estoque end;

-- cores novas das artes Nuvella (25/12): touca simples, faixa, xuxinha e kit; só acrescenta as que faltam
update public.produtos p
   set cores = p.cores || coalesce((select array_agg(c order by o)
                 from unnest(array['Pink','Pérola','Chocolate','Caramelo','Turquesa','Pêssego','Prata','Marinho','Azul céu','Esmeralda','Champanhe']) with ordinality as t(c, o)
                where not (c = any(p.cores))), '{}')
 where p.codigo in ('simples','dupla','xuxinha','kit-touca-xuxinha');

update public.produtos set descricao = 'Touca de cetim com xuxinhas combinando. Um presente pronto para quem cuida do cabelo.'
 where codigo = 'kit-touca-xuxinha' and descricao like '%[TROCAR]%';

-- o produto genérico "premium" do painel antigo dá lugar às 13 combinações
update public.produtos set ativo = false, categoria = coalesce(categoria,'premium')
 where codigo = 'premium';

-- ---------------------------------------------------------------------
-- 4. PEDIDOS
-- ---------------------------------------------------------------------
create table if not exists public.pedidos (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity (start with 1001) unique,
  cliente_id       uuid not null references public.clientes(id) on delete restrict,
  vendedor_id      uuid references public.perfis(id) on delete set null,
  origem           text not null default 'painel' check (origem in ('site','painel')),
  status           text not null default 'novo'
                   check (status in ('novo','em_andamento','pronto','enviado','concluido','cancelado')),
  prazo_tipo       text not null default 'flexivel' check (prazo_tipo in ('flexivel','data')),
  prazo_entrega    date,
  entrega_em       timestamptz,             -- horário combinado (vai para o Google Agenda)
  prioridade       boolean not null default false,
  local_entrega    text check (local_entrega in ('fortaleza','fora')),
  cidade           text check (char_length(cidade) <= 80),
  pagamento        text check (pagamento in ('Pix','Cartão','Boleto','Dinheiro')),
  observacoes      text check (char_length(observacoes) <= 1000),
  total            numeric(10,2) not null default 0,   -- calculado pelo banco
  google_evento_id text,
  concluido_em     timestamptz,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  check (prazo_tipo = 'flexivel' or prazo_entrega is not null)
);
-- Atualiza o banco de novembro: status novos, entrega e rastreio
alter table public.pedidos drop constraint if exists pedidos_status_check;
update public.pedidos set status = 'em_andamento' where status = 'atrasado';
alter table public.pedidos add constraint pedidos_status_check
  check (status in ('novo','em_andamento','pronto','enviado','concluido','cancelado'));
alter table public.pedidos alter column status set default 'novo';
alter table public.pedidos add column if not exists entrega_tipo     text check (entrega_tipo in ('retirada','entrega_local','envio'));
alter table public.pedidos add column if not exists endereco_entrega text check (char_length(endereco_entrega) <= 400);
alter table public.pedidos add column if not exists codigo_rastreio  text check (char_length(codigo_rastreio) <= 40);
alter table public.pedidos add column if not exists enviado_em       timestamptz;
alter table public.pedidos add column if not exists estoque_baixado  boolean not null default true;
-- 23/12: pagar agora ou ao receber, e as etapas que a cliente acompanha
alter table public.pedidos add column if not exists pagamento_quando text check (pagamento_quando in ('agora','na_entrega'));
alter table public.pedidos add column if not exists producao_em      timestamptz;
alter table public.pedidos add column if not exists pronto_em        timestamptz;

create index if not exists idx_pedidos_criado   on public.pedidos (criado_em desc);
create index if not exists idx_pedidos_status   on public.pedidos (status);
create index if not exists idx_pedidos_cliente  on public.pedidos (cliente_id);
create index if not exists idx_pedidos_vendedor on public.pedidos (vendedor_id);

-- ---------------------------------------------------------------------
-- 5. ITENS DO PEDIDO
-- ---------------------------------------------------------------------
create table if not exists public.itens_pedido (
  id            uuid primary key default gen_random_uuid(),
  pedido_id     uuid not null references public.pedidos(id) on delete cascade,
  produto_id    uuid references public.produtos(id) on delete set null,
  produto_nome  text not null check (char_length(produto_nome) between 1 and 80),
  cor           text check (char_length(cor) <= 60),
  cor2          text check (char_length(cor2) <= 60),
  qtd           int not null check (qtd between 1 and 999),
  atacado       boolean not null default false,
  modelo        text check (char_length(modelo) <= 60),
  preco_unit    numeric(10,2) not null default 0 check (preco_unit >= 0),
  subtotal      numeric(12,2) generated always as (qtd * preco_unit) stored,
  criado_em     timestamptz not null default now()
);
alter table public.itens_pedido add column if not exists modelo text check (char_length(modelo) <= 60);
create index if not exists idx_itens_pedido on public.itens_pedido (pedido_id);

-- ---------------------------------------------------------------------
-- 6. BOLETOS (arquivo fica no Google Drive)
-- ---------------------------------------------------------------------
create table if not exists public.boletos (
  id             uuid primary key default gen_random_uuid(),
  pedido_id      uuid references public.pedidos(id) on delete set null,
  cliente_id     uuid references public.clientes(id) on delete set null,
  valor          numeric(10,2) not null check (valor >= 0),
  vencimento     date not null,
  status         text not null default 'pendente'
                 check (status in ('pendente','pago','vencido','cancelado')),
  nome_arquivo   text check (char_length(nome_arquivo) <= 120),
  drive_file_id  text,
  drive_link     text check (drive_link is null or drive_link like 'https://%'),
  criado_por     uuid references public.perfis(id) on delete set null,
  criado_em      timestamptz not null default now()
);
create index if not exists idx_boletos_pedido on public.boletos (pedido_id);

-- ---------------------------------------------------------------------
-- 7. CONEXÃO COM O GOOGLE (só as Edge Functions leem, via service_role)
-- ---------------------------------------------------------------------
create table if not exists public.google_conexao (
  id             int primary key default 1 check (id = 1),
  email          text,
  refresh_token  text not null,
  calendar_id    text not null default 'primary',
  drive_pasta_id text,
  conectado_em   timestamptz not null default now()
);

create table if not exists public.oauth_estados (
  state      text primary key,
  user_id    uuid not null,
  criado_em  timestamptz not null default now()
);

-- =====================================================================
-- REGRAS DE NEGÓCIO NO BANCO (o front não decide preço nem total)
-- =====================================================================

-- Preço do item: vem do catálogo. Atacado vale quando qtd >= atacado_min
-- (e nunca deixa mais caro). Só admin pode dar um preço diferente.
create or replace function public.definir_preco_item()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p public.produtos%rowtype;
  preco_catalogo numeric(10,2);
begin
  if new.produto_id is not null then
    select * into p from public.produtos where id = new.produto_id;
    if not found then raise exception 'Produto não encontrado.'; end if;
    preco_catalogo := p.preco;
    -- atacado é automático: a partir da quantidade mínima vale o preço de atacado
    new.atacado := p.preco_atacado is not null and new.qtd >= p.atacado_min;
    if new.atacado then
      preco_catalogo := least(p.preco_atacado, p.preco);
    end if;
    if new.produto_nome is null or new.produto_nome = '' then new.produto_nome := p.nome; end if;
    -- admin pode ajustar o preço (desconto, frete embutido etc.)
    if not public.eh_admin() or new.preco_unit is null or new.preco_unit = 0 then
      new.preco_unit := preco_catalogo;
    end if;
  elsif not public.eh_admin() then
    raise exception 'Escolha um produto do catálogo.';
  end if;
  return new;
end $$;

drop trigger if exists tg_preco_item on public.itens_pedido;
create trigger tg_preco_item before insert or update on public.itens_pedido
  for each row execute function public.definir_preco_item();

-- Total do pedido = soma dos itens, sempre recalculado no banco.
create or replace function public.ajustar_pedido()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.total := 0;
  else
    new.total := coalesce((select sum(subtotal) from public.itens_pedido where pedido_id = new.id), 0);
  end if;
  -- guarda quando cada etapa começou (aparece no "Acompanhe seu pedido")
  if new.status in ('em_andamento','pronto','enviado','concluido') and new.producao_em is null then
    new.producao_em := now();
  end if;
  if new.status in ('pronto','enviado','concluido') and new.pronto_em is null then
    new.pronto_em := now();
  end if;
  if new.status = 'enviado' and (tg_op = 'INSERT' or old.status is distinct from 'enviado') then
    new.enviado_em := coalesce(new.enviado_em, now());
  end if;
  if new.status = 'concluido' and (tg_op = 'INSERT' or old.status is distinct from 'concluido') then
    new.concluido_em := now();
  elsif new.status <> 'concluido' then
    new.concluido_em := null;
  end if;
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists tg_ajustar_pedido on public.pedidos;
create trigger tg_ajustar_pedido before insert or update on public.pedidos
  for each row execute function public.ajustar_pedido();

create or replace function public.itens_mudaram()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- "toca" o pedido para o gatilho acima recalcular o total
  update public.pedidos set atualizado_em = now()
   where id = coalesce(new.pedido_id, old.pedido_id);
  if tg_op = 'UPDATE' and new.pedido_id is distinct from old.pedido_id then
    update public.pedidos set atualizado_em = now() where id = old.pedido_id;
  end if;
  return null;
end $$;

drop trigger if exists tg_itens_mudaram on public.itens_pedido;
create trigger tg_itens_mudaram after insert or update or delete on public.itens_pedido
  for each row execute function public.itens_mudaram();

-- Vendedor não pode passar o pedido para outra pessoa.
create or replace function public.proteger_vendedor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.eh_admin()
     and new.vendedor_id is distinct from old.vendedor_id then
    raise exception 'Só um admin pode mudar o responsável do pedido.';
  end if;
  return new;
end $$;

drop trigger if exists tg_proteger_vendedor on public.pedidos;
create trigger tg_proteger_vendedor before update on public.pedidos
  for each row execute function public.proteger_vendedor();

-- ---------------------------------------------------------------------
-- ESTOQUE: baixa sozinho quando um item entra num pedido, volta quando
-- o item sai ou o pedido é cancelado, e baixa de novo se o pedido for
-- reaberto. Se faltar peça, o banco recusa com uma mensagem clara.
-- ---------------------------------------------------------------------
create or replace function public.mexer_estoque(p_produto uuid, p_delta int)
returns void language plpgsql security definer set search_path = public as $$
declare v_estoque int; v_nome text;
begin
  if p_produto is null or p_delta = 0 then return; end if;
  update public.produtos set estoque = estoque + p_delta, atualizado_em = now()
   where id = p_produto and estoque + p_delta >= 0
  returning estoque into v_estoque;
  if not found then
    select estoque, nome into v_estoque, v_nome from public.produtos where id = p_produto;
    if found then
      raise exception 'Estoque insuficiente de %: restam % peça(s).', v_nome, v_estoque;
    end if;
  end if;
end $$;
revoke all on function public.mexer_estoque(uuid, int) from public, anon, authenticated;

create or replace function public.estoque_itens()
returns trigger language plpgsql security definer set search_path = public as $$
declare ativo_antigo boolean; ativo_novo boolean;
begin
  if tg_op in ('UPDATE','DELETE') then
    select status <> 'cancelado' into ativo_antigo from public.pedidos where id = old.pedido_id;
    if coalesce(ativo_antigo, false) then perform public.mexer_estoque(old.produto_id, old.qtd); end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    select status <> 'cancelado' into ativo_novo from public.pedidos where id = new.pedido_id;
    if coalesce(ativo_novo, false) then perform public.mexer_estoque(new.produto_id, -new.qtd); end if;
  end if;
  return null;
end $$;

drop trigger if exists tg_estoque_itens on public.itens_pedido;
create trigger tg_estoque_itens after insert or delete or update of qtd, produto_id, pedido_id on public.itens_pedido
  for each row execute function public.estoque_itens();

create or replace function public.estoque_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare i record; sinal int;
begin
  if (old.status = 'cancelado') = (new.status = 'cancelado') then return new; end if;
  sinal := case when new.status = 'cancelado' then 1 else -1 end;  -- cancelou devolve, reabriu baixa
  for i in select produto_id, qtd from public.itens_pedido where pedido_id = new.id loop
    perform public.mexer_estoque(i.produto_id, sinal * i.qtd);
  end loop;
  return new;
end $$;

drop trigger if exists tg_estoque_status on public.pedidos;
create trigger tg_estoque_status after update of status on public.pedidos
  for each row execute function public.estoque_status();

-- painel antigo chamava esta função; agora "atrasado" é calculado na tela
drop function if exists public.marcar_atrasados();

-- =====================================================================
-- PEDIDO VINDO DO SITE (chamado pela anon key, sem login)
-- =====================================================================
create or replace function public.criar_pedido_site(dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nome      text := btrim(coalesce(dados->>'nome', ''));
  v_zap       text := regexp_replace(coalesce(dados->>'whatsapp', ''), '\D', '', 'g');
  v_email     text := nullif(lower(btrim(coalesce(dados->>'email', ''))), '');
  v_entrega   text := coalesce(nullif(dados->>'entrega_tipo', ''), 'entrega_local');
  v_end       jsonb := coalesce(dados->'endereco', '{}'::jsonb);
  v_cep       text := nullif(regexp_replace(coalesce(v_end->>'cep', ''), '\D', '', 'g'), '');
  v_rua       text := nullif(btrim(coalesce(v_end->>'logradouro', '')), '');
  v_num       text := nullif(btrim(coalesce(v_end->>'numero', '')), '');
  v_compl     text := nullif(btrim(coalesce(v_end->>'complemento', '')), '');
  v_bairro    text := nullif(btrim(coalesce(v_end->>'bairro', '')), '');
  v_cidade    text := nullif(btrim(coalesce(v_end->>'cidade', '')), '');
  v_uf        text := nullif(upper(btrim(coalesce(v_end->>'uf', ''))), '');
  v_endereco  text;
  v_pag       text := nullif(dados->>'pagamento', '');
  v_quando    text := nullif(dados->>'pagamento_quando', '');
  v_obs       text := nullif(btrim(coalesce(dados->>'observacoes', '')), '');
  v_itens     jsonb := coalesce(dados->'itens', '[]'::jsonb);
  v_cliente   uuid;
  v_pedido    public.pedidos%rowtype;
  v_item      jsonb;
  v_prod      public.produtos%rowtype;
  v_qtd       int;
  v_cor       text; v_cor2 text; v_modelo text;
begin
  -- honeypot: campo escondido que só robô preenche
  if coalesce(dados->>'site', '') <> '' then raise exception 'Pedido recusado.'; end if;

  -- limite contra spam: 30 pedidos do site a cada 10 min no total
  if (select count(*) from public.pedidos
       where origem = 'site' and criado_em > now() - interval '10 minutes') >= 30 then
    raise exception 'Muitos pedidos agora. Tente de novo em alguns minutos.';
  end if;

  -- dados da cliente
  if char_length(v_nome) not between 2 and 80 then raise exception 'Escreva seu nome (2 a 80 letras).'; end if;
  if char_length(v_zap) in (10, 11) then v_zap := '55' || v_zap; end if;
  if v_zap !~ '^55[0-9]{10,11}$' then
    raise exception 'WhatsApp inválido. Use DDD + número, ex: (85) 99999-9999.';
  end if;
  if v_email is not null and (char_length(v_email) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'E-mail inválido.';
  end if;
  if (select count(*) from public.pedidos p join public.clientes c on c.id = p.cliente_id
       where c.whatsapp = v_zap and p.origem = 'site'
         and p.criado_em > now() - interval '1 hour') >= 5 then
    raise exception 'Você já enviou vários pedidos agora. Fale com a gente no WhatsApp.';
  end if;

  -- entrega
  -- a loja não faz mais retirada no ateliê (pedido do Kaleb, 23/12)
  if v_entrega not in ('entrega_local', 'envio') then raise exception 'Escolha entrega em Fortaleza ou envio pelos Correios.'; end if;
  if v_entrega <> 'retirada' then
    if v_rua is null or v_num is null or v_bairro is null or v_cidade is null then
      raise exception 'Preencha o endereço de entrega: rua, número, bairro e cidade.';
    end if;
    if v_entrega = 'envio' and (v_cep is null or v_cep !~ '^[0-9]{8}$') then raise exception 'CEP inválido (8 números).'; end if;
    if v_uf is not null and v_uf !~ '^[A-Z]{2}$' then raise exception 'Estado inválido (use a sigla, ex: CE).'; end if;
    if char_length(v_rua) > 120 or char_length(v_num) > 20 or char_length(coalesce(v_compl,'')) > 80
       or char_length(v_bairro) > 80 or char_length(v_cidade) > 80 then
      raise exception 'Endereço muito longo.';
    end if;
    v_endereco := concat_ws(', ', v_rua, v_num, v_compl, v_bairro, v_cidade || coalesce(' - ' || v_uf, ''),
                            case when v_cep is not null then 'CEP ' || substr(v_cep,1,5) || '-' || substr(v_cep,6) end);
  end if;
  if v_pag is null or v_pag not in ('Pix', 'Cartão', 'Boleto', 'Dinheiro') then raise exception 'Escolha a forma de pagamento.'; end if;
  if v_quando is null or v_quando not in ('agora', 'na_entrega') then raise exception 'Escolha se vai pagar agora ou quando receber.'; end if;
  if v_pag = 'Dinheiro' and v_quando = 'agora' then v_quando := 'na_entrega'; end if;
  if char_length(v_obs) > 1000 then v_obs := left(v_obs, 1000); end if;
  if jsonb_typeof(v_itens) <> 'array' or jsonb_array_length(v_itens) not between 1 and 30 then
    raise exception 'O carrinho precisa ter de 1 a 30 itens.';
  end if;

  -- cliente: reaproveita pelo WhatsApp e só completa o que estiver vazio
  insert into public.clientes (nome, whatsapp, email, cep, logradouro, numero, complemento, bairro, cidade, uf)
  values (v_nome, v_zap, v_email, v_cep, v_rua, v_num, v_compl, v_bairro, v_cidade, v_uf)
  on conflict (whatsapp) do update set
     email = coalesce(public.clientes.email, excluded.email),
     cep = coalesce(public.clientes.cep, excluded.cep),
     logradouro = coalesce(public.clientes.logradouro, excluded.logradouro),
     numero = coalesce(public.clientes.numero, excluded.numero),
     complemento = coalesce(public.clientes.complemento, excluded.complemento),
     bairro = coalesce(public.clientes.bairro, excluded.bairro),
     cidade = coalesce(public.clientes.cidade, excluded.cidade),
     uf = coalesce(public.clientes.uf, excluded.uf)
  returning id into v_cliente;

  insert into public.pedidos (cliente_id, origem, status, prazo_tipo, entrega_tipo, endereco_entrega,
                              local_entrega, cidade, pagamento, pagamento_quando, observacoes)
  values (v_cliente, 'site', 'novo', 'flexivel', v_entrega, v_endereco,
          case when v_entrega = 'envio' then 'fora' else 'fortaleza' end, v_cidade, v_pag, v_quando, v_obs)
  returning * into v_pedido;

  for v_item in select * from jsonb_array_elements(v_itens) loop
    select * into v_prod from public.produtos where codigo = v_item->>'codigo' and ativo;
    if not found then raise exception 'Produto indisponível: %', left(coalesce(v_item->>'codigo', '?'), 40); end if;
    begin v_qtd := (v_item->>'qtd')::int; exception when others then raise exception 'Quantidade inválida.'; end;
    if v_qtd is null or v_qtd not between 1 and 999 then raise exception 'Quantidade inválida.'; end if;

    v_cor := left(nullif(btrim(coalesce(v_item->>'cor', '')), ''), 60);
    v_cor2 := case when v_prod.duas_cores then left(nullif(btrim(coalesce(v_item->>'cor2', '')), ''), 60) end;
    v_modelo := left(nullif(btrim(coalesce(v_item->>'modelo', '')), ''), 60);
    if cardinality(v_prod.cores) > 0 then
      if v_cor is null or not (v_cor = any(v_prod.cores)) then raise exception 'Escolha uma cor válida para %.', v_prod.nome; end if;
      if v_prod.duas_cores and (v_cor2 is null or not (v_cor2 = any(v_prod.cores))) then
        raise exception 'Escolha a cor da faixa de %.', v_prod.nome;
      end if;
    else
      v_cor := null;
    end if;
    if cardinality(v_prod.modelos) > 0 then
      if v_modelo is null or not (v_modelo = any(v_prod.modelos)) then raise exception 'Escolha o modelo de %.', v_prod.nome; end if;
    else
      v_modelo := null;
    end if;

    -- preço vem do catálogo (gatilho tg_preco_item); estoque baixa no gatilho tg_estoque_itens
    insert into public.itens_pedido (pedido_id, produto_id, produto_nome, cor, cor2, modelo, qtd)
    values (v_pedido.id, v_prod.id, v_prod.nome, v_cor, v_cor2, v_modelo, v_qtd);
  end loop;

  select * into v_pedido from public.pedidos where id = v_pedido.id;
  return jsonb_build_object(
    'numero', v_pedido.numero,
    'total', v_pedido.total,
    'itens', (select jsonb_agg(jsonb_build_object('produto', produto_nome, 'cor', cor, 'cor2', cor2, 'modelo', modelo,
                                                  'qtd', qtd, 'preco_unit', preco_unit, 'subtotal', subtotal) order by criado_em)
                from public.itens_pedido where pedido_id = v_pedido.id)
  );
end $$;

-- Vitrine "Mais vendidos": só o código e a quantidade, nada de cliente.
create or replace function public.mais_vendidos(n int default 4)
returns table (codigo text, vendidos bigint)
language sql stable security definer set search_path = public as $$
  select pr.codigo, sum(i.qtd)::bigint
    from public.itens_pedido i
    join public.pedidos  p  on p.id = i.pedido_id and p.status <> 'cancelado'
                           and p.criado_em > now() - interval '120 days'
    join public.produtos pr on pr.id = i.produto_id and pr.ativo
   group by pr.codigo
   order by 2 desc
   limit least(greatest(coalesce(n, 4), 1), 12);
$$;

-- =====================================================================
-- PLANILHA AUTOMÁTICA (uma linha por item; respeita o RLS de quem lê)
-- =====================================================================
drop view if exists public.planilha_pedidos;
create view public.planilha_pedidos
with (security_invoker = true) as
select
  p.numero                 as numero_pedido,
  p.criado_em              as data_pedido,
  c.nome                   as cliente,
  i.produto_nome           as produto,
  concat_ws(' / ', i.cor, i.cor2) as cor,
  i.modelo                 as modelo,
  i.qtd                    as quantidade,
  i.preco_unit             as valor_unitario,
  i.subtotal               as valor,
  p.status,
  p.prazo_entrega,
  p.origem
from public.itens_pedido i
join public.pedidos  p on p.id = i.pedido_id
join public.clientes c on c.id = p.cliente_id;

-- Faturamento mensal conferido no banco (não conta cancelados).
create or replace function public.resumo_mensal(meses int default 12)
returns table (mes date, faturamento numeric, concluido numeric, em_aberto numeric, pedidos bigint)
language sql stable security invoker set search_path = public as $$
  with m as (
    select generate_series(
      date_trunc('month', now() at time zone 'America/Fortaleza') - make_interval(months => greatest(meses, 1) - 1),
      date_trunc('month', now() at time zone 'America/Fortaleza'),
      interval '1 month')::date as mes
  )
  select m.mes,
         coalesce(sum(p.total) filter (where p.status <> 'cancelado'), 0),
         coalesce(sum(p.total) filter (where p.status = 'concluido'), 0),
         coalesce(sum(p.total) filter (where p.status in ('novo','em_andamento','pronto','enviado')), 0),
         count(p.id) filter (where p.status <> 'cancelado')
    from m
    left join public.pedidos p
      on date_trunc('month', p.criado_em at time zone 'America/Fortaleza')::date = m.mes
   group by m.mes
   order by m.mes;
$$;

-- =====================================================================
-- RLS — TODAS AS TABELAS
-- =====================================================================
alter table public.perfis         enable row level security;
alter table public.clientes       enable row level security;
alter table public.produtos       enable row level security;
alter table public.pedidos        enable row level security;
alter table public.itens_pedido   enable row level security;
alter table public.boletos        enable row level security;
alter table public.google_conexao enable row level security;
alter table public.oauth_estados  enable row level security;

-- perfis: cada um vê o seu; admin vê e edita todos
drop policy if exists perfis_ler    on public.perfis;
drop policy if exists perfis_editar on public.perfis;
create policy perfis_ler    on public.perfis for select to authenticated
  using (id = auth.uid() or public.eh_admin());
create policy perfis_editar on public.perfis for update to authenticated
  using (id = auth.uid() or public.eh_admin())
  with check (id = auth.uid() or public.eh_admin());

-- clientes: equipe lê, cadastra e edita; só admin apaga
drop policy if exists clientes_ler     on public.clientes;
drop policy if exists clientes_criar   on public.clientes;
drop policy if exists clientes_editar  on public.clientes;
drop policy if exists clientes_apagar  on public.clientes;
create policy clientes_ler    on public.clientes for select to authenticated using (public.eh_equipe());
create policy clientes_criar  on public.clientes for insert to authenticated with check (public.eh_equipe());
create policy clientes_editar on public.clientes for update to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());
create policy clientes_apagar on public.clientes for delete to authenticated using (public.eh_admin());

-- produtos: o site (anon) lê só os ativos; equipe lê todos; admin edita
drop policy if exists produtos_site   on public.produtos;
drop policy if exists produtos_equipe on public.produtos;
drop policy if exists produtos_admin  on public.produtos;
create policy produtos_site   on public.produtos for select to anon using (ativo);
create policy produtos_equipe on public.produtos for select to authenticated using (ativo or public.eh_equipe());
create policy produtos_admin  on public.produtos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- pedidos: admin vê tudo; vendedor só os próprios
drop policy if exists pedidos_ler    on public.pedidos;
drop policy if exists pedidos_criar  on public.pedidos;
drop policy if exists pedidos_editar on public.pedidos;
drop policy if exists pedidos_apagar on public.pedidos;
create policy pedidos_ler on public.pedidos for select to authenticated
  using (public.eh_admin() or (public.eh_equipe() and vendedor_id = auth.uid()));
create policy pedidos_criar on public.pedidos for insert to authenticated
  with check (origem = 'painel' and (public.eh_admin() or (public.eh_equipe() and vendedor_id = auth.uid())));
create policy pedidos_editar on public.pedidos for update to authenticated
  using (public.eh_admin() or (public.eh_equipe() and vendedor_id = auth.uid()))
  with check (public.eh_admin() or (public.eh_equipe() and vendedor_id = auth.uid()));
create policy pedidos_apagar on public.pedidos for delete to authenticated using (public.eh_admin());

-- itens: seguem o pedido
drop policy if exists itens_ler    on public.itens_pedido;
drop policy if exists itens_gravar on public.itens_pedido;
create policy itens_ler on public.itens_pedido for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id));
create policy itens_gravar on public.itens_pedido for all to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id))
  with check (exists (select 1 from public.pedidos p where p.id = pedido_id));

-- boletos: admin tudo; vendedor lê os boletos dos próprios pedidos
drop policy if exists boletos_ler   on public.boletos;
drop policy if exists boletos_admin on public.boletos;
create policy boletos_ler on public.boletos for select to authenticated
  using (public.eh_admin() or exists (select 1 from public.pedidos p where p.id = pedido_id));
create policy boletos_admin on public.boletos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- google_conexao e oauth_estados: RLS ligado e NENHUMA política =
-- ninguém lê pelo navegador. Só a service_role (Edge Function) acessa.

-- Permissões de base: o site (anon) não toca nas tabelas
revoke all on public.perfis, public.clientes, public.pedidos, public.itens_pedido,
              public.boletos, public.google_conexao, public.oauth_estados,
              public.planilha_pedidos from anon;
revoke all on public.google_conexao, public.oauth_estados from authenticated;
revoke all on public.produtos from anon;
grant select (id, codigo, nome, preco, preco_atacado, atacado_min, ativo, descricao, categoria, estoque, foto_url, cores, modelos, duas_cores, destaque, ordem) on public.produtos to anon;

revoke all on function public.criar_pedido_site(jsonb) from public;
grant execute on function public.criar_pedido_site(jsonb) to anon, authenticated;
revoke all on function public.mais_vendidos(int) from public;
grant execute on function public.mais_vendidos(int) to anon, authenticated;
revoke all on function public.resumo_mensal(int) from public, anon;
grant execute on function public.resumo_mensal(int) to authenticated;

-- =====================================================================
-- ACOMPANHE SEU PEDIDO (a cliente informa nº do pedido + WhatsApp)
-- Devolve só a situação, as datas das etapas e os itens. Nada de
-- endereço, e-mail ou dados de outras clientes.
-- =====================================================================
create or replace function public.acompanhar_pedido(p_numero bigint, p_whatsapp text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_zap text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_p   public.pedidos%rowtype;
begin
  if char_length(v_zap) in (10, 11) then v_zap := '55' || v_zap; end if;
  if p_numero is null or v_zap !~ '^55[0-9]{10,11}$' then return null; end if;
  select p.* into v_p from public.pedidos p join public.clientes c on c.id = p.cliente_id
   where p.numero = p_numero and c.whatsapp = v_zap;
  if not found then return null; end if;   -- mesma resposta para "não existe" e "WhatsApp errado"
  return jsonb_build_object(
    'numero', v_p.numero, 'status', v_p.status, 'total', v_p.total,
    'entrega_tipo', v_p.entrega_tipo, 'codigo_rastreio', v_p.codigo_rastreio,
    'pagamento', v_p.pagamento, 'pagamento_quando', v_p.pagamento_quando,
    'criado_em', v_p.criado_em, 'producao_em', v_p.producao_em, 'pronto_em', v_p.pronto_em,
    'enviado_em', v_p.enviado_em, 'concluido_em', v_p.concluido_em, 'prazo_entrega', v_p.prazo_entrega,
    'itens', (select jsonb_agg(jsonb_build_object('produto', produto_nome, 'qtd', qtd, 'cor', cor, 'cor2', cor2, 'modelo', modelo) order by criado_em)
                from public.itens_pedido where pedido_id = v_p.id)
  );
end $$;
revoke all on function public.acompanhar_pedido(bigint, text) from public;
grant execute on function public.acompanhar_pedido(bigint, text) to anon, authenticated;

-- =====================================================================
-- OPINIÕES DAS CLIENTES (enviadas pelo site, aparecem na hora;
-- o admin esconde pelo painel se precisar)
-- =====================================================================
create table if not exists public.avaliacoes_loja (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(nome) between 2 and 60),
  cidade      text check (char_length(cidade) <= 60),
  nota        smallint not null check (nota between 1 and 5),
  comentario  text not null check (char_length(comentario) between 10 and 600),
  produto     text check (char_length(produto) <= 80),
  publicado   boolean not null default true,
  criado_em   timestamptz not null default now()
);
create index if not exists idx_avaliacoes_loja_criado on public.avaliacoes_loja (criado_em desc);
alter table public.avaliacoes_loja enable row level security;
revoke all on public.avaliacoes_loja from anon;
drop policy if exists avaliacoes_equipe on public.avaliacoes_loja;
drop policy if exists avaliacoes_admin  on public.avaliacoes_loja;
create policy avaliacoes_equipe on public.avaliacoes_loja for select to authenticated using (public.eh_equipe());
create policy avaliacoes_admin  on public.avaliacoes_loja for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create or replace function public.enviar_avaliacao(dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nome text := btrim(coalesce(dados->>'nome', ''));
  v_cid  text := nullif(btrim(coalesce(dados->>'cidade', '')), '');
  v_com  text := btrim(coalesce(dados->>'comentario', ''));
  v_prod text := nullif(btrim(coalesce(dados->>'produto', '')), '');
  v_nota int;
  v_id   uuid;
begin
  if coalesce(dados->>'site', '') <> '' then raise exception 'Opinião recusada.'; end if;  -- honeypot
  begin v_nota := (dados->>'nota')::int; exception when others then v_nota := null; end;
  if v_nota is null or v_nota not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas.'; end if;
  if char_length(v_nome) not between 2 and 60 then raise exception 'Escreva seu nome.'; end if;
  if char_length(v_com) not between 10 and 600 then raise exception 'Conte um pouco mais (10 a 600 letras).'; end if;
  if v_com ~* '(https?://|www\.)' then raise exception 'Não use links na opinião.'; end if;
  if (select count(*) from public.avaliacoes_loja where criado_em > now() - interval '10 minutes') >= 10 then
    raise exception 'Muitas opiniões agora. Tente de novo em alguns minutos.';
  end if;
  insert into public.avaliacoes_loja (nome, cidade, nota, comentario, produto)
  values (v_nome, left(v_cid, 60), v_nota, v_com, left(v_prod, 80)) returning id into v_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.enviar_avaliacao(jsonb) from public;
grant execute on function public.enviar_avaliacao(jsonb) to anon, authenticated;

-- Opiniões publicadas para a vitrine: primeiro nome, cidade, nota, texto
create or replace function public.avaliacoes_publicas(n int default 9)
returns table (nome text, cidade text, nota smallint, comentario text, produto text, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select split_part(a.nome, ' ', 1), a.cidade, a.nota, a.comentario, a.produto, a.criado_em
    from public.avaliacoes_loja a
   where a.publicado
   order by a.criado_em desc
   limit least(greatest(coalesce(n, 9), 1), 30);
$$;
revoke all on function public.avaliacoes_publicas(int) from public;
grant execute on function public.avaliacoes_publicas(int) to anon, authenticated;

-- Pedido novo aparece na hora no painel (Realtime respeita o RLS)
do $$ begin
  alter publication supabase_realtime add table public.pedidos;
exception when duplicate_object or undefined_object then null;
end $$;

-- =====================================================================
-- FOTOS DOS PRODUTOS (Supabase Storage)
-- Bucket público "produtos": qualquer um vê a foto, só admin envia,
-- troca ou apaga. Limite de 2 MB por foto, só imagens.
-- =====================================================================
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('produtos', 'produtos', true, 2097152, array['image/webp','image/jpeg','image/png'])
    on conflict (id) do update set public = true, file_size_limit = 2097152,
      allowed_mime_types = array['image/webp','image/jpeg','image/png'];

    drop policy if exists "produtos fotos admin envia"  on storage.objects;
    drop policy if exists "produtos fotos admin troca"  on storage.objects;
    drop policy if exists "produtos fotos admin apaga"  on storage.objects;
    create policy "produtos fotos admin envia" on storage.objects for insert to authenticated
      with check (bucket_id = 'produtos' and public.eh_admin());
    create policy "produtos fotos admin troca" on storage.objects for update to authenticated
      using (bucket_id = 'produtos' and public.eh_admin()) with check (bucket_id = 'produtos' and public.eh_admin());
    create policy "produtos fotos admin apaga" on storage.objects for delete to authenticated
      using (bucket_id = 'produtos' and public.eh_admin());
  end if;
end $$;

-- Para virar admin manualmente (se precisar):
--   update public.perfis set papel = 'admin' where id =
--     (select id from auth.users where email = 'SEU-EMAIL-AQUI');
-- =====================================================================
