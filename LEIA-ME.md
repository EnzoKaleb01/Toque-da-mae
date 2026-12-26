# Loja Nuvella

A marca agora é **Nuvella** (antes Toque de Mãe). Os nomes de arquivos e do banco continuam como estavam para não quebrar nada.

Loja virtual completa: catálogo com fotos, cores, modelos e estoque, carrinho, finalização com entrega e pagamento, pedido gravado no banco e enviado pelo WhatsApp, e painel administrativo com login.

## O que tem em cada pasta

| Arquivo | Para que serve |
|---|---|
| `index.html` + `loja.js` | A loja: início (sobre a loja, coleções, destaques, como funciona, acompanhar pedido, opiniões, atacado, contato) e a página de produtos em `#loja` |
| `config.js` | Endereço do Supabase, chave pública, WhatsApp, Instagram, endereço e horário |
| `catalogo-base.js` | Catálogo de reserva (modo demonstração e quando o banco não responde) |
| `img/` | Fotos reais das toucas em cenário de cetim (4:5) e fotos de pessoas (`modelo-abertura`, `pessoa-*`, `cena-duo`) |
| `fontes/` | Fontes Unbounded e Manrope, servidas pelo próprio site |
| `fotos-originais/` | As fotos como vieram, para comparar ou voltar atrás |
| `painel/` | Painel administrativo (login pelo Supabase Auth) |
| `supabase/loja-toque-de-mae.sql` | Banco completo: tabelas, RLS, estoque, funções e bucket de fotos |
| `supabase/functions/` | Edge Functions do Google Agenda e Drive (as mesmas de novembro, atualizadas) |

## Como colocar no ar (4 passos)

1. **Banco:** no Supabase (projeto `lwczufewpptvcxyyybcp`), abra *SQL Editor*, cole `supabase/loja-toque-de-mae.sql` e rode (**rode de novo agora**, ele traz as opiniões, o status Pronto e o pagamento na hora ou na entrega). Pode rodar de novo sem perder nada: ele atualiza o banco de novembro, troca o status "atrasado" por "em andamento" e cadastra os 17 produtos sem apagar o que você já mudou.
2. **Login do painel:** em *Authentication > Users* crie o seu usuário. Depois rode no SQL Editor:
   `update public.perfis set papel = 'admin' where id = (select id from auth.users where email = 'SEU-EMAIL');`
3. **Publicar no GitHub Pages:** no repositório, abra *Settings > Pages*, em *Source* escolha *Deploy from a branch*, branch `main`, pasta `/ (root)` e salve. Em 1 ou 2 minutos a loja fica em `https://enzokaleb01.github.io/Toque-da-mae/` e o painel em `/painel/`.
4. **Endereço do site no Supabase:** em *Authentication > URL Configuration*, coloque o endereço acima em *Site URL* (e o domínio próprio, se tiver), para o login do painel funcionar.

Domínio próprio depois: troque o endereço em `canonical`, `og:url`, `og:image` e no JSON-LD do `index.html`, e em `robots.txt` e `sitemap.xml`.

Para ver sem banco: abra `index.html?demo` e `painel/index.html?demo`.

## Como funciona um pedido

1. A cliente escolhe cor, cor da faixa (quando tem), modelo e quantidade. O carrinho limita ao estoque.
2. Ao finalizar, escolhe **entrega em Fortaleza** ou **envio pelos Correios** (não há mais retirada no ateliê), o pagamento (**Pix, cartão, boleto** ou dinheiro) e **quando paga**: agora ou ao receber. Dinheiro só aceita "ao receber". A função `criar_pedido_site` confere tudo no banco: preço, cor, modelo, estoque e endereço. O atacado é automático a partir de 10 peças.
3. O pedido entra no painel como **Novo pedido**, o estoque baixa na hora e a cliente vê o número do pedido e um botão que abre o WhatsApp da loja com o resumo pronto (produtos, quantidades, preços, total, entrega e pagamento).
4. Se o banco estiver fora do ar, a loja não perde a venda: manda o pedido só pelo WhatsApp.

