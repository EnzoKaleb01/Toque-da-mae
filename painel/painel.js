/* =========================================================
   PAINEL NUVELLA — lógica
   - Dados no Supabase (só a anon key + login; o RLS decide o que
     cada pessoa vê). Totais e preços são calculados no banco.
   - Google Agenda e Drive passam pela Edge Function "google"
     (o token do Google fica no servidor, nunca aqui).
   - Todo texto vindo do banco entra na tela com textContent
     (função h), nunca com innerHTML.
   - Abra com ?demo para ver com dados de exemplo, sem banco.
   ========================================================= */
(() => {
"use strict";

const CFG = window.CONFIG_PAINEL || {};
const DEMO = CFG.DEMO === true || new URLSearchParams(location.search).has("demo");

/* ---------------------------------------------------------
   Utilidades
   --------------------------------------------------------- */
const $ = (s, r = document) => r.querySelector(s);

// Cria elementos com segurança: strings viram textContent.
function h(tag, props, ...filhos) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked" || k === "selected" || k === "disabled") el[k] = !!v;
      else if (k === "style") el.setAttribute("style", v);
      else el.setAttribute(k, v === true ? "" : v);
    }
  }
  for (const f of filhos.flat(Infinity)) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return el;
}

// Ícones Lucide (SVG fixo, sem dados do usuário)
const ICONES = {
  visao: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  pedidos: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  planilha: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  clientes: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  produtos: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5"/>',
  agenda: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  boletos: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  busca: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  imprimir: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  conversa: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  raio: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  link: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  sync: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
  lixo: '<path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  lapis: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  caminhao: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  foto: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  estrela: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  ordenar: '<path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/>'
};
function ic(nome, extra) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "ic" + (extra ? " " + extra : ""));
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICONES[nome] || "";
  return s;
}

const fmtBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (v) => fmtBRL.format(Number(v) || 0);
const fmtInt = new Intl.NumberFormat("pt-BR");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Data "YYYY-MM-DD" sem pular dia por causa do fuso
function dataLocal(iso) {
  if (!iso) return null;
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
}
function fmtData(iso) {
  const d = dataLocal(iso);
  return d ? d.toLocaleDateString("pt-BR") : "—";
}
function fmtDataHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
function hojeISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function mesChave(isoOuDate) {
  const d = isoOuDate instanceof Date ? isoOuDate : new Date(isoOuDate);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}
function diasAte(iso) {
  const d = dataLocal(iso); if (!d) return null;
  const hoje = dataLocal(hojeISO());
  return Math.round((d - hoje) / 864e5);
}
function soDigitos(s) { return String(s || "").replace(/\D/g, ""); }
function normalizaZap(s) {
  let d = soDigitos(s);
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return /^55\d{10,11}$/.test(d) ? d : null;
}
function fmtZap(d) {
  if (!d) return "—";
  const m = String(d).match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d;
}
function linkZap(numero, texto) {
  return "https://wa.me/" + soDigitos(numero) + (texto ? "?text=" + encodeURIComponent(texto) : "");
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function mensagemErro(e) {
  const m = (e && (e.message || e.erro || e.error_description)) || String(e || "");
  if (/Failed to fetch|NetworkError/i.test(m)) return "Sem conexão com o servidor. Confira a internet.";
  if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
  if (/JWT|expired/i.test(m)) return "Sua sessão expirou. Entre de novo.";
  if (/row-level security|permission denied/i.test(m)) return "Você não tem permissão para isso.";
  return m || "Algo deu errado. Tente de novo.";
}

const STATUS = {
  novo:         { rot: "Novo pedido",  ic: "pedidos", cor: "#8A3A5C" },
  em_andamento: { rot: "Em produção",  ic: "relogio", cor: "#0E6B72" },
  pronto:       { rot: "Pronto",       ic: "check",   cor: "#5B4BA8" },
  enviado:      { rot: "Enviado",      ic: "caminhao",    cor: "#B7791F" },
  concluido:    { rot: "Concluído",    ic: "check",   cor: "#2F7D5B" },
  cancelado:    { rot: "Cancelado",    ic: "x",       cor: "#6B6168" }
};
const ABERTOS = ["novo", "em_andamento", "pronto", "enviado"];
/* "Atrasado" não é mais um status: é um aviso calculado
   (prazo vencido e pedido ainda em aberto). */
function estaAtrasado(p) {
  return ["novo", "em_andamento", "pronto"].includes(p.status) && !!p.prazo_entrega && diasAte(p.prazo_entrega) < 0;
}
function etiqueta(status) {
  const s = STATUS[status] || { rot: status, ic: "relogio" };
  return h("span", { class: "etq " + status }, ic(s.ic), s.rot);
}
function seloAtraso(p) {
  return estaAtrasado(p) ? h("span", { class: "etq atrasado", title: "Prazo vencido" }, ic("alerta"), "Atrasado") : null;
}
const ENTREGA = { retirada: "Retirada no ateliê", entrega_local: "Entrega em Fortaleza", envio: "Envio pelos Correios" };
const QUANDO_PAGA = { agora: "pagar agora", na_entrega: "pagar ao receber" };
const textoPagamento = (p) => p.pagamento ? p.pagamento + (p.pagamento_quando ? " · " + QUANDO_PAGA[p.pagamento_quando] : "") : "—";
function textoEntrega(p) {
  if (p.entrega_tipo) return ENTREGA[p.entrega_tipo] + (p.endereco_entrega ? " · " + p.endereco_entrega : "");
  return p.local_entrega === "fora" ? (p.cidade || "Fora de Fortaleza") + " (frete à parte)" : "Fortaleza-CE";
}

/* ---------------------------------------------------------
   Avisos (toast)
   --------------------------------------------------------- */
function avisar(texto, tipo) {
  const el = h("div", { class: "aviso" + (tipo ? " " + tipo : ""), role: tipo === "erro" ? "alert" : "status" },
    ic(tipo === "erro" ? "alerta" : tipo === "novo" ? "pedidos" : "check"), h("span", { text: texto }));
  $("#avisos").append(el);
  setTimeout(() => el.remove(), tipo === "erro" ? 7000 : 4500);
}

/* ---------------------------------------------------------
   Camada de dados: Supabase de verdade
   --------------------------------------------------------- */
function criarApiSupabase() {
  if (!window.supabase || !window.supabase.createClient) throw new Error("A biblioteca do Supabase não carregou.");
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const SELECT_PEDIDO = "*, clientes(id, nome, whatsapp, cidade, email), itens_pedido(*)";

  return {
    async sessao() { return ok(await sb.auth.getSession()).session; },
    async entrar(email, senha) { return ok(await sb.auth.signInWithPassword({ email, password: senha })); },
    async sair() { await sb.auth.signOut(); },
    aoMudarSessao(cb) { sb.auth.onAuthStateChange((ev, sessao) => cb(ev, sessao)); },
    async perfil(id) { return ok(await sb.from("perfis").select("id, nome, papel").eq("id", id).single()); },

    async pedidos() {
      return ok(await sb.from("pedidos").select(SELECT_PEDIDO).order("criado_em", { ascending: false }).limit(3000));
    },
    async pedido(id) { return ok(await sb.from("pedidos").select(SELECT_PEDIDO).eq("id", id).single()); },
    async atualizarPedido(id, campos) {
      ok(await sb.from("pedidos").update(campos).eq("id", id));
      return this.pedido(id);
    },
    async criarPedido(d, usuarioId) {
      let clienteId = d.cliente_id;
      if (!clienteId) {
        const c = ok(await sb.from("clientes").insert({ nome: d.novo_cliente.nome, whatsapp: d.novo_cliente.whatsapp, cidade: d.cidade || null }).select("id").single());
        clienteId = c.id;
      }
      const p = ok(await sb.from("pedidos").insert({
        cliente_id: clienteId, vendedor_id: usuarioId, origem: "painel",
        prazo_tipo: d.prazo_entrega ? "data" : "flexivel", prazo_entrega: d.prazo_entrega || null,
        entrega_em: d.entrega_em || null, prioridade: d.prioridade, pagamento: d.pagamento || null,
        entrega_tipo: d.entrega_tipo || null, endereco_entrega: d.endereco_entrega || null, pagamento_quando: d.pagamento_quando || null,
        local_entrega: d.entrega_tipo === "envio" ? "fora" : "fortaleza", cidade: d.cidade || null, observacoes: d.observacoes || null
      }).select("id").single());
      const itens = d.itens.map((i) => ({
        pedido_id: p.id, produto_id: i.produto_id, produto_nome: i.produto_nome,
        cor: i.cor || null, cor2: i.cor2 || null, modelo: i.modelo || null, qtd: i.qtd, atacado: i.atacado, preco_unit: i.preco_unit || 0
      }));
      ok(await sb.from("itens_pedido").insert(itens));
      return this.pedido(p.id);
    },
    async clientes() { return ok(await sb.from("clientes").select("*").order("nome")); },
    async salvarCliente(c) {
      const dados = { nome: c.nome, whatsapp: c.whatsapp, cidade: c.cidade || null, observacoes: c.observacoes || null,
        email: c.email || null, cep: c.cep || null, logradouro: c.logradouro || null, numero: c.numero || null,
        complemento: c.complemento || null, bairro: c.bairro || null, uf: c.uf || null };
      if (c.id) return ok(await sb.from("clientes").update(dados).eq("id", c.id).select().single());
      return ok(await sb.from("clientes").insert(dados).select().single());
    },
    async produtos() { return ok(await sb.from("produtos").select("*").order("ordem").order("nome")); },
    async salvarProduto(p) {
      const dados = { codigo: p.codigo, nome: p.nome, preco: p.preco, preco_atacado: p.preco_atacado, atacado_min: p.atacado_min, ativo: p.ativo,
        descricao: p.descricao || null, categoria: p.categoria, estoque: p.estoque, foto_url: p.foto_url || null,
        cores: p.cores || [], modelos: p.modelos || [], duas_cores: !!p.duas_cores, destaque: !!p.destaque, ordem: p.ordem };
      if (p.id) return ok(await sb.from("produtos").update(dados).eq("id", p.id).select().single());
      return ok(await sb.from("produtos").insert(dados).select().single());
    },
    async excluirProduto(id) { ok(await sb.from("produtos").delete().eq("id", id)); },
    async opinioes() { return ok(await sb.from("avaliacoes_loja").select("*").order("criado_em", { ascending: false }).limit(500)); },
    async mudarOpiniao(id, campos) { return ok(await sb.from("avaliacoes_loja").update(campos).eq("id", id).select().single()); },
    async excluirOpiniao(id) { ok(await sb.from("avaliacoes_loja").delete().eq("id", id)); },
    /* foto vai para o bucket público "produtos" (só admin envia, pelas políticas do Storage) */
    async enviarFoto(arquivo, codigo) {
      const ext = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" }[arquivo.type];
      if (!ext) throw new Error("Use foto WebP, JPG ou PNG.");
      if (arquivo.size > 2 * 1024 * 1024) throw new Error("A foto passa de 2 MB. Diminua antes de enviar.");
      const caminho = String(codigo).replace(/[^a-z0-9-]/gi, "") + "-" + Date.now() + "." + ext;
      ok(await sb.storage.from("produtos").upload(caminho, arquivo, { contentType: arquivo.type, upsert: false }));
      return sb.storage.from("produtos").getPublicUrl(caminho).data.publicUrl;
    },
    async resumoMensal(meses) { return ok(await sb.rpc("resumo_mensal", { meses })); },
    async boletos() {
      return ok(await sb.from("boletos").select("*, pedidos(numero), clientes(nome)").order("vencimento", { ascending: false }));
    },
    async atualizarBoleto(id, campos) { return ok(await sb.from("boletos").update(campos).eq("id", id).select("*, pedidos(numero), clientes(nome)").single()); },
    async google(acao, dados) {
      const { data, error } = await sb.functions.invoke("google", { body: Object.assign({ acao }, dados || {}) });
      if (error) {
        let msg = error.message;
        try { const corpo = await error.context.json(); if (corpo && corpo.erro) msg = corpo.erro; } catch (_) {}
        throw new Error(msg);
      }
      return data;
    },
    async googleConectar() {
      const { data, error } = await sb.functions.invoke("google-oauth", { body: { acao: "iniciar" } });
      if (error) {
        let msg = error.message;
        try { const corpo = await error.context.json(); if (corpo && corpo.erro) msg = corpo.erro; } catch (_) {}
        throw new Error(msg);
      }
      return data.url;
    },
    aoNovoPedido(cb) {
      sb.channel("pedidos-painel")
        .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, (p) => cb(p))
        .subscribe();
    }
  };
}

/* ---------------------------------------------------------
   Camada de dados: DEMONSTRAÇÃO (?demo) — tudo em memória
   --------------------------------------------------------- */
