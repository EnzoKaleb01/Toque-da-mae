> Este painel faz parte da loja. Veja também o `LEIA-ME.md` da pasta principal (estoque, produtos, status novos).

# Painel de pedidos — Toque de Mãe

Painel interno da loja. Os pedidos do site (página inicial e Catálogo Premium) **não abrem mais o WhatsApp**: eles são gravados direto no banco e aparecem na hora no painel. A cliente informa o WhatsApp no formulário, e a loja usa esse número para confirmar pagamento e entrega.

## O que tem no painel

| Aba | O que faz |
|---|---|
| **Visão geral** | Faturamento do mês (▲/▼ vs mês passado), pedidos no mês, ticket médio, atrasados, gráfico de faturamento mensal (12 meses), status dos pedidos, próximas entregas |
| **Pedidos** | Todos os pedidos, filtro por status (novo, em andamento, enviado, concluído, cancelado) e aviso automático de atrasados, busca, período, ordenação, paginação, CSV, troca de status na própria tabela, detalhe do pedido, pedido manual |
| **Planilha** | Planilha automática: nº do pedido, data, cliente, produto, cor, quantidade, valor unitário e valor. Filtro por mês, **Baixar PDF**, Imprimir e CSV |
| **Clientes** | Nome, WhatsApp (link direto), cidade, nº de pedidos, total gasto e histórico |
| **Produtos** | Nomes e preços (normal e atacado). **O site lê os preços daqui** |
| **Agenda** | Conexão com o Google, entregas e compromissos dos próximos 45 dias, novo compromisso, sincronizar |
| **Boletos** | Envia o PDF do boleto para o Google Drive, registra valor e vencimento e cria lembrete na agenda |

Pedido com prazo vencido vira **Atrasado** sozinho (ao abrir o painel, ou todo dia com o pg_cron, veja o SQL).

## Arquivos

```
painel/
  index.html            painel (visual)
  painel.js             lógica do painel
  config.js             URL e chave pública do Supabase (troque só aqui)
  supabase/
    (o banco agora fica em ../supabase/loja-toque-de-mae.sql)
    functions/google/            Edge Function: Agenda + Drive
    functions/google-oauth/      Edge Function: login com o Google
    functions/_shared/comum.ts   funções em comum
index.html, catalogo-premium.html   site: envio do pedido trocado para o painel
```

## Como colocar no ar (3 passos + Google)

**1. Banco.** No Supabase do site (o mesmo das avaliações), abra **SQL Editor**, cole todo o `../supabase/loja-toque-de-mae.sql` e clique em **Run**. Pode rodar de novo sem quebrar.

**2. Usuária do painel.** Em **Authentication > Users > Add user**, crie o e-mail e a senha da dona da loja. **O primeiro usuário criado vira admin sozinho.** Depois, em **Authentication > Sign In / Providers**, desligue *Allow new users to sign up*. Para liberar uma vendedora, crie o usuário e rode no SQL Editor:

```sql
update public.perfis set papel = 'vendedor'
 where id = (select id from auth.users where email = 'EMAIL-DA-VENDEDORA');
```

**3. Publicar.** Suba para o GitHub (GitHub Pages). O painel fica em `https://SEU-USUARIO.github.io/Toque-da-mae/painel/`. Para conhecer sem banco, abra com `?demo` no fim do endereço.

Pronto: o site já grava pedidos e o painel já funciona. A parte do Google é opcional e pode vir depois.

### 4. Google Agenda e Drive (opcional)

O token do Google fica **só no servidor** (Edge Function + tabela que o navegador não lê).

Faça estes passos logado na **conta Google da loja** (a mesma que vai em `GOOGLE_CONTA`).

1. No [Google Cloud Console](https://console.cloud.google.com/): crie um projeto, ative **Google Calendar API** e **Google Drive API**.
2. Em **Tela de consentimento OAuth**, tipo *Externo*, adicione o e-mail da loja como usuário de teste (ou publique o app).
3. Em **Credenciais > Criar credenciais > ID do cliente OAuth > Aplicativo da Web**, adicione como *URI de redirecionamento autorizado*:
   `https://lwczufewpptvcxyyybcp.supabase.co/functions/v1/google-oauth`
4. No Supabase, em **Edge Functions > Secrets**, crie:
   - `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (do passo 3)
   - `PAINEL_URL` = endereço do painel (ex: `https://enzokaleb01.github.io/Toque-da-mae/painel/`)
   - `GOOGLE_CONTA` = o e-mail da conta Google da loja. Só essa conta consegue ser conectada (o Google já abre sugerindo ela). Agenda, Drive e boletos ficam todos nessa conta.
   - `WEBHOOK_SECRET` = uma senha longa qualquer (só se for usar o passo 6)
5. Publique as funções (com a [CLI do Supabase](https://supabase.com/docs/guides/cli)), de dentro da pasta `painel/`:
   ```bash
   supabase functions deploy google-oauth --no-verify-jwt --project-ref lwczufewpptvcxyyybcp
   supabase functions deploy google       --no-verify-jwt --project-ref lwczufewpptvcxyyybcp
   ```
   (`--no-verify-jwt` porque o Google e o webhook não mandam login; as duas funções conferem o login por dentro.)
6. *(Opcional, agenda 100% automática mesmo com o painel fechado)* Em **Database > Webhooks**, crie um webhook em `public.pedidos`, evento **Insert**, tipo *Supabase Edge Function* → `google`, com o cabeçalho `x-webhook-secret` = o mesmo `WEBHOOK_SECRET`. Sem isso, os pedidos novos entram na agenda quando o painel é aberto (botão *Sincronizar* também).
7. No painel, aba **Agenda > Conectar Google**, entre com a conta da loja e autorize. Se outra conta for escolhida, o painel recusa e avisa.

Permissões pedidas ao Google: só **eventos da agenda** e **arquivos criados pelo próprio painel no Drive** (o painel não enxerga o resto do Drive). Os boletos ficam na pasta *Toque de Mãe — Boletos*.

## Avisos no celular

Cada pedido novo manda um aviso pelo app **ntfy** (mesmo tópico das avaliações, que já está no site). O aviso leva só o número e o valor do pedido, nenhum dado pessoal. Com o painel aberto, aparece também um aviso na tela na hora em que o pedido chega.

## Segurança verificada

- O navegador só tem a chave **publishable/anon**. Nenhuma service_role nem segredo do Google no front: ficam nos *Secrets* das Edge Functions.
- **RLS ligado em todas as tabelas.** O site (anon) não lê nem grava nada direto: só lê produtos ativos e chama `criar_pedido_site`, que valida nome, WhatsApp, prazo, produtos e quantidades, tem campo-isca contra robôs e limite de envios (5 por WhatsApp por hora, 30 por 10 min no total).
- **Preço e total são calculados no banco** (gatilhos). Ninguém consegue mudar o valor pelo navegador. Vendedora vê só os próprios pedidos e não muda preço nem responsável. Testado num Postgres local com papéis anon, admin, vendedora e pendente.
- Textos do banco entram na tela com `textContent` (sem `innerHTML`), o CSV é protegido contra fórmulas e o upload de boleto confere se o arquivo é PDF de verdade (até 5 MB).
- Login só pelo Supabase Auth, com saída automática depois de 60 min sem uso (ajuste em `config.js`).