5. Em **Acompanhar pedido** a cliente digita o número do pedido e o WhatsApp e vê a linha do tempo com carinho: Pedido recebido, Em produção, Pronto, A caminho e Entregue, com o código de rastreio quando houver. Sem o WhatsApp certo, nada aparece.

Status no painel: Novo pedido, Em produção, Pronto, Enviado, Concluído e Cancelado. Mudar o status no painel muda o que a cliente vê no acompanhamento. Cancelar devolve o estoque; reabrir baixa de novo. "Atrasado" virou um aviso automático (prazo vencido em pedido novo ou em andamento) e tem filtro próprio.

## Monte a sua

Na página inicial, a cliente escolhe touca simples, touca com faixa ou xuxinha, pega as cores e vê um desenho da peça mudar na hora. O pedido entra no carrinho como o produto normal (`simples`, `dupla` ou `xuxinha`) com as cores escolhidas. As cores da paleta são as cores cadastradas em cada produto no painel.

## Itens para trocar [TROCAR]

- **Instagram:** o site ainda aponta para @toquedemaetoucas. Troque `INSTAGRAM` em `config.js` pelo @ da Nuvella.
- **Pasta de boletos no Drive:** continua "Toque de Mãe — Boletos" (o nome está na Edge Function `google`; mude lá e publique de novo se quiser outro nome).
- **Fotos de pessoas** (`modelo-abertura`, `pessoa-marrom`, `pessoa-vinho`, `pessoa-perola`, `cena-duo`): vieram de referências do Pinterest e são só exemplo. Troque por fotos próprias, ou com licença, antes de publicar. Basta salvar por cima com o mesmo nome.
- **Preço do combo Touca + Xuxinha** (está R$ 12,00; as artes mostram touca com duas xuxinhas).
- **Estoque real** de cada produto (pus 20 nas simples e faixa, 40 nas xuxinhas, 10 nos kits e 8 em cada premium).
- **Modelos/tamanhos** (pus "Padrão" e "G (cabelo volumoso)").
- **Toucas duplas:** a categoria existe, mas está sem produto, então não aparece no site. É só cadastrar no painel.
- **WhatsApp** (85 9682-2257), **endereço do ateliê** e **horário** em `config.js`.
- **CNPJ** no rodapé (há um comentário no lugar).
- **Texto "Sobre a loja"** (a história do ateliê) e os números 100% / 15 / 10+. O lembrete fica escondido no site (classe `nota-trocar`).
- **Opiniões:** a cliente deixa nota e comentário no site; aparecem só o primeiro nome e a cidade. Na aba **Opiniões** do painel você esconde ou apaga qualquer uma. Enquanto não houver, a loja mostra um convite para a primeira opinião, nunca opiniões inventadas.
- **Pixel da Meta e Google Analytics:** há um comentário no `<head>` para colar os códigos.

## Segurança

- O front só tem a chave pública (publishable/anon). RLS ligado em todas as tabelas; a loja lê apenas as colunas públicas dos produtos e não consegue ler clientes nem pedidos.
- Preço, total, atacado e estoque são calculados no banco (triggers e função `SECURITY DEFINER`). Mexer no navegador não muda o valor gravado.
- Opinião tem honeypot, limite de 10 a cada 10 minutos, bloqueio de links e fica visível só pelo primeiro nome. O acompanhamento exige número **e** WhatsApp do pedido e não mostra nome nem endereço.
- Pedido do site tem honeypot, limite de 30 pedidos a cada 10 minutos e 5 por hora por WhatsApp, e validação de nome, WhatsApp, e-mail, CEP e endereço.
- Fotos vão para o bucket `produtos` do Storage: qualquer um vê, só admin envia, troca ou apaga (até 2 MB, WebP/JPG/PNG).
- Nada de `innerHTML` com dados: tudo é montado com `textContent`. Os tokens do Google ficam só na Edge Function.