function criarApiDemo() {
  let semente = 7;
  const rnd = () => { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; };
  const escolhe = (a) => a[Math.floor(rnd() * a.length)];
  const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(rnd() * 16).toString(16));

  // mesmo catálogo da loja (catalogo-base.js), quando disponível
  const base = (window.CATALOGO_BASE && window.CATALOGO_BASE.length) ? window.CATALOGO_BASE : [
    { codigo: "simples", nome: "Touca Simples", preco: 10, preco_atacado: 12, atacado_min: 10, categoria: "simples", estoque: 20, cores: ["Rosa bebê", "Lilás"], modelos: ["Padrão"], ativo: true }
  ];
  const produtos = base.map((p) => Object.assign({ id: uuid(), descricao: "", cores: [], modelos: [], duas_cores: false, destaque: false, ordem: 100, ativo: true }, JSON.parse(JSON.stringify(p))));
  const nomes = ["Ana (exemplo)", "Bia (exemplo)", "Carla (exemplo)", "Dani (exemplo)", "Eva (exemplo)", "Fran (exemplo)", "Gabi (exemplo)", "Helô (exemplo)", "Iara (exemplo)", "Júlia (exemplo)", "Lara (exemplo)", "Mila (exemplo)", "Nina (exemplo)", "Olga (exemplo)"];
  const clientes = nomes.map((n, i) => ({ id: uuid(), nome: n, whatsapp: "55859900000" + String(i).padStart(2, "0"), cidade: i % 4 === 0 ? "Sobral - CE" : "Fortaleza - CE", criado_em: new Date(Date.now() - 200 * 864e5).toISOString() }));
  const cores = ["Rosa bebê", "Lilás", "Vinho", "Nude", "Petróleo", "Preto", "Dourado", "Rosa antigo"];
  const pedidos = [];
  let numero = 1001;
  const agora = new Date();
  for (let k = 0; k < 74; k++) {
    const diasAtras = Math.floor(Math.pow(rnd(), 1.4) * 175);
    const criado = new Date(agora.getTime() - diasAtras * 864e5 - rnd() * 864e5 * 0.9);
    const cli = escolhe(clientes);
    const itens = [];
    const nItens = rnd() < 0.7 ? 1 : 2;
    for (let j = 0; j < nItens; j++) {
      const p = escolhe(produtos);
      const atacado = rnd() < 0.12;
      const qtd = atacado ? 10 + Math.floor(rnd() * 15) : 1 + Math.floor(rnd() * 3);
      const preco = atacado && p.preco_atacado ? Math.min(p.preco, p.preco_atacado) : p.preco;
      itens.push({ id: uuid(), produto_id: p.id, produto_nome: p.nome, cor: p.cores.length ? escolhe(cores) : null, cor2: p.duas_cores ? escolhe(cores) : null, modelo: p.modelos[0] || null, qtd, atacado, preco_unit: preco, subtotal: qtd * preco });
    }
    const temData = rnd() < 0.65;
    const prazo = temData ? new Date(criado.getTime() + (3 + Math.floor(rnd() * 12)) * 864e5) : null;
    const prazoISO = prazo ? mesChave(prazo) + "-" + String(prazo.getDate()).padStart(2, "0") : null;
    let status = "concluido";
    if (diasAtras < 3) status = "novo";
    else if (diasAtras < 6) status = "em_andamento";
    else if (diasAtras < 9) status = "pronto";
    else if (diasAtras < 14) status = "enviado";
    if (rnd() < 0.06) status = "cancelado";
    pedidos.push({
      id: uuid(), numero: numero++, cliente_id: cli.id, vendedor_id: null, origem: rnd() < 0.8 ? "site" : "painel",
      status, prazo_tipo: temData ? "data" : "flexivel", prazo_entrega: prazoISO, entrega_em: null,
      prioridade: rnd() < 0.15, local_entrega: cli.cidade.startsWith("Fortaleza") ? "fortaleza" : "fora",
      entrega_tipo: cli.cidade.startsWith("Fortaleza") ? "entrega_local" : "envio", pagamento_quando: escolhe(["agora", "na_entrega"]),
      endereco_entrega: cli.cidade.startsWith("Fortaleza") ? null : "Rua Exemplo, 100, Centro, " + cli.cidade + ", CEP 62010-000",
      codigo_rastreio: null,
      cidade: cli.cidade, pagamento: escolhe(["Pix", "Pix", "Cartão", "Boleto"]), observacoes: rnd() < 0.3 ? "Tamanho G, cabelo cacheado (exemplo)" : null,
      total: itens.reduce((s, i) => s + i.subtotal, 0), google_evento_id: null, criado_em: criado.toISOString(),
      clientes: cli, itens_pedido: itens
    });
  }
  // numera na ordem em que os pedidos chegaram
  pedidos.sort((a, b) => a.criado_em.localeCompare(b.criado_em)).forEach((p, i) => { p.numero = 1001 + i; });
  pedidos.reverse();
  const boletos = pedidos.filter((p) => p.pagamento === "Cartão").slice(0, 5).map((p, i) => ({
    id: uuid(), pedido_id: p.id, cliente_id: p.cliente_id, valor: p.total,
    vencimento: hojeISO().slice(0, 8) + String(5 + i * 5).padStart(2, "0"), status: i < 2 ? "pago" : "pendente",
    nome_arquivo: "boleto-exemplo-" + p.numero + ".pdf", drive_link: null, pedidos: { numero: p.numero }, clientes: { nome: p.clientes.nome }
  }));
  const eventos = [];
  const opinioes = [
    { id: uuid(), nome: "Cliente (exemplo)", cidade: "Fortaleza", nota: 5, comentario: "Exemplo de opinião enviada pelo site. As reais aparecem aqui.", produto: "Touca Simples", publicado: true, criado_em: new Date(Date.now() - 2 * 864e5).toISOString() },
    { id: uuid(), nome: "Outra cliente (exemplo)", cidade: null, nota: 4, comentario: "Outro exemplo, este escondido do site.", produto: null, publicado: false, criado_em: new Date(Date.now() - 5 * 864e5).toISOString() }
  ];
  const espera = (v) => new Promise((r) => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
  const usuario = { id: "demo", email: "demo@exemplo.test" };

  return {
    async sessao() { return { user: usuario }; },
    async entrar() { return { user: usuario }; },
    async sair() { location.href = location.pathname; },
    aoMudarSessao() {},
    async perfil() { return { id: "demo", nome: "Demonstração", papel: "admin" }; },
    async pedidos() { return espera(pedidos); },
    async atualizarPedido(id, campos) {
      const p = pedidos.find((x) => x.id === id); Object.assign(p, campos);
      if (campos.status === "concluido") p.concluido_em = new Date().toISOString();
      if (campos.status === "enviado" && !p.enviado_em) p.enviado_em = new Date().toISOString();
      return espera(p);
    },
    async criarPedido(d) {
      let cli = clientes.find((c) => c.id === d.cliente_id);
      if (!cli) { cli = { id: uuid(), nome: d.novo_cliente.nome, whatsapp: d.novo_cliente.whatsapp, cidade: d.cidade || null }; clientes.push(cli); }
      const itens = d.itens.map((i) => {
        const p = produtos.find((x) => x.id === i.produto_id);
        const preco = i.atacado && p.preco_atacado && i.qtd >= p.atacado_min ? Math.min(p.preco, p.preco_atacado) : p.preco;
        return { id: uuid(), produto_id: p.id, produto_nome: p.nome, cor: i.cor, cor2: i.cor2, modelo: i.modelo, qtd: i.qtd, atacado: i.atacado, preco_unit: preco, subtotal: preco * i.qtd };
      });
      const novo = { id: uuid(), numero: Math.max(...pedidos.map((x) => x.numero)) + 1, cliente_id: cli.id, origem: "painel", status: "novo",
        prazo_tipo: d.prazo_entrega ? "data" : "flexivel", prazo_entrega: d.prazo_entrega || null, entrega_em: d.entrega_em || null,
        prioridade: d.prioridade, pagamento: d.pagamento, pagamento_quando: d.pagamento_quando, entrega_tipo: d.entrega_tipo, endereco_entrega: d.endereco_entrega, cidade: d.cidade, observacoes: d.observacoes,
        total: itens.reduce((s, i) => s + i.subtotal, 0), criado_em: new Date().toISOString(), clientes: cli, itens_pedido: itens };
      pedidos.unshift(novo);
      return espera(novo);
    },
    async clientes() { return espera(clientes); },
    async salvarCliente(c) {
      if (c.id) { const x = clientes.find((y) => y.id === c.id); Object.assign(x, c); return espera(x); }
      const novo = Object.assign({ id: uuid(), criado_em: new Date().toISOString() }, c); clientes.push(novo); return espera(novo);
    },
    async produtos() { return espera(produtos); },
    async salvarProduto(p) {
      if (p.id) { const x = produtos.find((y) => y.id === p.id); Object.assign(x, p); return espera(x); }
      const novo = Object.assign({ id: uuid() }, p); produtos.push(novo); return espera(novo);
    },
    async excluirProduto(id) { const i = produtos.findIndex((x) => x.id === id); if (i >= 0) produtos.splice(i, 1); },
    async opinioes() { return espera(opinioes); },
    async mudarOpiniao(id, campos) { const o = opinioes.find((x) => x.id === id); Object.assign(o, campos); return espera(o); },
    async excluirOpiniao(id) { const i = opinioes.findIndex((x) => x.id === id); if (i >= 0) opinioes.splice(i, 1); },
    async enviarFoto(arquivo) {
      if (!/^image\/(webp|jpeg|png)$/.test(arquivo.type)) throw new Error("Use foto WebP, JPG ou PNG.");
      return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(arquivo); });
    },
    async resumoMensal(meses) {
      const out = [];
      const base = new Date(agora.getFullYear(), agora.getMonth(), 1);
      for (let i = meses - 1; i >= 0; i--) {
        const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
        const chave = mesChave(d);
        const doMes = pedidos.filter((p) => mesChave(p.criado_em) === chave && p.status !== "cancelado");
        out.push({ mes: chave + "-01",
          faturamento: doMes.reduce((s, p) => s + p.total, 0),
          concluido: doMes.filter((p) => p.status === "concluido").reduce((s, p) => s + p.total, 0),
          em_aberto: doMes.filter((p) => p.status !== "concluido").reduce((s, p) => s + p.total, 0),
          pedidos: doMes.length });
      }
      return espera(out);
    },
    async boletos() { return espera(boletos); },
    async atualizarBoleto(id, campos) { const b = boletos.find((x) => x.id === id); Object.assign(b, campos); return espera(b); },
    async google(acao, dados) {
      if (acao === "status") return { conectado: true, email: "agenda@exemplo.test" };
      if (acao === "sincronizar") return { agendados: 0 };
      if (acao === "agendar") {
        const p = pedidos.find((x) => x.id === dados.pedido_id);
        p.google_evento_id = "demo";
        return { agendado: true };
      }
      if (acao === "listar_eventos") {
        const lista = pedidos.filter((p) => ABERTOS.includes(p.status) && p.prazo_entrega && diasAte(p.prazo_entrega) >= 0)
          .map((p) => ({ id: p.id, titulo: `Entrega #${p.numero} · ${p.clientes.nome}`, inicio: p.prazo_entrega, dia_inteiro: true, pedido_id: p.id }));
        return { eventos: lista.concat(eventos).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio))) };
      }
      if (acao === "criar_compromisso") { eventos.push({ id: uuid(), titulo: dados.titulo, inicio: dados.inicio, fim: dados.fim, dia_inteiro: false }); return { id: "demo" }; }
      if (acao === "enviar_boleto") {
        const p = pedidos.find((x) => x.id === dados.pedido_id);
        const b = { id: uuid(), pedido_id: p ? p.id : null, valor: dados.valor, vencimento: dados.vencimento, status: "pendente", nome_arquivo: dados.nome_arquivo || "boleto.pdf", drive_link: null, pedidos: p ? { numero: p.numero } : null, clientes: p ? { nome: p.clientes.nome } : null };
        boletos.unshift(b); return { boleto: b };
      }
      return {};
    },
    async googleConectar() { throw new Error("No modo demonstração a conexão com o Google é simulada."); },
    aoNovoPedido() {}
  };
}

/* ---------------------------------------------------------
   Estado da tela
   --------------------------------------------------------- */
const S = {
  usuario: null, perfil: null,
  pedidos: [], clientes: [], produtos: [], boletos: [], resumo: [], opinioes: null,
  carregando: true, erro: null,
  google: { conectado: false, verificado: false, erro: null },
  tela: "visao",
  filtro: { status: "todos", busca: "", periodo: "todos", pagina: 1, campo: "numero", dir: -1 },
  planilhaMes: mesChave(new Date()),
  grafico: null
};
const POR_PAGINA = 20;
const ehAdmin = () => S.perfil && S.perfil.papel === "admin";

let API;
try { API = DEMO ? criarApiDemo() : criarApiSupabase(); }
catch (e) {
  document.body.prepend(h("div", { class: "erro-bloco", style: "margin:16px" }, ic("alerta"), mensagemErro(e)));
  return;
}

/* ---------------------------------------------------------
   Login, sessão e inatividade
   --------------------------------------------------------- */
async function iniciar() {
  $("#btnSair").append(ic("sair"));
  $("#btnMenu").append(ic("menu"));
  $("#btnNovoPedido").append(ic("mais"), h("span", { text: "Novo pedido" }));
  if (DEMO) $("#faixaDemo").classList.remove("oculto");

  let sessao = null;
  try { sessao = await API.sessao(); } catch (_) { sessao = null; }
  if (sessao) await entrarNoApp(sessao.user);
  else mostrarLogin();

  API.aoMudarSessao((ev, s) => {
    if (ev === "SIGNED_OUT") mostrarLogin();
    if (ev === "TOKEN_REFRESHED" && !s) mostrarLogin();
  });
}

function mostrarLogin() {
  $("#app").classList.add("oculto");
  $("#telaLogin").classList.remove("oculto");
  $("#loginEmail").focus();
}

$("#formLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#loginEmail").value.trim();
  const senha = $("#loginSenha").value;
  const caixa = $("#loginErro");
  caixa.classList.add("oculto");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || senha.length < 6) {
    caixa.textContent = "Preencha um e-mail válido e a senha (mínimo 6 caracteres).";
    caixa.classList.remove("oculto"); return;
  }
  const btn = $("#btnEntrar"); btn.disabled = true; btn.textContent = "Entrando…";
  try {
    const r = await API.entrar(email, senha);
    $("#loginSenha").value = "";
    await entrarNoApp(r.user);
  } catch (err) {
    caixa.textContent = mensagemErro(err); caixa.classList.remove("oculto");
  } finally { btn.disabled = false; btn.textContent = "Entrar"; }
});

async function entrarNoApp(user) {
  S.usuario = user;
  try { S.perfil = await API.perfil(user.id); }
  catch (_) { S.perfil = null; }
  if (!S.perfil || !["admin", "vendedor"].includes(S.perfil.papel)) {
    await API.sair();
    const caixa = $("#loginErro");
    caixa.textContent = "Seu usuário ainda não foi liberado. Peça para a administradora mudar seu papel para vendedor ou admin.";
    caixa.classList.remove("oculto");
    mostrarLogin(); return;
  }
  $("#telaLogin").classList.add("oculto");
  $("#app").classList.remove("oculto");
  $("#quemNome").textContent = S.perfil.nome || user.email;
  $("#quemPapel").textContent = S.perfil.papel;
  montarMenu();
  irPara(lerHash());
  vigiarInatividade();
  await carregarTudo();
  API.aoNovoPedido(aoMudarPedidoRemoto);
  verificarGoogle();
}

$("#btnSair").addEventListener("click", () => API.sair());

function vigiarInatividade() {
  const limite = (Number(CFG.MINUTOS_INATIVIDADE) || 60) * 60 * 1000;
  let t;
  const reinicia = () => { clearTimeout(t); t = setTimeout(() => { avisar("Você saiu por inatividade.", "erro"); API.sair(); }, limite); };
  ["click", "keydown", "mousemove", "touchstart", "scroll"].forEach((ev) => document.addEventListener(ev, debounce(reinicia, 500), { passive: true }));
  reinicia();
}

/* ---------------------------------------------------------
   Carregamento de dados
   --------------------------------------------------------- */
async function carregarTudo() {
  S.carregando = true; S.erro = null; render();
  try {
    const [pedidos, clientes, produtos, resumo, boletos] = await Promise.all([
      API.pedidos(), API.clientes(), API.produtos(), API.resumoMensal(12), API.boletos().catch(() => [])
    ]);
    Object.assign(S, { pedidos, clientes, produtos, resumo, boletos });
    API.opinioes().then((o) => { S.opinioes = o; if (S.tela === "opinioes") render(); }).catch(() => { S.opinioes = []; });
  } catch (e) {
    S.erro = mensagemErro(e);
  } finally {
    S.carregando = false; render();
  }
}

const recarregarPedidos = debounce(async () => {
  try {
    const [pedidos, resumo, clientes] = await Promise.all([API.pedidos(), API.resumoMensal(12), API.clientes()]);
    Object.assign(S, { pedidos, resumo, clientes });
    render();
  } catch (e) { avisar(mensagemErro(e), "erro"); }
}, 700);

function aoMudarPedidoRemoto(payload) {
  if (payload.eventType === "INSERT" && payload.new && payload.new.origem === "site") {
    avisar("Novo pedido #" + payload.new.numero + " chegou do site!", "novo");
  }
  recarregarPedidos();
}

async function verificarGoogle() {
  try {
    const st = await API.google("status");
    S.google = { conectado: !!st.conectado, email: st.email, verificado: true, erro: null };
    if (st.conectado) {
      API.google("sincronizar").then((r) => {
        if (r && r.agendados) { avisar(r.agendados + " entrega(s) adicionada(s) na Google Agenda."); recarregarPedidos(); }
      }).catch(() => {});
    }
  } catch (e) {
    S.google = { conectado: false, verificado: true, erro: mensagemErro(e) };
  }
  if (S.tela === "agenda") render();
}

/* ---------------------------------------------------------
   Navegação
   --------------------------------------------------------- */
const TELAS = [
  { id: "visao", rot: "Visão geral", ic: "visao" },
  { id: "pedidos", rot: "Pedidos", ic: "pedidos" },
  { id: "planilha", rot: "Planilha", ic: "planilha" },
  { id: "clientes", rot: "Clientes", ic: "clientes" },
  { id: "produtos", rot: "Produtos", ic: "produtos" },
  { id: "opinioes", rot: "Opiniões", ic: "estrela" },
  { id: "agenda", rot: "Agenda", ic: "agenda" },
  { id: "boletos", rot: "Boletos", ic: "boletos" }
];
function lerHash() {
  const id = location.hash.replace(/^#/, "").split("?")[0];
  return TELAS.some((t) => t.id === id) ? id : "visao";
}
function montarMenu() {
  const nav = $("#menu"); nav.replaceChildren();
  TELAS.forEach((t) => {
    nav.append(h("a", { href: "#" + t.id, "data-id": t.id }, ic(t.ic), h("span", { text: t.rot }),
      t.id === "pedidos" ? h("span", { class: "cont oculto", id: "contAtrasados" }) : null));
  });
}
function irPara(id) {
  S.tela = id;
  document.querySelectorAll("#menu a").forEach((a) => a.setAttribute("aria-current", a.dataset.id === id ? "page" : "false"));
  document.querySelectorAll("main>section").forEach((s) => s.classList.toggle("oculto", s.dataset.tela !== id));
  $("#tituloTela").textContent = TELAS.find((t) => t.id === id).rot;
  fecharMenu();
  render();
  const q = location.hash.split("?")[1] || "";
  if (q.includes("google=ok")) { avisar("Conta Google conectada!"); history.replaceState(null, "", "#agenda"); verificarGoogle(); }
  if (q.includes("google=conta")) { avisar("Essa não é a conta Google da loja. Entre com a conta configurada e tente de novo.", "erro"); history.replaceState(null, "", "#agenda"); }
  if (q.includes("google=erro")) { avisar("Não foi possível conectar o Google. Tente de novo.", "erro"); history.replaceState(null, "", "#agenda"); }
}
window.addEventListener("hashchange", () => irPara(lerHash()));
function abrirMenu() { $("#lateral").classList.add("aberta"); $("#veu").classList.remove("oculto"); $("#btnMenu").setAttribute("aria-expanded", "true"); }
function fecharMenu() { $("#lateral").classList.remove("aberta"); $("#veu").classList.add("oculto"); $("#btnMenu").setAttribute("aria-expanded", "false"); }
$("#btnMenu").addEventListener("click", abrirMenu);
$("#veu").addEventListener("click", fecharMenu);
$("#btnNovoPedido").addEventListener("click", () => abrirNovoPedido());

/* ---------------------------------------------------------
   Render geral
   --------------------------------------------------------- */
function render() {
  const atrasados = S.pedidos.filter(estaAtrasado).length;
  const cont = $("#contAtrasados");
  if (cont) { cont.textContent = atrasados; cont.classList.toggle("oculto", !atrasados); cont.title = atrasados + " atrasado(s)"; }

  const sec = document.querySelector(`main>section[data-tela="${S.tela}"]`);
  if (!sec) return;
  if (S.erro) {
    sec.replaceChildren(h("div", { class: "cartao" }, h("div", { class: "erro-bloco" }, ic("alerta"),
      h("div", null, h("b", { text: "Não consegui carregar os dados. " }), S.erro)),
      h("div", { style: "margin-top:16px" }, h("button", { class: "btn btn-sec", onclick: carregarTudo }, ic("sync"), "Tentar de novo"))));
    return;
  }
  const r = { visao: telaVisao, pedidos: telaPedidos, planilha: telaPlanilha, clientes: telaClientes, produtos: telaProdutos, opinioes: telaOpinioes, agenda: telaAgenda, boletos: telaBoletos }[S.tela];
  sec.replaceChildren(...[].concat(r()));
}

function esqueleto(linhas, altura) {
  return h("div", { style: "display:flex;flex-direction:column;gap:10px" },
    Array.from({ length: linhas }, () => h("div", { class: "esqueleto", style: `height:${altura || 18}px` })));
}
function vazio(icone, titulo, texto, acao) {
  return h("div", { class: "vazio" }, h("div", { class: "bola" }, ic(icone)), h("b", { text: titulo }), h("span", { text: texto }), acao || null);
}

/* ---------------------------------------------------------
   TELA: Visão geral
   --------------------------------------------------------- */
function telaVisao() {
  const mesAtual = mesChave(new Date());
  const r = S.resumo || [];
  const atual = r.find((m) => String(m.mes).slice(0, 7) === mesAtual) || { faturamento: 0, pedidos: 0 };
  const anterior = r.length > 1 ? r[r.length - 2] : { faturamento: 0, pedidos: 0 };
  const fat = Number(atual.faturamento), fatAnt = Number(anterior.faturamento);
  const nPed = Number(atual.pedidos), nPedAnt = Number(anterior.pedidos);
  const ticket = nPed ? fat / nPed : 0, ticketAnt = nPedAnt ? fatAnt / nPedAnt : 0;
  const atrasados = S.pedidos.filter(estaAtrasado);

  function comparacao(v, ant, ehDinheiro) {
    if (!ant) return h("span", { class: "comp", text: "sem dados do mês passado" });
    const pct = ((v - ant) / ant) * 100;
    const sobe = pct >= 0;
    return h("span", { class: "comp" }, h("b", { class: sobe ? "sobe" : "desce", text: (sobe ? "▲ " : "▼ ") + Math.abs(pct).toFixed(0) + "%" }),
      " vs mês passado (" + (ehDinheiro ? brl(ant) : fmtInt.format(ant)) + ")");
  }
  function kpi(rot, valor, comp, classe) {
    return h("div", { class: "cartao kpi" + (classe ? " " + classe : "") },
      h("div", { class: "rot" }, h("span", { class: "pino" }), rot),
      S.carregando ? h("div", { class: "esqueleto", style: "height:38px;margin:8px 0" }) : h("div", { class: "val", text: valor }),
      S.carregando ? null : comp);
  }

  const kpis = h("div", { class: "kpis" },
    kpi("Faturamento de " + MESES_LONGOS[new Date().getMonth()], brl(fat), comparacao(fat, fatAnt, true)),
    kpi("Pedidos no mês", fmtInt.format(nPed), comparacao(nPed, nPedAnt)),
    kpi("Ticket médio", brl(ticket), comparacao(ticket, ticketAnt, true)),
    kpi("Pedidos atrasados", fmtInt.format(atrasados.length),
      h("span", { class: "comp" }, atrasados.length ? h("a", { href: "#pedidos", onclick: () => { S.filtro.status = "atrasado"; S.filtro.pagina = 1; } , text: "Ver atrasados" }) : "Nenhum atraso. Tudo em dia."),
      atrasados.length ? "alerta" : null)
  );

  // Gráfico de faturamento mensal (barras empilhadas: concluído + em aberto)
  const canvas = h("canvas", { role: "img", "aria-label": "Faturamento mensal dos últimos 12 meses" });
  const tabelaFat = h("div", { class: "tabela-wrap oculto" }, h("table", null,
    h("thead", null, h("tr", null, h("th", { text: "Mês" }), h("th", { class: "num", text: "Concluído" }), h("th", { class: "num", text: "Em aberto" }), h("th", { class: "num", text: "Total" }), h("th", { class: "num", text: "Pedidos" }))),
    h("tbody", null, r.slice().reverse().map((m) => {
      const d = dataLocal(m.mes);
      return h("tr", null, h("td", { text: MESES_LONGOS[d.getMonth()] + " " + d.getFullYear() }), h("td", { class: "num", text: brl(m.concluido) }), h("td", { class: "num", text: brl(m.em_aberto) }), h("td", { class: "num forte", text: brl(m.faturamento) }), h("td", { class: "num", text: m.pedidos }));
    }))));
  const caixaGrafico = h("div", { class: "grafico" }, canvas);
  const btnTabela = h("button", { class: "btn btn-fan btn-mini", onclick: () => {
    const mostra = tabelaFat.classList.toggle("oculto");
    caixaGrafico.classList.toggle("oculto", !mostra);
    btnTabela.textContent = mostra ? "Ver como tabela" : "Ver gráfico";
  }, text: "Ver como tabela" });

  const cartaoFat = h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Faturamento mensal" }), btnTabela,
      h("p", { class: "sub", text: "Soma dos pedidos de cada mês, sem os cancelados. Calculado no banco." })),
    h("div", { class: "legenda" },
      h("span", null, h("i", { style: "background:var(--serie-1)" }), "Concluído"),
      h("span", null, h("i", { style: "background:var(--serie-2)" }), "Em aberto (novo, em produção, pronto, enviado)")),
    S.carregando ? esqueleto(1, 260) : (r.some((m) => Number(m.faturamento) > 0) ? [caixaGrafico, tabelaFat] : vazio("visao", "Ainda sem faturamento", "Quando os pedidos chegarem, o gráfico aparece aqui.")));

  // Status dos pedidos
  const contagem = Object.keys(STATUS).map((k) => ({ k, n: S.pedidos.filter((p) => p.status === k).length }));
  const maior = Math.max(1, ...contagem.map((c) => c.n));
  const cartaoStatus = h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Status dos pedidos" }), h("a", { href: "#pedidos", class: "btn btn-fan btn-mini", text: "Abrir pedidos" })),
    S.carregando ? esqueleto(4, 22) : h("div", { class: "lista-status" }, contagem.map((c) =>
      h("div", { class: "l" }, etiqueta(c.k), h("div", { class: "trilho" }, h("i", { style: `width:${(c.n / maior) * 100}%;background:${STATUS[c.k].cor}` })), h("span", { class: "n", text: c.n })))),
    h("div", { style: "height:24px" }),
    h("h3", { text: "Próximas entregas", style: "font-size:1.05rem;margin-bottom:4px" }),
    S.carregando ? esqueleto(3, 40) : listaEntregas(7));

  // Últimos pedidos
  const ultimos = S.pedidos.slice(0, 6);
  const cartaoUltimos = h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Últimos pedidos" }), h("a", { href: "#pedidos", class: "btn btn-fan btn-mini", text: "Ver todos" })),
    S.carregando ? esqueleto(5, 34) : (ultimos.length ? tabelaPedidos(ultimos, true) : vazio("pedidos", "Nenhum pedido ainda", "Os pedidos feitos no site aparecem aqui na hora.")));

  setTimeout(() => desenharGrafico(canvas), 0);
  return [kpis, h("div", { class: "duas" }, cartaoFat, cartaoStatus), cartaoUltimos];
}

function listaEntregas(dias) {
  const proximos = S.pedidos
    .filter((p) => ["novo", "em_andamento", "pronto"].includes(p.status) && p.prazo_entrega && diasAte(p.prazo_entrega) <= dias)
    .sort((a, b) => a.prazo_entrega.localeCompare(b.prazo_entrega)).slice(0, 6);
  if (!proximos.length) return h("p", { class: "ajuda", text: "Nenhuma entrega marcada para os próximos " + dias + " dias." });
  return h("div", { class: "lista" }, proximos.map((p) => {
    const d = dataLocal(p.prazo_entrega);
    const n = diasAte(p.prazo_entrega);
    return h("div", { class: "item linha-click", onclick: () => abrirPedido(p.id), tabindex: "0", onkeydown: (e) => { if (e.key === "Enter") abrirPedido(p.id); } },
      h("div", { class: "data" }, h("b", { text: d.getDate() }), h("small", { text: MESES[d.getMonth()] })),
      h("div", { class: "meio" }, h("b", { text: "#" + p.numero + " · " + (p.clientes ? p.clientes.nome : "") }),
        h("span", { text: resumoItens(p) + " · " + (n < 0 ? Math.abs(n) + " dia(s) de atraso" : n === 0 ? "hoje" : "em " + n + " dia(s)") })),
      p.prioridade ? h("span", { class: "prio", title: "Prioridade" }, ic("raio")) : null);
  }));
}

function desenharGrafico(canvas) {
  if (!window.Chart || !canvas.isConnected) return;
  if (S.grafico) { S.grafico.destroy(); S.grafico = null; }
  const r = S.resumo || [];
  const rotulos = r.map((m) => { const d = dataLocal(m.mes); return MESES[d.getMonth()] + "/" + String(d.getFullYear()).slice(2); });
  const css = getComputedStyle(document.documentElement);
  S.grafico = new Chart(canvas, {
    type: "bar",
    data: {
      labels: rotulos,
      datasets: [
        { label: "Concluído", data: r.map((m) => Number(m.concluido)), backgroundColor: css.getPropertyValue("--serie-1").trim(), borderRadius: 4, borderSkipped: "start", borderColor: "#fff", borderWidth: { top: 2 }, maxBarThickness: 34 },
        { label: "Em aberto", data: r.map((m) => Number(m.em_aberto)), backgroundColor: css.getPropertyValue("--serie-2").trim(), borderRadius: 4, borderSkipped: "start", borderColor: "#fff", borderWidth: { top: 2 }, maxBarThickness: 34 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: matchMedia("(prefers-reduced-motion: reduce)").matches ? false : { duration: 250 },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#2A1F26", padding: 12, cornerRadius: 8, titleFont: { family: "Archivo", weight: "600" }, bodyFont: { family: "Archivo" },
          callbacks: {
            label: (c) => " " + c.dataset.label + ": " + brl(c.parsed.y),
            footer: (itens) => "Total: " + brl(itens.reduce((s, i) => s + i.parsed.y, 0))
          }
        }
      },
      scales: {
        x: { stacked: true, grid: { display: false }, border: { color: "#EFE3E7" }, ticks: { color: "#6E6169", font: { family: "Archivo", size: 12 } } },
        y: { stacked: true, beginAtZero: true, grid: { color: "#F5ECEF" }, border: { display: false },
             ticks: { color: "#6E6169", font: { family: "Archivo", size: 12 }, maxTicksLimit: 5, callback: (v) => "R$ " + fmtInt.format(v) } }
      }
    }
  });
}

/* ---------------------------------------------------------
   TELA: Pedidos
   --------------------------------------------------------- */
function resumoItens(p) {
  const itens = p.itens_pedido || [];
  if (!itens.length) return "sem itens";
  const total = itens.reduce((s, i) => s + i.qtd, 0);
  const primeiro = itens[0].produto_nome;
  return itens.length === 1 ? `${total}x ${primeiro}` : `${total} peças · ${itens.length} produtos`;
}

function filtrarPedidos() {
  const f = S.filtro;
  const termo = f.busca.trim().toLowerCase();
  const hoje = new Date();
  let lista = S.pedidos.filter((p) => {
    if (f.status === "atrasado") { if (!estaAtrasado(p)) return false; }
    else if (f.status !== "todos" && p.status !== f.status) return false;
    if (f.periodo === "mes" && mesChave(p.criado_em) !== mesChave(hoje)) return false;
    if (f.periodo === "mes_passado" && mesChave(p.criado_em) !== mesChave(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1))) return false;
    if (f.periodo === "30" && Date.now() - new Date(p.criado_em) > 30 * 864e5) return false;
    if (termo) {
      const alvo = [p.numero, p.clientes && p.clientes.nome, p.clientes && p.clientes.whatsapp, p.codigo_rastreio, ...(p.itens_pedido || []).map((i) => i.produto_nome + " " + (i.cor || "") + " " + (i.cor2 || ""))].join(" ").toLowerCase();
      if (!alvo.includes(termo)) return false;
    }
    return true;
  });
  const campo = f.campo, dir = f.dir;
  const valor = (p) => campo === "cliente" ? (p.clientes ? p.clientes.nome.toLowerCase() : "")
    : campo === "total" ? Number(p.total)
    : campo === "prazo" ? (p.prazo_entrega || "9999")
    : p.numero;
  lista.sort((a, b) => (valor(a) > valor(b) ? 1 : valor(a) < valor(b) ? -1 : 0) * dir);
  return lista;
}

function telaPedidos() {
  const f = S.filtro;
  const lista = filtrarPedidos();
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  if (f.pagina > paginas) f.pagina = paginas;
  const pagina = lista.slice((f.pagina - 1) * POR_PAGINA, f.pagina * POR_PAGINA);

  const chips = h("div", { class: "filtros", role: "group", "aria-label": "Filtrar por status" },
    [["todos", "Todos"], ...Object.entries(STATUS).map(([k, v]) => [k, v.rot]), ["atrasado", "Atrasados"]].map(([k, rot]) => {
      const n = k === "todos" ? S.pedidos.length : k === "atrasado" ? S.pedidos.filter(estaAtrasado).length : S.pedidos.filter((p) => p.status === k).length;
      return h("button", { class: "chip", "aria-pressed": String(f.status === k), onclick: () => { f.status = k; f.pagina = 1; render(); } }, rot, h("span", { class: "n", text: "(" + n + ")" }));
    }));

  const busca = h("input", { type: "search", placeholder: "Buscar nº, cliente, produto ou cor", value: f.busca, "aria-label": "Buscar pedidos" });
  busca.addEventListener("input", debounce(() => { f.busca = busca.value; f.pagina = 1; render(); const b = $("main input[type=search]"); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 250));
  const periodo = h("select", { "aria-label": "Período", onchange: (e) => { f.periodo = e.target.value; f.pagina = 1; render(); } },
    [["todos", "Todo o período"], ["mes", "Este mês"], ["mes_passado", "Mês passado"], ["30", "Últimos 30 dias"]].map(([v, t]) => h("option", { value: v, selected: f.periodo === v, text: t })));

  const barra = h("div", { class: "filtros" },
    h("div", { class: "busca" }, ic("busca"), busca), periodo,
    h("button", { class: "btn btn-sec btn-mini empurra", onclick: () => exportarCSVPedidos(lista) }, ic("download"), "Exportar CSV"));

  let corpo;
  if (S.carregando) corpo = esqueleto(8, 36);
  else if (!S.pedidos.length) corpo = vazio("pedidos", "Nenhum pedido ainda", "Assim que uma cliente pedir pelo site, o pedido aparece aqui sozinho.", h("button", { class: "btn btn-pri", onclick: () => abrirNovoPedido() }, ic("mais"), "Lançar pedido manual"));
  else if (!lista.length) corpo = vazio("busca", "Nada encontrado", "Tente outro filtro ou outra busca.", h("button", { class: "btn btn-sec", onclick: () => { Object.assign(f, { status: "todos", busca: "", periodo: "todos" }); render(); } }, "Limpar filtros"));
  else corpo = [tabelaPedidos(pagina, false),
    h("div", { class: "paginacao" },
      h("span", { text: `${lista.length} pedido(s) · ${brl(lista.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.total), 0))} sem cancelados` }),
      h("span", null,
        h("button", { class: "btn btn-sec btn-mini", disabled: f.pagina <= 1, onclick: () => { f.pagina--; render(); } }, "Anterior"),
        h("span", { text: `  ${f.pagina} de ${paginas}  ` }),
        h("button", { class: "btn btn-sec btn-mini", disabled: f.pagina >= paginas, onclick: () => { f.pagina++; render(); } }, "Próxima")))];

  return h("div", { class: "cartao" }, h("div", { style: "display:flex;flex-direction:column;gap:12px;margin-bottom:16px" }, chips, barra), corpo);
}

function cabecalhoOrdenavel(rot, campo, classe) {
  const f = S.filtro;
  const ativo = f.campo === campo;
  return h("th", { class: classe || null, "aria-sort": ativo ? (f.dir > 0 ? "ascending" : "descending") : "none" },
    h("button", { onclick: () => { if (f.campo === campo) f.dir *= -1; else { f.campo = campo; f.dir = campo === "cliente" ? 1 : -1; } render(); } }, rot, ic("ordenar")));
}

function tabelaPedidos(lista, compacta) {
  const cab = compacta
    ? h("tr", null, h("th", { text: "Nº" }), h("th", { text: "Cliente" }), h("th", { text: "Itens" }), h("th", { class: "num", text: "Total" }), h("th", { text: "Status" }))
    : h("tr", null, cabecalhoOrdenavel("Nº", "numero"), cabecalhoOrdenavel("Cliente", "cliente"), h("th", { text: "Itens" }),
        cabecalhoOrdenavel("Total", "total", "num"), cabecalhoOrdenavel("Prazo", "prazo"), h("th", { text: "Status" }), h("th", { text: "Origem" }));
  return h("div", { class: "tabela-wrap" }, h("table", null, h("thead", null, cab), h("tbody", null, lista.map((p) => {
    const abrir = () => abrirPedido(p.id);
    const celCliente = h("td", null, h("div", { class: "forte", text: p.clientes ? p.clientes.nome : "—" }),
      compacta ? null : h("div", { class: "fraco", text: fmtDataHora(p.criado_em) }));
    const celNum = h("td", null, h("span", { class: "forte", text: "#" + p.numero }), p.prioridade ? h("span", { class: "prio", title: "Prioridade" }, " ", ic("raio")) : null);
    const tr = h("tr", { class: "linha-click" });
    tr.addEventListener("click", (e) => { if (!e.target.closest("select,button,a")) abrir(); });
    if (compacta) {
      tr.append(celNum, celCliente, h("td", { text: resumoItens(p) }), h("td", { class: "num forte", text: brl(p.total) }), h("td", null, h("div", { class: "etqs" }, etiqueta(p.status), seloAtraso(p))));
    } else {
      const n = p.prazo_entrega ? diasAte(p.prazo_entrega) : null;
      tr.append(celNum, celCliente, h("td", { text: resumoItens(p) }), h("td", { class: "num forte", text: brl(p.total) }),
        h("td", null, h("div", { text: p.prazo_entrega ? fmtData(p.prazo_entrega) : "Sem pressa" }),
          n !== null && ["novo", "em_andamento"].includes(p.status) ? h("div", { class: "fraco" + (n < 0 ? " alerta-txt" : ""), text: n < 0 ? Math.abs(n) + " dia(s) atrasado" : n === 0 ? "entrega hoje" : "faltam " + n + " dia(s)" }) : null),
        h("td", null, seletorStatus(p)),
        h("td", null, h("span", { class: "etq neutra", text: p.origem === "site" ? "Site" : "Painel" })));
    }
    return tr;
  }))));
}

function seletorStatus(p) {
  const sel = h("select", { class: "status-sel " + p.status, "aria-label": "Status do pedido #" + p.numero },
    Object.entries(STATUS).map(([k, v]) => h("option", { value: k, selected: p.status === k, text: v.rot })));
  sel.addEventListener("change", async () => {
    const novo = sel.value;
    sel.disabled = true;
    try { await mudarPedido(p.id, { status: novo }); avisar("Pedido #" + p.numero + " agora está " + STATUS[novo].rot.toLowerCase() + "."); }
    catch (e) { sel.value = p.status; avisar(mensagemErro(e), "erro"); }
    finally { sel.disabled = false; }
  });
  return sel;
}

// Atualiza no banco, troca na memória e reflete na agenda do Google
async function mudarPedido(id, campos) {
  const atualizado = await API.atualizarPedido(id, campos);
  const i = S.pedidos.findIndex((x) => x.id === id);
  if (i >= 0) S.pedidos[i] = Object.assign({}, S.pedidos[i], atualizado);
  API.resumoMensal(12).then((r) => { S.resumo = r; if (S.tela === "visao") render(); }).catch(() => {});
  render();
  const mexeAgenda = "status" in campos || "prazo_entrega" in campos || "entrega_em" in campos || "prioridade" in campos;
  if (S.google.conectado && mexeAgenda) {
    API.google("agendar", { pedido_id: id }).then(() => recarregarPedidos()).catch((e) => avisar("Agenda: " + mensagemErro(e), "erro"));
  }
  return S.pedidos[i];
}

/* ---------- detalhe do pedido (gaveta) ---------- */
function abrirPedido(id) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p) return;
  const cli = p.clientes || {};
  const g = $("#gavetaConteudo");
  const textoZap = p.status === "enviado" && p.codigo_rastreio
    ? `Olá, ${cli.nome || ""}! Seu pedido #${p.numero} da Nuvella foi enviado. Código de rastreio: ${p.codigo_rastreio}`
    : `Olá, ${cli.nome || ""}! Aqui é da Nuvella. Recebemos seu pedido #${p.numero} (${brl(p.total)}).`;

  const prazo = h("input", { type: "date", value: p.prazo_entrega || "" });
  const entrega = h("input", { type: "datetime-local", value: p.entrega_em ? toLocalInput(p.entrega_em) : "" });
  const prio = h("input", { type: "checkbox", checked: p.prioridade });
  const obs = h("textarea", { rows: "3", maxlength: "1000", value: p.observacoes || "" });
  const rastreio = h("input", { type: "text", maxlength: "40", value: p.codigo_rastreio || "", placeholder: "Ex.: AB123456789BR" });

  const salvar = h("button", { class: "btn btn-pri", onclick: async () => {
    salvar.disabled = true;
    try {
      await mudarPedido(p.id, {
        prazo_entrega: prazo.value || null, prazo_tipo: prazo.value ? "data" : "flexivel",
        entrega_em: entrega.value ? new Date(entrega.value).toISOString() : null,
        prioridade: prio.checked, observacoes: obs.value.trim() || null,
        codigo_rastreio: rastreio.value.trim().toUpperCase() || null
      });
      avisar("Pedido #" + p.numero + " atualizado.");
      fechar("gaveta");
    } catch (e) { avisar(mensagemErro(e), "erro"); }
    finally { salvar.disabled = false; }
  } }, ic("check"), "Salvar");

  const agendar = h("button", { class: "btn btn-sec", onclick: async () => {
    if (!S.google.conectado) { avisar("Conecte a conta Google na aba Agenda primeiro.", "erro"); return; }
    agendar.disabled = true;
    try {
      const r = await API.google("agendar", { pedido_id: p.id });
      avisar(r.agendado ? "Entrega na Google Agenda!" : "Defina um prazo ou horário de entrega antes de agendar.", r.agendado ? null : "erro");
      recarregarPedidos();
    } catch (e) { avisar(mensagemErro(e), "erro"); }
    finally { agendar.disabled = false; }
  } }, ic("agenda"), p.google_evento_id ? "Atualizar na agenda" : "Pôr na Google Agenda");

  g.replaceChildren(
    h("header", null, h("h2", { text: "Pedido #" + p.numero }), etiqueta(p.status), seloAtraso(p),
      h("button", { class: "btn btn-fan", "aria-label": "Fechar", onclick: () => fechar("gaveta") }, ic("x"))),
    h("div", { class: "corpo" },
      h("dl", { class: "det" },
        h("dt", { text: "Cliente" }), h("dd", { text: cli.nome || "—" }),
        h("dt", { text: "WhatsApp" }), h("dd", null, cli.whatsapp ? h("a", { href: linkZap(cli.whatsapp, textoZap), target: "_blank", rel: "noopener noreferrer" }, fmtZap(cli.whatsapp)) : "—"),
        h("dt", { text: "Feito em" }), h("dd", { text: fmtDataHora(p.criado_em) + " · " + (p.origem === "site" ? "pelo site" : "no painel") }),
        cli.email ? [h("dt", { text: "E-mail" }), h("dd", { text: cli.email })] : null,
        h("dt", { text: "Entrega" }), h("dd", { text: textoEntrega(p) }),
        p.enviado_em ? [h("dt", { text: "Enviado em" }), h("dd", { text: fmtDataHora(p.enviado_em) })] : null,
        h("dt", { text: "Pagamento" }), h("dd", { text: textoPagamento(p) }),
        h("dt", { text: "Agenda" }), h("dd", { text: p.google_evento_id ? "Na Google Agenda" : "Ainda não agendado" })),
      h("div", { class: "bloco-rosa" }, h("table", { class: "mini-tabela" },
        h("thead", null, h("tr", null, h("th", { text: "Produto" }), h("th", { class: "num", text: "Qtd" }), h("th", { class: "num", text: "Unit." }), h("th", { class: "num", text: "Valor" }))),
        h("tbody", null, (p.itens_pedido || []).map((i) => h("tr", null,
          h("td", null, h("div", { class: "forte", text: i.produto_nome }), h("div", { class: "fraco", text: [[i.cor, i.cor2].filter(Boolean).join(" / "), i.modelo, i.atacado ? "atacado" : ""].filter(Boolean).join(" · ") })),
          h("td", { class: "num", text: i.qtd }), h("td", { class: "num", text: brl(i.preco_unit) }), h("td", { class: "num forte", text: brl(i.subtotal) })))),
        h("tfoot", null, h("tr", null, h("td", { colspan: "3", class: "forte", text: "Total" }), h("td", { class: "num forte", text: brl(p.total) }))))),
      h("label", { class: "campo" }, "Status", seletorStatus(p)),
      h("div", { class: "grade-2" },
        h("label", { class: "campo" }, "Prazo (até o dia)", prazo),
        h("label", { class: "campo" }, "Horário combinado", entrega)),
      p.entrega_tipo === "envio" || p.codigo_rastreio ? h("label", { class: "campo" }, "Código de rastreio (Correios)", rastreio) : null,
      h("label", { class: "check" }, prio, "Pedido prioritário"),
      h("label", { class: "campo" }, "Observações", obs)),
    h("footer", null,
      cli.whatsapp ? h("a", { class: "btn btn-sec", href: linkZap(cli.whatsapp, textoZap), target: "_blank", rel: "noopener noreferrer" }, ic("conversa"), "WhatsApp") : null,
      ehAdmin() ? h("button", { class: "btn btn-sec", onclick: () => { fechar("gaveta"); abrirBoleto(p.id); } }, ic("boletos"), "Boleto") : null,
      agendar, salvar));
  abrir("gaveta");
}
function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ---------- novo pedido manual ---------- */
function abrirNovoPedido() {
  const ativos = S.produtos.filter((p) => p.ativo);
  if (!ativos.length) { avisar("Cadastre um produto antes de lançar pedidos.", "erro"); location.hash = "#produtos"; return; }
  const d = $("#dlgConteudo");
  const selCliente = h("select", null, h("option", { value: "", text: "+ Cliente nova" }),
    S.clientes.map((c) => h("option", { value: c.id, text: c.nome + (c.whatsapp ? " · " + fmtZap(c.whatsapp) : "") })));
  const nome = h("input", { type: "text", maxlength: "80", placeholder: "Nome da cliente" });
  const zap = h("input", { type: "tel", placeholder: "(85) 99999-9999" });
  const novaCli = h("div", { class: "grade-2" }, h("label", { class: "campo" }, "Nome", nome), h("label", { class: "campo" }, "WhatsApp", zap));
  selCliente.addEventListener("change", () => novaCli.classList.toggle("oculto", !!selCliente.value));

  const itensBox = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
  const totalEl = h("b", { text: brl(0) });
  // atacado é automático no banco: a partir da quantidade mínima
  function precoPrevisto(prod, qtd) {
    if (prod.preco_atacado !== null && prod.preco_atacado !== undefined && qtd >= prod.atacado_min) return Math.min(prod.preco, prod.preco_atacado);
    return Number(prod.preco);
  }
  function atualizarTotal() {
    let t = 0;
    itensBox.querySelectorAll(".item-linha").forEach((l) => {
      const prod = ativos.find((p) => p.id === l.querySelector("select").value);
      const qtd = Math.max(1, Math.min(999, parseInt(l.querySelector("input[type=number]").value, 10) || 1));
      if (prod) t += precoPrevisto(prod, qtd) * qtd;
    });
    totalEl.textContent = brl(t);
  }
  function linhaItem() {
    const sel = h("select", { "aria-label": "Produto" }, ativos.map((p) => h("option", { value: p.id, text: p.nome + " · " + brl(p.preco) })));
    const cor = h("input", { type: "text", maxlength: "60", placeholder: "Cor (ex: Vinho / Nude)" });
    const qtd = h("input", { type: "number", min: "1", max: "999", value: "1", "aria-label": "Quantidade" });
    const modelo = h("select", { "aria-label": "Modelo", class: "sel-modelo" });
    const estoque = h("div", { class: "fraco" });
    const trocarProduto = () => {
      const prod = ativos.find((p) => p.id === sel.value) || {};
      modelo.replaceChildren(...((prod.modelos && prod.modelos.length) ? prod.modelos : ["—"]).map((m) => h("option", { value: m === "—" ? "" : m, text: m })));
      estoque.textContent = "Estoque: " + (prod.estoque ?? 0);
    };
    sel.addEventListener("change", trocarProduto); trocarProduto();
    const rem = h("button", { class: "btn btn-fan", type: "button", "aria-label": "Remover item", onclick: () => { if (itensBox.children.length > 1) { l.remove(); atualizarTotal(); } } }, ic("lixo"));
    const l = h("div", { class: "item-linha" },
      h("label", { class: "campo" }, "Produto", sel, estoque), h("label", { class: "campo" }, "Cor", cor),
      h("label", { class: "campo" }, "Modelo", modelo),
      h("label", { class: "campo" }, "Qtd", qtd), h("div", { style: "display:flex;gap:4px;align-items:center" }, rem));
    [sel, qtd].forEach((x) => x.addEventListener("input", atualizarTotal));
    itensBox.append(l); atualizarTotal();
  }
  linhaItem();

  const prazo = h("input", { type: "date", min: hojeISO() });
  const pag = h("select", null, ["", "Pix", "Cartão", "Boleto", "Dinheiro"].map((v) => h("option", { value: v, text: v || "—" })));
  const local = h("select", null, Object.entries(ENTREGA).filter(([v]) => v !== "retirada").map(([v, t]) => h("option", { value: v, text: t })));
  const quando = h("select", null, h("option", { value: "agora", text: "Pagar agora" }), h("option", { value: "na_entrega", text: "Pagar ao receber" }));
  const endereco = h("input", { type: "text", maxlength: "400", placeholder: "Rua, número, bairro, cidade - UF, CEP" });
  const prio = h("input", { type: "checkbox" });
  const obs = h("textarea", { rows: "2", maxlength: "1000" });
  const erroEl = h("div", { class: "erro-bloco oculto", role: "alert" });

  const btnSalvar = h("button", { class: "btn btn-pri", type: "submit" }, ic("check"), "Salvar pedido");
  const form = h("form", { novalidate: true },
    h("header", null, h("h2", { text: "Novo pedido" }), h("button", { class: "btn btn-fan", type: "button", "aria-label": "Fechar", onclick: () => fechar("dlg") }, ic("x"))),
    h("div", { class: "corpo" },
      h("label", { class: "campo" }, "Cliente", selCliente), novaCli,
      h("div", null, h("div", { class: "campo", style: "margin-bottom:8px", text: "Itens" }), itensBox,
        h("button", { class: "btn btn-fan btn-mini", type: "button", onclick: linhaItem, style: "margin-top:8px" }, ic("mais"), "Adicionar item")),
      h("div", { class: "grade-3" }, h("label", { class: "campo" }, "Prazo de entrega", prazo), h("label", { class: "campo" }, "Pagamento", pag), h("label", { class: "campo" }, "Entrega", local)),
      h("label", { class: "campo" }, "Quando paga", quando),
      h("label", { class: "campo" }, "Endereço da entrega", endereco),
      h("label", { class: "check" }, prio, "Prioridade"),
      h("label", { class: "campo" }, "Observações", obs),
      h("div", { class: "total-previa" }, h("span", { text: "Total previsto (o banco confere)" }), totalEl), erroEl),
    h("footer", null, h("button", { class: "btn btn-sec", type: "button", onclick: () => fechar("dlg") }, "Cancelar"), btnSalvar));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    erroEl.classList.add("oculto");
    const falha = (t) => { erroEl.textContent = t; erroEl.classList.remove("oculto"); };
    const dados = { cliente_id: selCliente.value || null, prazo_entrega: prazo.value || null, pagamento: pag.value || null,
      entrega_tipo: local.value, endereco_entrega: endereco.value.trim() || null, pagamento_quando: quando.value, cidade: null, prioridade: prio.checked, observacoes: obs.value.trim() || null, itens: [] };
    if (!dados.cliente_id) {
      const n = nome.value.trim(), z = normalizaZap(zap.value);
      if (n.length < 2) return falha("Escreva o nome da cliente.");
      if (!z) return falha("WhatsApp inválido. Use DDD + número.");
      if (S.clientes.some((c) => c.whatsapp === z)) return falha("Já existe cliente com esse WhatsApp. Escolha na lista.");
      dados.novo_cliente = { nome: n, whatsapp: z };
    }
    if (!dados.endereco_entrega) return falha("Escreva o endereço da entrega.");
    itensBox.querySelectorAll(".item-linha").forEach((l) => {
      const prod = ativos.find((p) => p.id === l.querySelector("select").value);
      const cores = l.querySelector("input[type=text]").value.split("/").map((s) => s.trim()).filter(Boolean);
      dados.itens.push({ produto_id: prod.id, produto_nome: prod.nome, cor: cores[0] || null, cor2: cores[1] || null,
        modelo: l.querySelector(".sel-modelo").value || null,
        qtd: Math.max(1, Math.min(999, parseInt(l.querySelector("input[type=number]").value, 10) || 1)), atacado: false });
    });
    btnSalvar.disabled = true;
    try {
      const novo = await API.criarPedido(dados, S.usuario.id);
      S.pedidos.unshift(novo);
      API.produtos().then((l) => { S.produtos = l; }).catch(() => {}); // estoque mudou
      if (dados.novo_cliente) S.clientes = await API.clientes();
      fechar("dlg");
      render();
      avisar("Pedido #" + novo.numero + " criado.");
      recarregarPedidos();
      if (S.google.conectado && novo.prazo_entrega) API.google("agendar", { pedido_id: novo.id }).catch(() => {});
    } catch (err) { falha(mensagemErro(err)); }
    finally { btnSalvar.disabled = false; }
  });
  d.replaceChildren(form);
  abrir("dlg");
}

/* ---------------------------------------------------------
   TELA: Planilha automática (+ PDF)
   --------------------------------------------------------- */
function linhasPlanilha() {
  const linhas = [];
  S.pedidos
    .filter((p) => S.planilhaMes === "todos" || mesChave(p.criado_em) === S.planilhaMes)
    .slice().sort((a, b) => a.numero - b.numero)
    .forEach((p) => (p.itens_pedido || []).forEach((i) => linhas.push({
      numero: p.numero, data: p.criado_em, cliente: p.clientes ? p.clientes.nome : "", produto: i.produto_nome,
      cor: [i.cor, i.cor2].filter(Boolean).join(" / "), qtd: i.qtd, unit: Number(i.preco_unit), valor: Number(i.subtotal), status: p.status
    })));
  return linhas;
}
function rotuloMes(chave) {
  if (chave === "todos") return "Todos os meses";
  const [a, m] = chave.split("-").map(Number);
  return MESES_LONGOS[m - 1].replace(/^./, (c) => c.toUpperCase()) + " de " + a;
}

function telaPlanilha() {
  const linhas = linhasPlanilha();
  const validas = linhas.filter((l) => l.status !== "cancelado");
  const totQtd = validas.reduce((s, l) => s + l.qtd, 0);
  const totVal = validas.reduce((s, l) => s + l.valor, 0);

  const meses = [...new Set(S.pedidos.map((p) => mesChave(p.criado_em)))].sort().reverse();
  if (!meses.includes(mesChave(new Date()))) meses.unshift(mesChave(new Date()));
  const sel = h("select", { "aria-label": "Mês da planilha", onchange: (e) => { S.planilhaMes = e.target.value; render(); } },
    meses.map((m) => h("option", { value: m, selected: S.planilhaMes === m, text: rotuloMes(m) })),
    h("option", { value: "todos", selected: S.planilhaMes === "todos", text: "Todos os meses" }));

  const cabeca = h("div", { class: "planilha-cabeca" },
    h("div", { class: "titulo" }, h("h2", { text: "Planilha de pedidos" }),
      h("p", { text: rotuloMes(S.planilhaMes) + " · cada item de pedido vira uma linha, na hora em que o pedido chega." })),
    h("div", { class: "filtros nao-imprime" }, sel,
      h("button", { class: "btn btn-sec btn-mini", onclick: () => exportarCSVPlanilha(linhas) }, ic("download"), "CSV"),
      h("button", { class: "btn btn-sec btn-mini", onclick: imprimirPlanilha }, ic("imprimir"), "Imprimir"),
      h("button", { class: "btn btn-pri btn-mini", onclick: () => baixarPDF(linhas, totQtd, totVal) }, ic("download"), "Baixar PDF")));

  let corpo;
  if (S.carregando) corpo = esqueleto(10, 30);
  else if (!linhas.length) corpo = vazio("planilha", "Nenhum pedido neste mês", "Escolha outro mês ou aguarde novos pedidos.");
  else corpo = h("div", { class: "tabela-wrap" }, h("table", { class: "planilha" },
    h("thead", null, h("tr", null, h("th", { text: "Nº do pedido" }), h("th", { text: "Data" }), h("th", { text: "Cliente" }), h("th", { text: "Produto" }),
      h("th", { text: "Cor" }), h("th", { class: "num", text: "Quantidade" }), h("th", { class: "num", text: "Valor unit." }), h("th", { class: "num", text: "Valor" }))),
    h("tbody", null, linhas.map((l) => h("tr", { style: l.status === "cancelado" ? "opacity:.5;text-decoration:line-through" : null, title: l.status === "cancelado" ? "Cancelado (fora do total)" : null },
      h("td", { class: "n-pedido", text: "#" + l.numero }), h("td", { text: new Date(l.data).toLocaleDateString("pt-BR") }), h("td", { text: l.cliente }),
      h("td", { text: l.produto }), h("td", { text: l.cor || "—" }), h("td", { class: "num", text: l.qtd }), h("td", { class: "num", text: brl(l.unit) }), h("td", { class: "num forte", text: brl(l.valor) })))),
    h("tfoot", null, h("tr", null, h("td", { colspan: "5", text: "Total (sem cancelados)" }), h("td", { class: "num", text: fmtInt.format(totQtd) }), h("td", null), h("td", { class: "num", text: brl(totVal) })))));

  return h("div", { class: "cartao" }, cabeca, corpo);
}

function imprimirPlanilha() {
  const sec = document.querySelector('main>section[data-tela="planilha"]');
  sec.classList.add("imprimindo");
  window.print();
  setTimeout(() => sec.classList.remove("imprimindo"), 500);
}

function baixarPDF(linhas, totQtd, totVal) {
  if (!window.jspdf || !window.jspdf.jsPDF) { avisar("A biblioteca de PDF não carregou. Use Imprimir > Salvar como PDF.", "erro"); return; }
  if (!linhas.length) { avisar("Não há linhas para exportar.", "erro"); return; }
  const doc = new window.jspdf.jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const ROSA = [246, 221, 226], AMEIXA = [123, 46, 80], TINTA = [42, 31, 38], ROSA_50 = [253, 244, 246];
  doc.setFillColor(...ROSA); doc.rect(0, 0, 210, 30, "F");
  doc.setTextColor(...AMEIXA); doc.setFont("times", "bold"); doc.setFontSize(20);
  doc.text("Nuvella", 14, 14);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...TINTA);
  doc.text("Planilha de pedidos · " + rotuloMes(S.planilhaMes), 14, 22);
  doc.text("Gerado em " + new Date().toLocaleString("pt-BR"), 196, 22, { align: "right" });
  doc.autoTable({
    startY: 38,
    head: [["Nº", "Data", "Cliente", "Produto", "Cor", "Qtd", "Valor"]],
    body: linhas.map((l) => ["#" + l.numero, new Date(l.data).toLocaleDateString("pt-BR"), l.cliente, l.produto, l.cor || "—", String(l.qtd), brl(l.valor) + (l.status === "cancelado" ? " (canc.)" : "")]),
    foot: [["", "", "", "", "Total (sem cancelados)", fmtInt.format(totQtd), brl(totVal)]],
    theme: "grid",
    styles: { font: "helvetica", fontSize: 9, cellPadding: 2.4, lineColor: [239, 227, 231], lineWidth: 0.2, textColor: TINTA },
    headStyles: { fillColor: ROSA, textColor: AMEIXA, fontStyle: "bold" },
    footStyles: { fillColor: [255, 255, 255], textColor: TINTA, fontStyle: "bold" },
    alternateRowStyles: { fillColor: ROSA_50 },
    columnStyles: { 0: { fontStyle: "bold", textColor: AMEIXA }, 5: { halign: "right" }, 6: { halign: "right" } },
    didParseCell: (c) => { if (c.section !== "body" && c.column.index >= 5) c.cell.styles.halign = "right"; },
    didDrawPage: () => {
      doc.setFontSize(8); doc.setTextColor(110, 97, 105);
      doc.text("Página " + doc.internal.getNumberOfPages(), 196, 290, { align: "right" });
    }
  });
  doc.save("planilha-pedidos-" + S.planilhaMes + ".pdf");
}

// CSV para Excel brasileiro (; e BOM). Protege contra fórmulas injetadas.
function celulaCSV(v) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
function baixarCSV(nome, cab, linhas) {
  const txt = "﻿" + [cab, ...linhas].map((l) => l.map(celulaCSV).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
  const a = h("a", { href: url, download: nome }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const numBR = (v) => Number(v).toFixed(2).replace(".", ",");
function exportarCSVPlanilha(linhas) {
  baixarCSV("planilha-pedidos-" + S.planilhaMes + ".csv", ["Nº do pedido", "Data", "Cliente", "Produto", "Cor", "Quantidade", "Valor unitário", "Valor", "Status"],
    linhas.map((l) => [l.numero, new Date(l.data).toLocaleDateString("pt-BR"), l.cliente, l.produto, l.cor, l.qtd, numBR(l.unit), numBR(l.valor), STATUS[l.status].rot]));
}
function exportarCSVPedidos(lista) {
  baixarCSV("pedidos-toque-de-mae.csv", ["Nº", "Data", "Cliente", "WhatsApp", "Itens", "Total", "Prazo", "Status", "Origem", "Pagamento"],
    lista.map((p) => [p.numero, fmtDataHora(p.criado_em), p.clientes ? p.clientes.nome : "", p.clientes ? p.clientes.whatsapp : "", resumoItens(p), numBR(p.total), p.prazo_entrega ? fmtData(p.prazo_entrega) : "", STATUS[p.status].rot, p.origem, p.pagamento || ""]));
}

/* ---------------------------------------------------------
   TELA: Clientes
   --------------------------------------------------------- */
let buscaClientes = "";
function telaClientes() {
  const stats = new Map();
  S.pedidos.forEach((p) => {
    const s = stats.get(p.cliente_id) || { n: 0, total: 0, ultimo: null };
    if (p.status !== "cancelado") { s.n++; s.total += Number(p.total); }
    if (!s.ultimo || p.criado_em > s.ultimo) s.ultimo = p.criado_em;
    stats.set(p.cliente_id, s);
  });
  const termo = buscaClientes.trim().toLowerCase();
  const lista = S.clientes.filter((c) => !termo || (c.nome + " " + (c.whatsapp || "") + " " + (c.cidade || "")).toLowerCase().includes(termo))
    .sort((a, b) => ((stats.get(b.id) || {}).total || 0) - ((stats.get(a.id) || {}).total || 0));

  const busca = h("input", { type: "search", placeholder: "Buscar cliente", value: buscaClientes, "aria-label": "Buscar clientes" });
  busca.addEventListener("input", debounce(() => { buscaClientes = busca.value; render(); const b = $("main input[type=search]"); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 250));

  let corpo;
  if (S.carregando) corpo = esqueleto(8, 34);
  else if (!lista.length) corpo = vazio("clientes", termo ? "Ninguém encontrado" : "Nenhuma cliente ainda", termo ? "Tente outro nome ou número." : "Clientes entram aqui sozinhas quando pedem pelo site.");
  else corpo = h("div", { class: "tabela-wrap" }, h("table", null,
    h("thead", null, h("tr", null, h("th", { text: "Cliente" }), h("th", { text: "WhatsApp" }), h("th", { text: "Cidade" }), h("th", { class: "num", text: "Pedidos" }), h("th", { class: "num", text: "Total gasto" }), h("th", { text: "Último pedido" }))),
    h("tbody", null, lista.map((c) => {
      const s = stats.get(c.id) || { n: 0, total: 0, ultimo: null };
      const tr = h("tr", { class: "linha-click" },
        h("td", { class: "forte", text: c.nome }),
        h("td", null, c.whatsapp ? h("a", { href: linkZap(c.whatsapp, "Olá, " + c.nome + "! Aqui é da Nuvella."), target: "_blank", rel: "noopener noreferrer" }, fmtZap(c.whatsapp)) : "—"),
        h("td", { text: c.cidade || "—" }), h("td", { class: "num", text: s.n }), h("td", { class: "num forte", text: brl(s.total) }),
        h("td", { text: s.ultimo ? fmtData(s.ultimo) : "—" }));
      tr.addEventListener("click", (e) => { if (!e.target.closest("a")) abrirCliente(c.id); });
      return tr;
    }))));

  return h("div", { class: "cartao" },
    h("div", { class: "filtros", style: "margin-bottom:16px" }, h("div", { class: "busca" }, ic("busca"), busca),
      h("button", { class: "btn btn-sec btn-mini empurra", onclick: () => editarCliente(null) }, ic("mais"), "Nova cliente")),
    corpo);
}

function abrirCliente(id) {
  const c = S.clientes.find((x) => x.id === id); if (!c) return;
  const pedidos = S.pedidos.filter((p) => p.cliente_id === id);
  const g = $("#gavetaConteudo");
  g.replaceChildren(
    h("header", null, h("h2", { text: c.nome }), h("button", { class: "btn btn-fan", "aria-label": "Fechar", onclick: () => fechar("gaveta") }, ic("x"))),
    h("div", { class: "corpo" },
      h("dl", { class: "det" }, h("dt", { text: "WhatsApp" }), h("dd", { text: fmtZap(c.whatsapp) }),
        h("dt", { text: "E-mail" }), h("dd", { text: c.email || "—" }),
        h("dt", { text: "Endereço" }), h("dd", { text: enderecoCliente(c) || c.cidade || "—" }),
        h("dt", { text: "Observações" }), h("dd", { text: c.observacoes || "—" }),
        h("dt", { text: "Total gasto" }), h("dd", { class: "forte", text: brl(pedidos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.total), 0)) })),
      h("h3", { text: "Histórico de pedidos", style: "font-size:1.05rem" }),
      pedidos.length ? tabelaPedidos(pedidos, true) : h("p", { class: "ajuda", text: "Nenhum pedido ainda." })),
    h("footer", null,
      c.whatsapp ? h("a", { class: "btn btn-sec", href: linkZap(c.whatsapp, "Olá, " + c.nome + "! Aqui é da Nuvella."), target: "_blank", rel: "noopener noreferrer" }, ic("conversa"), "WhatsApp") : null,
      h("button", { class: "btn btn-pri", onclick: () => { fechar("gaveta"); editarCliente(c); } }, ic("lapis"), "Editar")));
  abrir("gaveta");
}

function enderecoCliente(c) {
  if (!c || !c.logradouro) return "";
  return [c.logradouro + (c.numero ? ", " + c.numero : ""), c.complemento, c.bairro, [c.cidade, c.uf].filter(Boolean).join(" - "), c.cep ? "CEP " + c.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2") : ""].filter(Boolean).join(", ");
}
function editarCliente(c) {
  const nome = h("input", { type: "text", maxlength: "80", value: c ? c.nome : "", required: true });
  const zap = h("input", { type: "tel", value: c && c.whatsapp ? fmtZap(c.whatsapp) : "", placeholder: "(85) 99999-9999" });
  const cidade = h("input", { type: "text", maxlength: "80", value: c ? c.cidade || "" : "" });
  const obs = h("textarea", { rows: "3", maxlength: "500", value: c ? c.observacoes || "" : "" });
  const email = h("input", { type: "email", maxlength: "120", value: c ? c.email || "" : "" });
  const cep = h("input", { type: "text", inputmode: "numeric", maxlength: "9", value: c && c.cep ? c.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2") : "", placeholder: "00000-000" });
  const rua = h("input", { type: "text", maxlength: "120", value: c ? c.logradouro || "" : "" });
  const num = h("input", { type: "text", maxlength: "20", value: c ? c.numero || "" : "" });
  const compl = h("input", { type: "text", maxlength: "80", value: c ? c.complemento || "" : "" });
  const bairro = h("input", { type: "text", maxlength: "80", value: c ? c.bairro || "" : "" });
  const uf = h("input", { type: "text", maxlength: "2", value: c ? c.uf || "" : "", style: "text-transform:uppercase" });
  const erroEl = h("div", { class: "erro-bloco oculto", role: "alert" });
  const btn = h("button", { class: "btn btn-pri", type: "submit" }, ic("check"), "Salvar");
  const form = h("form", { novalidate: true },
    h("header", null, h("h2", { text: c ? "Editar cliente" : "Nova cliente" }), h("button", { class: "btn btn-fan", type: "button", "aria-label": "Fechar", onclick: () => fechar("dlg") }, ic("x"))),
    h("div", { class: "corpo" }, h("label", { class: "campo" }, "Nome", nome), h("div", { class: "grade-2" }, h("label", { class: "campo" }, "WhatsApp", zap), h("label", { class: "campo" }, "E-mail", email)),
      h("div", { class: "grade-3" }, h("label", { class: "campo" }, "CEP", cep), h("label", { class: "campo" }, "Rua", rua), h("label", { class: "campo" }, "Número", num)),
      h("div", { class: "grade-3" }, h("label", { class: "campo" }, "Complemento", compl), h("label", { class: "campo" }, "Bairro", bairro), h("label", { class: "campo" }, "Cidade", cidade)),
      h("div", { class: "grade-3" }, h("label", { class: "campo" }, "UF", uf)),
      h("label", { class: "campo" }, "Observações", obs), erroEl),
    h("footer", null, h("button", { class: "btn btn-sec", type: "button", onclick: () => fechar("dlg") }, "Cancelar"), btn));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const falha = (t) => { erroEl.textContent = t; erroEl.classList.remove("oculto"); };
    const z = zap.value.trim() ? normalizaZap(zap.value) : null;
    if (nome.value.trim().length < 2) return falha("Escreva o nome.");
    if (zap.value.trim() && !z) return falha("WhatsApp inválido. Use DDD + número.");
    const em = email.value.trim().toLowerCase(), cp = soDigitos(cep.value), u = uf.value.trim().toUpperCase();
    if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return falha("E-mail inválido.");
    if (cp && cp.length !== 8) return falha("CEP com 8 números.");
    if (u && !/^[A-Z]{2}$/.test(u)) return falha("UF com 2 letras, ex: CE.");
    btn.disabled = true;
    try {
      await API.salvarCliente({ id: c ? c.id : null, nome: nome.value.trim(), whatsapp: z, cidade: cidade.value.trim(), observacoes: obs.value.trim(),
        email: em, cep: cp, logradouro: rua.value.trim(), numero: num.value.trim(), complemento: compl.value.trim(), bairro: bairro.value.trim(), uf: u });
      S.clientes = await API.clientes();
      fechar("dlg"); avisar("Cliente salva."); render();
    } catch (err) { falha(/duplicate|unique/i.test(err.message) ? "Já existe cliente com esse WhatsApp." : mensagemErro(err)); }
    finally { btn.disabled = false; }
  });
  $("#dlgConteudo").replaceChildren(form);
  abrir("dlg");
}

/* ---------------------------------------------------------
   TELA: Produtos (controle de valores)
   --------------------------------------------------------- */
const CATEGORIAS = {
  simples: "Toucas de cetim simples", premium: "Toucas premium", faixa: "Toucas com faixa",
  duplas: "Toucas duplas", acessorios: "Acessórios", kits: "Kits e combos"
};
// fotos "img/..." ficam na pasta da loja, um nível acima do painel
const fotoSrc = (url) => !url ? "" : /^img\//.test(url) ? "../" + url : url;
let filtroProdutos = { cat: "todos", busca: "" };

function telaProdutos() {
  const vendidos = new Map();
  S.pedidos.filter((p) => p.status !== "cancelado").forEach((p) => (p.itens_pedido || []).forEach((i) => {
    const v = vendidos.get(i.produto_id) || { qtd: 0, valor: 0 };
    v.qtd += i.qtd; v.valor += Number(i.subtotal); vendidos.set(i.produto_id, v);
  }));
  const termo = filtroProdutos.busca.trim().toLowerCase();
  const lista = S.produtos.filter((p) => (filtroProdutos.cat === "todos" || p.categoria === filtroProdutos.cat) &&
    (!termo || (p.nome + " " + p.codigo).toLowerCase().includes(termo)));
  const semEstoque = S.produtos.filter((p) => p.ativo && (p.estoque || 0) <= 0).length;
  const pouco = S.produtos.filter((p) => p.ativo && p.estoque > 0 && p.estoque <= 3).length;

  const chips = h("div", { class: "filtros", role: "group", "aria-label": "Filtrar por categoria" },
    [["todos", "Todos"], ...Object.entries(CATEGORIAS)].map(([k, rot]) =>
      h("button", { class: "chip", "aria-pressed": String(filtroProdutos.cat === k), onclick: () => { filtroProdutos.cat = k; render(); } },
        rot, h("span", { class: "n", text: "(" + (k === "todos" ? S.produtos.length : S.produtos.filter((p) => p.categoria === k).length) + ")" }))));
  const busca = h("input", { type: "search", placeholder: "Buscar produto", value: filtroProdutos.busca, "aria-label": "Buscar produtos" });
  busca.addEventListener("input", debounce(() => { filtroProdutos.busca = busca.value; render(); const b = $("main input[type=search]"); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 250));

  let corpo;
  if (S.carregando) corpo = esqueleto(6, 48);
  else if (!S.produtos.length) corpo = vazio("produtos", "Nenhum produto", "Cadastre as toucas, preços, fotos e estoque.", ehAdmin() ? h("button", { class: "btn btn-pri", onclick: () => editarProduto(null) }, ic("mais"), "Novo produto") : null);
  else if (!lista.length) corpo = vazio("busca", "Nada encontrado", "Tente outra categoria ou busca.");
  else corpo = h("div", { class: "tabela-wrap" }, h("table", null,
    h("thead", null, h("tr", null, h("th", { text: "Produto" }), h("th", { class: "num", text: "Preço" }), h("th", { class: "num", text: "Estoque" }),
      h("th", { class: "num", text: "Vendidos" }), h("th", { class: "num", text: "Faturado" }), h("th", { text: "Situação" }), ehAdmin() ? h("th", null) : null)),
    h("tbody", null, lista.map((p) => {
      const v = vendidos.get(p.id) || { qtd: 0, valor: 0 };
      const est = Number(p.estoque) || 0;
      // ajuste rápido de estoque (+1 / -1) sem abrir o formulário
      const ajustar = async (d) => {
        if (est + d < 0) return;
        try { await API.salvarProduto(Object.assign({}, p, { estoque: est + d })); S.produtos = await API.produtos(); render(); }
        catch (e) { avisar(mensagemErro(e), "erro"); }
      };
      return h("tr", null,
        h("td", null, h("div", { class: "prod-cel" },
          p.foto_url ? h("img", { src: fotoSrc(p.foto_url), alt: "", loading: "lazy", class: "miniatura" }) : h("span", { class: "miniatura vazia" }, ic("foto")),
          h("div", null, h("div", { class: "forte", text: p.nome }),
            h("div", { class: "fraco", text: (CATEGORIAS[p.categoria] || "Sem categoria") + " · " + p.codigo + (p.destaque ? " · destaque" : "") })))),
        h("td", { class: "num" }, h("div", { class: "forte", text: brl(p.preco) }),
          p.preco_atacado !== null && p.preco_atacado !== undefined && Number(p.preco_atacado) < Number(p.preco) ? h("div", { class: "fraco", text: "atacado " + brl(p.preco_atacado) + " (" + p.atacado_min + "+)" }) : null),
        h("td", { class: "num" }, ehAdmin()
          ? h("div", { class: "estoque-ctl" },
              h("button", { class: "btn btn-fan btn-mini", "aria-label": "Tirar 1 do estoque de " + p.nome, onclick: () => ajustar(-1) }, "−"),
              h("b", { class: est <= 0 ? "alerta-txt" : est <= 3 ? "aviso-txt" : "", text: est }),
              h("button", { class: "btn btn-fan btn-mini", "aria-label": "Somar 1 ao estoque de " + p.nome, onclick: () => ajustar(1) }, "+"))
          : h("b", { text: est })),
        h("td", { class: "num", text: fmtInt.format(v.qtd) }), h("td", { class: "num", text: brl(v.valor) }),
        h("td", null, h("span", { class: "etq " + (!p.ativo ? "cancelado" : est <= 0 ? "atrasado" : "concluido"), text: !p.ativo ? "Pausado" : est <= 0 ? "Esgotado" : "No site" })),
        ehAdmin() ? h("td", null, h("button", { class: "btn btn-fan btn-mini", onclick: () => editarProduto(p) }, ic("lapis"), "Editar")) : null);
    }))));
  return h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Produtos, preços e estoque" }),
      ehAdmin() ? h("button", { class: "btn btn-sec btn-mini", onclick: () => editarProduto(null) }, ic("mais"), "Novo produto") : null,
      h("p", { class: "sub", text: "A loja mostra exatamente o que está aqui. O estoque baixa sozinho a cada pedido e volta se o pedido for cancelado." +
        (semEstoque ? " " + semEstoque + " esgotado(s)." : "") + (pouco ? " " + pouco + " com 3 ou menos." : "") })),
    h("div", { style: "display:flex;flex-direction:column;gap:12px;margin-bottom:16px" }, chips, h("div", { class: "filtros" }, h("div", { class: "busca" }, ic("busca"), busca))),
    corpo);
}

/* lista separada por vírgula -> array limpo e sem repetição */
const listaDeTexto = (t) => [...new Set(String(t || "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 40);

function editarProduto(p) {
  const nome = h("input", { type: "text", maxlength: "80", value: p ? p.nome : "" });
  const codigo = h("input", { type: "text", maxlength: "40", value: p ? p.codigo : "", placeholder: "ex: touca-floral", disabled: !!p });
  const categoria = h("select", null, Object.entries(CATEGORIAS).map(([k, t]) => h("option", { value: k, text: t, selected: p ? p.categoria === k : k === "simples" })));
  const descricao = h("textarea", { rows: "4", maxlength: "1500", value: p ? p.descricao || "" : "" });
  const preco = h("input", { type: "number", min: "0", step: "0.01", value: p ? p.preco : "" });
  const atac = h("input", { type: "number", min: "0", step: "0.01", value: p && p.preco_atacado !== null && p.preco_atacado !== undefined ? p.preco_atacado : "" });
  const min = h("input", { type: "number", min: "1", step: "1", value: p ? p.atacado_min : 10 });
  const estoque = h("input", { type: "number", min: "0", step: "1", value: p ? p.estoque || 0 : 0 });
  const ordem = h("input", { type: "number", min: "0", step: "1", value: p ? p.ordem ?? 100 : 100 });
  const cores = h("textarea", { rows: "2", maxlength: "1200", value: p && p.cores ? p.cores.join(", ") : "", placeholder: "Rosa bebê, Lilás, Vinho" });
  const modelos = h("input", { type: "text", maxlength: "300", value: p && p.modelos ? p.modelos.join(", ") : "", placeholder: "Padrão, G (cabelo volumoso)" });
  const duas = h("input", { type: "checkbox", checked: p ? !!p.duas_cores : false });
  const destaque = h("input", { type: "checkbox", checked: p ? !!p.destaque : false });
  const ativo = h("input", { type: "checkbox", checked: p ? p.ativo : true });
  let fotoUrl = p ? p.foto_url || "" : "";
  const previa = h("img", { class: "foto-previa", alt: "Foto do produto", src: fotoSrc(fotoUrl) || null });
  if (!fotoUrl) previa.classList.add("oculto");
  const arquivo = h("input", { type: "file", accept: "image/webp,image/jpeg,image/png", class: "oculto" });
  const statusFoto = h("span", { class: "fraco", text: fotoUrl ? "" : "Sem foto" });
  arquivo.addEventListener("change", async () => {
    const f = arquivo.files[0]; if (!f) return;
    statusFoto.textContent = "Enviando foto…";
    try {
      fotoUrl = await API.enviarFoto(f, (p ? p.codigo : codigo.value) || "produto");
      previa.src = fotoSrc(fotoUrl); previa.classList.remove("oculto"); statusFoto.textContent = "Foto enviada. Clique em Salvar.";
    } catch (e) { statusFoto.textContent = ""; avisar(mensagemErro(e), "erro"); }
    arquivo.value = "";
  });
  const erroEl = h("div", { class: "erro-bloco oculto", role: "alert" });
  const btn = h("button", { class: "btn btn-pri", type: "submit" }, ic("check"), "Salvar");
  const excluir = p ? h("button", { class: "btn btn-sec perigo", type: "button", onclick: async () => {
    if (!confirm("Excluir \"" + p.nome + "\" de vez? Os pedidos antigos continuam com o nome do produto. Se quiser só tirar da loja, desmarque \"Disponível na loja\".")) return;
    excluir.disabled = true;
    try { await API.excluirProduto(p.id); S.produtos = await API.produtos(); fechar("dlg"); avisar("Produto excluído."); render(); }
    catch (e) { avisar(mensagemErro(e), "erro"); excluir.disabled = false; }
  } }, ic("lixo"), "Excluir") : null;

  const form = h("form", { novalidate: true },
    h("header", null, h("h2", { text: p ? "Editar produto" : "Novo produto" }), h("button", { class: "btn btn-fan", type: "button", "aria-label": "Fechar", onclick: () => fechar("dlg") }, ic("x"))),
    h("div", { class: "corpo" },
      h("div", { class: "foto-campo" }, previa,
        h("div", null, h("button", { class: "btn btn-sec btn-mini", type: "button", onclick: () => arquivo.click() }, ic("upload"), fotoUrl ? "Trocar foto" : "Enviar foto"),
          arquivo, h("div", null, statusFoto), h("p", { class: "ajuda", text: "WebP, JPG ou PNG até 2 MB. Foto quadrada ou em pé fica melhor." }))),
      h("div", { class: "grade-2" }, h("label", { class: "campo" }, "Nome", nome), h("label", { class: "campo" }, "Código", codigo)),
      p ? null : h("p", { class: "ajuda", text: "O código identifica o produto nos pedidos: letras minúsculas, números e hífen. Não muda depois." }),
      h("label", { class: "campo" }, "Categoria", categoria),
      h("label", { class: "campo" }, "Descrição completa", descricao),
      h("div", { class: "grade-3" }, h("label", { class: "campo" }, "Preço (R$)", preco), h("label", { class: "campo" }, "Preço atacado (R$)", atac), h("label", { class: "campo" }, "Atacado a partir de", min)),
      h("div", { class: "grade-2" }, h("label", { class: "campo" }, "Estoque (peças)", estoque), h("label", { class: "campo" }, "Ordem na loja", ordem)),
      h("label", { class: "campo" }, "Cores (separe por vírgula)", cores),
      h("label", { class: "check" }, duas, "A cliente escolhe também a cor da faixa"),
      h("label", { class: "campo" }, "Modelos (separe por vírgula)", modelos),
      h("label", { class: "check" }, destaque, "Destaque (aparece em Mais vendidos)"),
      h("label", { class: "check" }, ativo, "Disponível na loja"), erroEl),
    h("footer", null, excluir, h("button", { class: "btn btn-sec", type: "button", onclick: () => fechar("dlg") }, "Cancelar"), btn));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const falha = (t) => { erroEl.textContent = t; erroEl.classList.remove("oculto"); };
    const dados = { id: p ? p.id : null, codigo: p ? p.codigo : codigo.value.trim().toLowerCase(), nome: nome.value.trim(),
      categoria: categoria.value, descricao: descricao.value.trim(), foto_url: fotoUrl || null,
      preco: Number(preco.value), preco_atacado: atac.value === "" ? null : Number(atac.value), atacado_min: parseInt(min.value, 10) || 10,
      estoque: parseInt(estoque.value, 10), ordem: parseInt(ordem.value, 10) || 100,
      cores: listaDeTexto(cores.value), modelos: listaDeTexto(modelos.value),
      duas_cores: duas.checked, destaque: destaque.checked, ativo: ativo.checked };
    if (dados.nome.length < 2) return falha("Escreva o nome do produto.");
    if (!/^[a-z0-9_-]{2,40}$/.test(dados.codigo)) return falha("Código inválido: use letras minúsculas, números e hífen.");
    if (!(dados.preco >= 0) || preco.value === "") return falha("Preço inválido.");
    if (!(dados.estoque >= 0)) return falha("Estoque inválido.");
    if (dados.duas_cores && dados.cores.length < 2) return falha("Para escolher a cor da faixa, cadastre pelo menos 2 cores.");
    btn.disabled = true;
    try { await API.salvarProduto(dados); S.produtos = await API.produtos(); fechar("dlg"); avisar("Produto salvo. A loja já mostra a mudança."); render(); }
    catch (err) { falha(/duplicate|unique/i.test(err.message || "") ? "Já existe produto com esse código." : mensagemErro(err)); }
    finally { btn.disabled = false; }
  });
  $("#dlgConteudo").replaceChildren(form);
  abrir("dlg");
}

/* ---------------------------------------------------------
   TELA: Opiniões das clientes (enviadas pelo site)
   --------------------------------------------------------- */
function telaOpinioes() {
  const lista = S.opinioes;
  let corpo;
  if (lista === null) corpo = esqueleto(4, 60);
  else if (!lista.length) corpo = vazio("estrela", "Nenhuma opinião ainda", "Quando uma cliente deixar a opinião no site, ela aparece aqui.");
  else corpo = h("div", { class: "lista-opinioes" }, lista.map((o) => {
    const alternar = async () => {
      try { const n = await API.mudarOpiniao(o.id, { publicado: !o.publicado }); Object.assign(o, n); avisar(o.publicado ? "Opinião aparecendo no site." : "Opinião escondida do site."); render(); }
      catch (e) { avisar(mensagemErro(e), "erro"); }
    };
    const apagar = async () => {
      if (!confirm("Apagar esta opinião de vez?")) return;
      try { await API.excluirOpiniao(o.id); S.opinioes = S.opinioes.filter((x) => x.id !== o.id); avisar("Opinião apagada."); render(); }
      catch (e) { avisar(mensagemErro(e), "erro"); }
    };
    return h("div", { class: "opiniao" + (o.publicado ? "" : " escondida") },
      h("div", { class: "topo-op" },
        h("b", { text: o.nome }), h("span", { class: "fraco", text: [o.cidade, o.produto, fmtData(o.criado_em)].filter(Boolean).join(" · ") }),
        h("span", { class: "estrelas-op", "aria-label": o.nota + " de 5", text: "★".repeat(o.nota) + "☆".repeat(5 - o.nota) })),
      h("p", { text: o.comentario }),
      ehAdmin() ? h("div", { class: "acoes-op" },
        h("span", { class: "etq " + (o.publicado ? "concluido" : "cancelado"), text: o.publicado ? "No site" : "Escondida" }),
        h("button", { class: "btn btn-fan btn-mini", onclick: alternar }, o.publicado ? "Esconder do site" : "Mostrar no site"),
        h("button", { class: "btn btn-fan btn-mini perigo", onclick: apagar }, ic("lixo"), "Apagar")) : null);
  }));
  const media = lista && lista.length ? (lista.reduce((s, o) => s + o.nota, 0) / lista.length).toFixed(1).replace(".", ",") : null;
  return h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Opiniões das clientes" }),
      h("p", { class: "sub", text: "Aparecem no site assim que a cliente envia. Esconda as que não quiser mostrar." + (media ? " Nota média: " + media + " de 5." : "") })),
    corpo);
}

/* ---------------------------------------------------------
   TELA: Agenda (Google Agenda via Edge Function)
   --------------------------------------------------------- */
let cacheEventos = { carregado: false, lista: [], erro: null, carregando: false };
async function carregarEventos() {
  cacheEventos.carregando = true; if (S.tela === "agenda") render();
  try {
    const r = await API.google("listar_eventos", { de: new Date().toISOString(), ate: new Date(Date.now() + 45 * 864e5).toISOString() });
    cacheEventos = { carregado: true, lista: r.eventos || [], erro: null, carregando: false };
  } catch (e) { cacheEventos = { carregado: true, lista: [], erro: mensagemErro(e), carregando: false }; }
  if (S.tela === "agenda") render();
}

function telaAgenda() {
  const g = S.google;
  const conexao = h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Google Agenda e Drive" })),
    !g.verificado ? esqueleto(1, 40) :
    h("div", { class: "conexao" },
      h("span", { class: "ponto" + (g.conectado ? " on" : "") }),
      h("div", { class: "txt" },
        h("b", { text: g.conectado ? "Conectado" + (g.email ? " a " + g.email : "") : "Não conectado" }),
        h("div", { class: "ajuda", text: g.conectado
          ? "Pedidos com prazo entram na agenda sozinhos. Boletos vão para a pasta “Toque de Mãe — Boletos” no Drive."
          : g.erro && !/Conecte/.test(g.erro) ? "A integração ainda não está publicada no Supabase (" + g.erro + "). Veja o LEIA-ME." : "Conecte a conta Google da loja para agendar entregas e guardar boletos." })),
      g.conectado
        ? [h("button", { class: "btn btn-sec btn-mini", onclick: async (e) => {
              e.currentTarget.disabled = true;
              try { const r = await API.google("sincronizar"); avisar(r.agendados ? r.agendados + " entrega(s) agendada(s)." : "Tudo já está na agenda."); recarregarPedidos(); carregarEventos(); }
              catch (err) { avisar(mensagemErro(err), "erro"); }
            } }, ic("sync"), "Sincronizar pedidos"),
           ehAdmin() ? h("button", { class: "btn btn-fan btn-mini", onclick: async () => {
              if (!confirm("Desconectar a conta Google do painel?")) return;
              try { await API.google("desconectar"); S.google = { conectado: false, verificado: true }; render(); } catch (err) { avisar(mensagemErro(err), "erro"); }
            } }, "Desconectar") : null]
        : ehAdmin() ? h("button", { class: "btn btn-pri", onclick: async (e) => {
              e.currentTarget.disabled = true;
              try { location.href = await API.googleConectar(); } catch (err) { avisar(mensagemErro(err), "erro"); e.currentTarget.disabled = false; }
            } }, ic("agenda"), "Conectar Google") : h("span", { class: "ajuda", text: "Peça para a administradora conectar." })));

  if (g.conectado && !cacheEventos.carregado && !cacheEventos.carregando) setTimeout(carregarEventos, 0);

  // Lista de eventos agrupada por dia
  let lista;
  if (!g.conectado) lista = vazio("agenda", "Agenda desconectada", "Depois de conectar, as entregas e compromissos aparecem aqui.");
  else if (cacheEventos.carregando || !cacheEventos.carregado) lista = esqueleto(5, 40);
  else if (cacheEventos.erro) lista = h("div", { class: "erro-bloco" }, ic("alerta"), cacheEventos.erro);
  else if (!cacheEventos.lista.length) lista = vazio("agenda", "Nada nos próximos 45 dias", "Crie um compromisso ou defina prazos nos pedidos.");
  else {
    const grupos = new Map();
    cacheEventos.lista.forEach((e) => {
      const dia = String(e.inicio).slice(0, 10);
      if (!grupos.has(dia)) grupos.set(dia, []);
      grupos.get(dia).push(e);
    });
    lista = h("div", null, [...grupos.entries()].map(([dia, evs]) => {
      const d = dataLocal(dia);
      return [h("div", { class: "dia-agenda", text: d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }) }),
        h("div", { class: "lista" }, evs.map((e) => h("div", { class: "item" },
          h("div", { class: "data" }, h("b", { text: d.getDate() }), h("small", { text: MESES[d.getMonth()] })),
          h("div", { class: "meio" }, h("b", { text: e.titulo }), h("span", { text: e.dia_inteiro ? "Dia inteiro" : new Date(e.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + (e.fim ? " – " + new Date(e.fim).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "") })),
          e.pedido_id && S.pedidos.some((p) => p.id === e.pedido_id) ? h("button", { class: "btn btn-fan btn-mini", onclick: () => abrirPedido(e.pedido_id) }, "Ver pedido") : null,
          e.link && /^https:\/\/(www\.)?google\.com\//.test(e.link) ? h("a", { class: "btn btn-fan btn-mini", href: e.link, target: "_blank", rel: "noopener noreferrer", "aria-label": "Abrir no Google Agenda" }, ic("link")) : null)))];
    }));
  }

  // Novo compromisso
  const titulo = h("input", { type: "text", maxlength: "120", placeholder: "Ex: Comprar cetim no centro" });
  const ini = h("input", { type: "datetime-local" });
  const fim = h("input", { type: "datetime-local" });
  const desc = h("textarea", { rows: "2", maxlength: "1000" });
  const btn = h("button", { class: "btn btn-pri", type: "submit", disabled: !g.conectado }, ic("mais"), "Criar na agenda");
  const form = h("form", { novalidate: true, style: "display:flex;flex-direction:column;gap:12px" },
    h("label", { class: "campo" }, "Título", titulo), h("div", { class: "grade-2" }, h("label", { class: "campo" }, "Início", ini), h("label", { class: "campo" }, "Fim", fim)),
    h("label", { class: "campo" }, "Detalhes", desc), btn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!titulo.value.trim() || !ini.value) { avisar("Preencha o título e o início.", "erro"); return; }
    const i = new Date(ini.value), f = fim.value ? new Date(fim.value) : new Date(i.getTime() + 3600e3);
    if (f <= i) { avisar("O fim precisa ser depois do início.", "erro"); return; }
    btn.disabled = true;
    try {
      await API.google("criar_compromisso", { titulo: titulo.value.trim(), inicio: i.toISOString(), fim: f.toISOString(), descricao: desc.value.trim() });
      avisar("Compromisso criado na Google Agenda."); form.reset(); carregarEventos();
    } catch (err) { avisar(mensagemErro(err), "erro"); }
    finally { btn.disabled = false; }
  });

  return [conexao, h("div", { class: "duas" },
    h("div", { class: "cartao" }, h("header", null, h("h2", { text: "Próximos 45 dias" }), g.conectado ? h("button", { class: "btn btn-fan btn-mini", onclick: carregarEventos }, ic("sync"), "Atualizar") : null), lista),
    h("div", { class: "cartao" }, h("header", null, h("h2", { text: "Novo compromisso" })), form))];
}

/* ---------------------------------------------------------
   TELA: Boletos (arquivo no Google Drive)
   --------------------------------------------------------- */
function telaBoletos() {
  const lista = S.boletos || [];
  let corpo;
  if (S.carregando) corpo = esqueleto(5, 34);
  else if (!lista.length) corpo = vazio("boletos", "Nenhum boleto", "Envie o PDF do boleto de uma cliente e ele fica guardado no Google Drive.", ehAdmin() ? h("button", { class: "btn btn-pri", onclick: () => abrirBoleto(null) }, ic("upload"), "Enviar boleto") : null);
  else corpo = h("div", { class: "tabela-wrap" }, h("table", null,
    h("thead", null, h("tr", null, h("th", { text: "Pedido" }), h("th", { text: "Cliente" }), h("th", { class: "num", text: "Valor" }), h("th", { text: "Vencimento" }), h("th", { text: "Situação" }), h("th", { text: "Arquivo" }))),
    h("tbody", null, lista.map((b) => {
      const vencido = b.status === "pendente" && diasAte(b.vencimento) < 0;
      const sel = h("select", { class: "status-sel " + (b.status === "pago" ? "concluido" : b.status === "cancelado" ? "cancelado" : vencido || b.status === "vencido" ? "atrasado" : "em_andamento"), disabled: !ehAdmin(), "aria-label": "Situação do boleto" },
        [["pendente", "Pendente"], ["pago", "Pago"], ["vencido", "Vencido"], ["cancelado", "Cancelado"]].map(([v, t]) => h("option", { value: v, selected: b.status === v, text: t })));
      sel.addEventListener("change", async () => {
        try { const n = await API.atualizarBoleto(b.id, { status: sel.value }); Object.assign(b, n); render(); avisar("Boleto atualizado."); }
        catch (e) { avisar(mensagemErro(e), "erro"); sel.value = b.status; }
      });
      return h("tr", null,
        h("td", { class: "forte", text: b.pedidos ? "#" + b.pedidos.numero : "—" }), h("td", { text: b.clientes ? b.clientes.nome : "—" }),
        h("td", { class: "num forte", text: brl(b.valor) }),
        h("td", null, h("div", { text: fmtData(b.vencimento) }), vencido ? h("div", { class: "fraco", style: "color:var(--atraso)", text: "vencido" }) : null),
        h("td", null, sel),
        h("td", null, b.drive_link && /^https:\/\/drive\.google\.com\//.test(b.drive_link)
          ? h("a", { href: b.drive_link, target: "_blank", rel: "noopener noreferrer", class: "btn btn-fan btn-mini" }, ic("link"), "Abrir no Drive")
          : h("span", { class: "fraco", text: b.nome_arquivo || "—" })));
    }))));
  return h("div", { class: "cartao" },
    h("header", null, h("h2", { text: "Boletos" }), ehAdmin() ? h("button", { class: "btn btn-pri btn-mini", onclick: () => abrirBoleto(null) }, ic("upload"), "Enviar boleto") : null,
      h("p", { class: "sub", text: "O PDF vai para o Google Drive da loja e o vencimento entra na agenda como lembrete." })),
    corpo);
}

function abrirBoleto(pedidoId) {
  if (!S.google.conectado) { avisar("Conecte a conta Google na aba Agenda para guardar boletos no Drive.", "erro"); location.hash = "#agenda"; return; }
  const abertos = S.pedidos.filter((p) => p.status !== "cancelado").slice(0, 300);
  const sel = h("select", null, h("option", { value: "", text: "Sem pedido" }), abertos.map((p) => h("option", { value: p.id, selected: p.id === pedidoId, text: "#" + p.numero + " · " + (p.clientes ? p.clientes.nome : "") + " · " + brl(p.total) })));
  const valor = h("input", { type: "number", min: "0", step: "0.01" });
  const venc = h("input", { type: "date", min: hojeISO() });
  const arq = h("input", { type: "file", accept: "application/pdf" });
  const lembrete = h("input", { type: "checkbox", checked: true });
  const erroEl = h("div", { class: "erro-bloco oculto", role: "alert" });
  const preencheValor = () => { const p = S.pedidos.find((x) => x.id === sel.value); if (p && !valor.value) valor.value = Number(p.total).toFixed(2); };
  sel.addEventListener("change", () => { valor.value = ""; preencheValor(); });
  preencheValor();
  const btn = h("button", { class: "btn btn-pri", type: "submit" }, ic("upload"), "Enviar para o Drive");
  const form = h("form", { novalidate: true },
    h("header", null, h("h2", { text: "Enviar boleto" }), h("button", { class: "btn btn-fan", type: "button", "aria-label": "Fechar", onclick: () => fechar("dlg") }, ic("x"))),
    h("div", { class: "corpo" }, h("label", { class: "campo" }, "Pedido", sel),
      h("div", { class: "grade-2" }, h("label", { class: "campo" }, "Valor (R$)", valor), h("label", { class: "campo" }, "Vencimento", venc)),
      h("label", { class: "campo" }, "Arquivo PDF (até 5 MB)", arq),
      h("label", { class: "check" }, lembrete, "Lembrete do vencimento na Google Agenda"), erroEl),
    h("footer", null, h("button", { class: "btn btn-sec", type: "button", onclick: () => fechar("dlg") }, "Cancelar"), btn));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const falha = (t) => { erroEl.textContent = t; erroEl.classList.remove("oculto"); };
    const f = arq.files[0];
    if (!(Number(valor.value) >= 0) || valor.value === "") return falha("Informe o valor.");
    if (!venc.value) return falha("Informe o vencimento.");
    if (!f) return falha("Escolha o PDF do boleto.");
    if (f.type !== "application/pdf" || f.size > 5 * 1024 * 1024) return falha("O arquivo precisa ser PDF de até 5 MB.");
    btn.disabled = true; btn.lastChild.textContent = "Enviando…";
    try {
      const base64 = await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = erro; r.readAsDataURL(f); });
      await API.google("enviar_boleto", { pedido_id: sel.value || null, valor: Number(valor.value), vencimento: venc.value, nome_arquivo: f.name, arquivo_base64: base64, lembrete: lembrete.checked });
      S.boletos = await API.boletos();
      fechar("dlg"); avisar("Boleto guardado no Drive."); if (S.tela === "boletos") render(); else location.hash = "#boletos";
    } catch (err) { falha(mensagemErro(err)); }
    finally { btn.disabled = false; btn.lastChild.textContent = "Enviar para o Drive"; }
  });
  $("#dlgConteudo").replaceChildren(form);
  abrir("dlg");
}

/* ---------------------------------------------------------
   Modais
   --------------------------------------------------------- */
function abrir(id) { const d = document.getElementById(id); if (!d.open) d.showModal(); }
function fechar(id) { const d = document.getElementById(id); if (d.open) d.close(); }
["dlg", "gaveta"].forEach((id) => {
  const d = document.getElementById(id);
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // clique fora fecha
});

iniciar();
})();
