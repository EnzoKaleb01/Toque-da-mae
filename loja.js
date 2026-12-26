/* =========================================================
   NUVELLA — loja (catálogo, carrinho, pedido)
   - Produtos, estoque e preços vêm da tabela produtos do Supabase
     (gerenciada no painel). Sem banco, usa catalogo-base.js.
   - O pedido é gravado pela função criar_pedido_site, que confere
     preço, cor, modelo e estoque no banco. O total mostrado à cliente
     depois de finalizar é o que o banco calculou.
   - Nada de innerHTML com dados: tudo passa por textContent.
   ========================================================= */
(function () {
  "use strict";

  const CFG = window.CONFIG_LOJA || {};
  const params = new URLSearchParams(location.search);
  const configurado = CFG.SUPABASE_URL && CFG.SUPABASE_KEY && !/TROCAR/.test(CFG.SUPABASE_URL + CFG.SUPABASE_KEY);
  const DEMO = !!CFG.DEMO || params.has("demo") || !configurado || !window.supabase;
  const sb = DEMO ? null : window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const ZAP = String(CFG.WHATSAPP || "558596822257").replace(/\D/g, "");
  const CHAVE_CARRINHO = "tdm-carrinho-v2";
  const CHAVE_CLIENTE = "tdm-cliente-v1";

  /* ---------- utilidades ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const SVG = "http://www.w3.org/2000/svg";

  /* h("div", {class:"x", onclick:fn}, "texto", outroNo) — cria nós sem innerHTML */
  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    for (const f of filhos.flat(Infinity)) {
      if (f === null || f === undefined || f === false) continue;
      el.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return el;
  }

  /* ícones SVG (traço estilo Lucide) */
  const ICONES = {
    x: ["M18 6 6 18", "m6 6 12 12"],
    seta: ["M5 12h14", "m12 5 7 7-7 7"],
    zap: ["M7.9 20A9 9 0 1 0 4 16.1L2 22z"],
    sacola: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18", "M16 10a4 4 0 0 1-8 0"],
    check: ["M20 6 9 17l-5-5"],
    voltar: ["m15 18-6-6 6-6"],
    mais: ["M12 5v14", "M5 12h14"],
    agulha: ["M14 3l7 7", "M3 21l11-11", "M17 6l1 1"],
    presente: ["M20 12v10H4V12", "M2 7h20v5H2z", "M12 22V7", "M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z", "M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"],
    caminhao: ["M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2", "M15 18H9", "M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14", "M19 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0", "M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0"],
    coracao: ["M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"]
  };
  function icone(nome, cls = "ic") {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", cls); s.setAttribute("aria-hidden", "true");
    for (const d of ICONES[nome]) { const p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); s.append(p); }
    return s;
  }
  function estrela() {
    const s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"); s.append(p); return s;
  }

  let toastT;
  function avisar(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("ver");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("ver"), 2600);
  }
  const zapLink = (texto) => "https://wa.me/" + ZAP + (texto ? "?text=" + encodeURIComponent(texto) : "");

  /* cor de cada amostra (nome da cor -> tom aproximado do tecido) */
  const COR_HEX = {
    "rosa bebê": "#F4C6D0", "rosa antigo": "#C98E98", "rosa": "#EBA8B8", "lilás": "#C7B2DC", "roxo": "#6F4A8E",
    "vinho": "#6E1F33", "vermelho": "#B3262E", "nude": "#E3C3A8", "marrom": "#6B4532", "dourado": "#C9A24B",
    "verde oliva": "#77804A", "petróleo": "#1F4E5A", "azul sereno": "#9FB9D6", "cinza": "#9A9A9E",
    "preto": "#1E1B1D", "branco": "#FFFFFF",
    "pink": "#C8457A", "pérola": "#ECE6DC", "chocolate": "#4E2E1E", "caramelo": "#C08A3E", "turquesa": "#16808A",
    "pêssego": "#E6A88A", "prata": "#B9BCC2", "marinho": "#1F2F6B", "azul céu": "#A9C8E6", "esmeralda": "#0F5E46", "champanhe": "#D9C394"
  };
  const corHex = (n) => COR_HEX[String(n || "").toLowerCase()] || "#E9D6C7";

  const CATEGORIAS = [
    { id: "simples", nome: "Toucas de cetim simples", curto: "Simples", foto: "img/touca-simples.webp", texto: "Uma cor, 26 opções" },
    { id: "premium", nome: "Toucas premium", curto: "Premium", foto: "img/premium-5.webp", texto: "Combinações prontas" },
    { id: "faixa", nome: "Toucas com faixa", curto: "Com faixa", foto: "img/pessoa-marrom.webp", capa: true, texto: "Você escolhe as duas cores" },
    { id: "duplas", nome: "Toucas duplas", curto: "Duplas", foto: "img/cena-duo.webp", capa: true, texto: "Dupla face" },
    { id: "acessorios", nome: "Acessórios", curto: "Acessórios", foto: "img/xuxinha.webp", texto: "Xuxinhas de cetim" },
    { id: "kits", nome: "Kits e combos", curto: "Kits", foto: "img/galeria-1.webp", texto: "Para presentear" }
  ];
  const nomeCat = (id) => (CATEGORIAS.find((c) => c.id === id) || {}).nome || "";

  /* ---------- estado ---------- */
  let produtos = [];
  let maisVendidos = [];
  const filtro = { cat: "todos", busca: "", ordem: "destaque" };
  let carrinho = lerJSON(CHAVE_CARRINHO, []);
  function lerJSON(chave, padrao) {
    try { const v = JSON.parse(localStorage.getItem(chave)); return v ?? padrao; } catch { return padrao; }
  }
  function salvarCarrinho() {
    try { localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho)); } catch { /* modo anônimo */ }
    atualizarBolha();
  }

  /* ---------- carregamento ---------- */
  const COLUNAS = "id,codigo,nome,preco,preco_atacado,atacado_min,ativo,descricao,categoria,estoque,foto_url,cores,modelos,duas_cores,destaque,ordem";

  function normalizar(p) {
    const foto = String(p.foto_url || "");
    return {
      codigo: String(p.codigo), nome: String(p.nome || ""), descricao: String(p.descricao || ""),
      categoria: p.categoria || "simples", preco: Number(p.preco) || 0,
      preco_atacado: p.preco_atacado === null || p.preco_atacado === undefined ? null : Number(p.preco_atacado),
      atacado_min: Number(p.atacado_min) || 10, estoque: Math.max(0, Number(p.estoque) || 0),
      // só aceita foto https ou da pasta img/ do próprio site
      foto_url: /^(https:\/\/|img\/)/.test(foto) ? foto : "img/touca-simples.webp",
      cores: Array.isArray(p.cores) ? p.cores : [], modelos: Array.isArray(p.modelos) ? p.modelos : [],
      duas_cores: !!p.duas_cores, destaque: !!p.destaque, ordem: Number(p.ordem) || 100
    };
  }

  async function carregar() {
    renderEsqueleto();
    let lista = null;
    if (!DEMO) {
      try {
        const { data, error } = await sb.from("produtos").select(COLUNAS).eq("ativo", true).order("ordem");
        if (error) throw error;
        lista = data;
        const r = await sb.rpc("mais_vendidos", { n: 4 });
        if (!r.error && Array.isArray(r.data)) maisVendidos = r.data.map((x) => x.codigo);
      } catch (e) {
        console.warn("Catálogo do banco indisponível, usando o catálogo de reserva.", e && e.message);
      }
    }
    if (!lista || !lista.length) lista = (window.CATALOGO_BASE || []).filter((p) => p.ativo !== false);
    produtos = lista.map(normalizar);
    // limpa do carrinho o que saiu do catálogo
    carrinho = carrinho.filter((i) => produtos.some((p) => p.codigo === i.codigo));
    salvarCarrinho();
    renderTudo();
    lerDepoimentos();
  }

  /* ---------- vitrine ---------- */
  function renderEsqueleto() {
    for (const id of ["#gradeMais", "#gradeLoja"]) {
      const g = $(id); g.replaceChildren();
      for (let i = 0; i < 4; i++) g.append(h("div", { class: "esq", style: { aspectRatio: "4/6" }, "aria-hidden": "true" }));
    }
  }

  function card(p, look) {
    const esgotado = p.estoque <= 0;
    const tag = esgotado ? h("span", { class: "tag alerta" }, "Esgotado")
      : p.estoque <= 3 ? h("span", { class: "tag alerta" }, "Últimas " + p.estoque)
      : p.destaque ? h("span", { class: "tag" }, "Destaque") : null;
    const amostras = p.cores.slice(0, 5).map((c) => h("i", { style: { background: corHex(c) }, title: c }));
    const abrirP = () => abrirProduto(p.codigo, look);
    return h("article", { class: "card" + (esgotado ? " esgotado" : "") },
      h("button", { class: "foto", type: "button", onclick: abrirP, "aria-label": "Ver " + p.nome },
        h("img", { src: look ? look.foto : p.foto_url, alt: p.nome + (look ? " " + look.legenda : ""), loading: "lazy", decoding: "async", width: 400, height: 500 }), tag),
      h("div", { class: "info" },
        h("span", { class: "cat" }, nomeCat(p.categoria)),
        h("h3", null, h("button", { type: "button", onclick: abrirP }, p.nome)),
        look ? h("span", { class: "legenda" }, look.legenda) : null,
        h("div", { class: "linha-preco" },
          h("span", { class: "preco" }, brl(p.preco)),
          p.cores.length ? h("span", { class: "pontos", "aria-label": p.cores.length + " cores" }, amostras,
            p.cores.length > 5 ? h("small", null, "+" + (p.cores.length - 5)) : null) : null),
        h("div", { class: "acoes" },
          h("button", { class: "btn btn-pri", type: "button", onclick: abrirP, disabled: esgotado || null },
            esgotado ? "Esgotado" : "Adicionar ao carrinho"),
          h("a", { class: "btn btn-zap", href: zapLink("Olá! Tenho interesse em: " + p.nome + " (" + brl(p.preco) + ")."),
            target: "_blank", rel: "noopener", "aria-label": "Comprar " + p.nome + " pelo WhatsApp", title: "Comprar pelo WhatsApp" }, icone("zap"))))
    );
  }

  /* vitrine da página inicial: abas + trilho que desliza.
     Cada arte abre o produto já com as cores da foto escolhidas. */
  const ABAS = [["mais", "Mais vendidos"], ["dia", "Dia a dia"], ["premium", "Premium"], ["xux", "Xuxinhas"]];
  const V = "img/vitrine/";
  const look = (codigo, n, legenda, cor, cor2) => ({ codigo, foto: V + n + ".webp", legenda, cor, cor2 });
  const LOOKS = {
    mais: [
      look("dupla", "faixa-1", "Marrom e nude", "Marrom", "Nude"),
      look("dupla", "faixa-2", "Lilás ou rosa", "Lilás", "Pink"),
      look("dupla", "faixa-3", "Roxo ou lilás", "Roxo", "Pink"),
      look("dupla", "faixa-4", "Roxo ou rosa", "Roxo", "Pink"),
      look("dupla", "faixa-5", "Petróleo ou preto", "Petróleo", "Petróleo"),
      look("dupla", "faixa-6", "Preto e turquesa", "Preto", "Turquesa")
    ],
    dia: [
      look("simples", "simples-1", "Pink ou pérola", "Pink"),
      look("simples", "simples-2", "Chocolate ou caramelo", "Chocolate"),
      look("simples", "simples-3", "Turquesa ou pêssego", "Turquesa"),
      look("simples", "simples-4", "Preto ou prata", "Preto"),
      look("simples", "simples-5", "Marinho ou azul céu", "Marinho"),
      look("simples", "simples-6", "Esmeralda ou champanhe", "Esmeralda"),
      look("simples", "simples-7", "Lilás ou rosa", "Lilás"),
      look("simples", "simples-8", "Vinho ou nude", "Vinho")
    ],
    premium: [
      look("kit-touca-xuxinha", "combo-1", "Rosa", "Rosa bebê"),
      look("kit-touca-xuxinha", "combo-2", "Vinho e nude", "Vinho"),
      look("kit-touca-xuxinha", "combo-3", "Lilás e roxo", "Lilás"),
      look("kit-touca-xuxinha", "combo-4", "Preto e prata", "Preto"),
      look("kit-touca-xuxinha", "combo-5", "Petróleo e prata", "Petróleo"),
      look("kit-touca-xuxinha", "combo-6", "Esmeralda e champanhe", "Esmeralda")
    ],
    xux: [
      look("xuxinha", "xuxinha-1", "Caramelo, preto ou chocolate", "Caramelo"),
      look("xuxinha", "xuxinha-2", "Rosa, vinho ou nude", "Rosa bebê"),
      look("xuxinha", "xuxinha-3", "Lilás, pink ou pêssego", "Lilás"),
      look("xuxinha", "xuxinha-4", "Esmeralda, champanhe ou pérola", "Esmeralda"),
      look("xuxinha", "xuxinha-5", "Azul céu, marinho ou prata", "Azul céu")
    ]
  };
  let abaAtual = "mais";
  function cardsDaAba() {
    const cards = LOOKS[abaAtual].map((l) => [produtos.find((p) => p.codigo === l.codigo), l]).filter(([p]) => p).map(([p, l]) => card(p, l));
    // se o produto saiu do catálogo, mostra o que houver da categoria
    if (cards.length) return cards;
    const cat = { mais: "faixa", dia: "simples", premium: "kits", xux: "acessorios" }[abaAtual];
    return produtos.filter((p) => p.categoria === cat).map((p) => card(p));
  }
  function renderMais() {
    const abas = $("#abasVitrine"); abas.replaceChildren();
    for (const [id, nome] of ABAS) abas.append(h("button", { type: "button", role: "tab", "aria-selected": String(id === abaAtual), "aria-controls": "gradeMais",
      onclick: () => { abaAtual = id; renderMais(); abas.querySelector("[aria-selected=true]").focus({ preventScroll: true }); } }, nome));
    const g = $("#gradeMais"); g.replaceChildren(...cardsDaAba()); g.scrollLeft = 0;
    atualizarSetas();
  }
  function atualizarSetas() {
    const g = $("#gradeMais");
    $("#setaAnt").disabled = g.scrollLeft < 8;
    $("#setaProx").disabled = g.scrollLeft + g.clientWidth > g.scrollWidth - 8;
  }
  $("#gradeMais").addEventListener("scroll", atualizarSetas, { passive: true });
  window.addEventListener("resize", atualizarSetas);
  $("#setaAnt").addEventListener("click", () => $("#gradeMais").scrollBy({ left: -$("#gradeMais").clientWidth, behavior: "smooth" }));
  $("#setaProx").addEventListener("click", () => $("#gradeMais").scrollBy({ left: $("#gradeMais").clientWidth, behavior: "smooth" }));

  /* o topo fica rosa enquanto a abertura está na tela */
  function corDoTopo() { document.body.classList.toggle("abre-topo", window.scrollY < 80); }
  window.addEventListener("scroll", corDoTopo, { passive: true });

  const CAPAS = { simples: "simples-1", faixa: "faixa-1", premium: "faixa-3", acessorios: "xuxinha-2", kits: "combo-1", duplas: "simples-8" };
  function renderCats() {
    const g = $("#gradeCats"); g.replaceChildren();
    const rod = $("#linksCats"); rod.replaceChildren();
    const seta = () => h("span", { class: "seta", "aria-hidden": "true" }, icone("seta"));
    for (const c of CATEGORIAS) {
      const qtd = produtos.filter((p) => p.categoria === c.id).length;
      if (!qtd) continue;   // categoria sem produto não aparece (ex.: toucas duplas)
      g.append(h("button", { class: "colecao", type: "button", onclick: () => escolherCat(c.id, true) },
        h("span", { class: "capa" }, h("img", { src: V + (CAPAS[c.id] || "simples-1") + ".webp", alt: "", loading: "lazy", width: 1000, height: 1250 })),
        h("span", { class: "info" }, h("span", null, h("b", null, c.nome), h("small", null, c.texto + " · " + qtd + (qtd === 1 ? " produto" : " produtos"))), seta())));
      rod.append(h("li", null, h("a", { href: "#loja", onclick: () => { filtro.cat = c.id; } }, c.nome)));
    }
    // último card leva para o "Monte a sua"
    g.append(h("a", { class: "colecao monte-card", href: "#monte" },
      h("span", { class: "capa" }, desenhoPeca("faixa", corHex("Roxo"), corHex("Pink")), h("em", null, "Do seu jeito")),
      h("span", { class: "info" }, h("span", null, h("b", null, "Monte a sua"), h("small", null, "Escolha as cores da touca, da faixa ou da xuxinha")), seta())));
  }

  /* ---------- "Monte a sua": desenho em SVG que muda de cor na hora ---------- */
  function sv(tag, attrs, ...filhos) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    for (const f of filhos.flat()) if (f) el.append(f);
    return el;
  }
  // contorno franzido: raio que oscila em volta do centro (200,200)
  function franzido(rBase, amp, ondas, fase = 0, passo = 2) {
    let d = "";
    for (let g = 0; g <= 360; g += passo) {
      const t = g * Math.PI / 180;
      const r = rBase + amp * Math.sin(ondas * t + fase) + amp * 0.35 * Math.sin((ondas * 2 + 3) * t + fase * 2);
      d += (g ? "L" : "M") + (200 + r * Math.cos(t)).toFixed(1) + " " + (200 + r * Math.sin(t)).toFixed(1);
    }
    return d + "Z";
  }
  // dobras do cetim: cunhas claras e escuras do raio interno até a borda
  function dobras(rIn, rOut, n, fase, larg) {
    const g = sv("g");
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 + fase, w = larg * (0.7 + 0.6 * ((i * 37) % 10) / 10);
      const p = (a, r) => (200 + r * Math.cos(a)).toFixed(1) + " " + (200 + r * Math.sin(a)).toFixed(1);
      const escura = i % 2 === 0;
      g.append(sv("path", { d: "M" + p(t, rIn) + "L" + p(t - w, rOut) + "L" + p(t + w * 0.4, rOut) + "Z",
        fill: escura ? "#000" : "#fff", opacity: escura ? 0.2 : 0.16 }));
    }
    return g;
  }
  let idDesenho = 0;
  function desenhoPeca(tipo, c1, c2) {
    const id = "m" + (++idDesenho);
    const defs = sv("defs", null,
      sv("radialGradient", { id: id + "brilho", cx: "38%", cy: "30%", r: "75%" },
        sv("stop", { offset: "0", "stop-color": "#fff", "stop-opacity": ".55" }),
        sv("stop", { offset: ".45", "stop-color": "#fff", "stop-opacity": "0" }),
        sv("stop", { offset: "1", "stop-color": "#000", "stop-opacity": ".38" })),
      sv("radialGradient", { id: id + "fundo", cx: "50%", cy: "50%", r: "50%" },
        sv("stop", { offset: ".55", "stop-color": "#000", "stop-opacity": ".28" }),
        sv("stop", { offset: "1", "stop-color": "#000", "stop-opacity": "0" })),
      sv("filter", { id: id + "sombra", x: "-30%", y: "-30%", width: "160%", height: "160%" }, sv("feGaussianBlur", { stdDeviation: "9" })),
      sv("filter", { id: id + "macio", x: "-10%", y: "-10%", width: "120%", height: "120%" }, sv("feGaussianBlur", { stdDeviation: "2.2" })),
      sv("filter", { id: id + "luz", x: "-50%", y: "-50%", width: "200%", height: "200%" }, sv("feGaussianBlur", { stdDeviation: "8" })));
    const s = sv("svg", { viewBox: "-10 -10 420 420", "aria-hidden": "true", class: "desenho", overflow: "visible" }, defs);
    const macio = (g) => { g.setAttribute("filter", "url(#" + id + "macio)"); return g; };
    const brilho = "url(#" + id + "brilho)";
    if (tipo === "xuxinha") {
      const anel = franzido(160, 9, 9) + franzido(60, 3, 9, 1).replace(/^M/, "M");
      s.append(sv("ellipse", { cx: 212, cy: 222, rx: 165, ry: 160, fill: "#3a1a24", opacity: ".25", filter: "url(#" + id + "sombra)" }));
      const clip = sv("clipPath", { id: id + "anel" }, sv("path", { d: anel, "fill-rule": "evenodd", "clip-rule": "evenodd" }));
      defs.append(clip);
      const g = sv("g", { "clip-path": "url(#" + id + "anel)" },
        sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: c1 }),
        macio(dobras(40, 190, 22, 0.1, 0.13)),
        sv("circle", { cx: 200, cy: 200, r: 110, fill: "none", stroke: "#000", "stroke-opacity": ".16", "stroke-width": 26 }),
        sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: brilho }));
      s.append(g);
      return s;
    }
    s.append(sv("ellipse", { cx: 208, cy: 214, rx: 176, ry: 172, fill: "#3a1a24", opacity: ".25", filter: "url(#" + id + "sombra)" }));
    defs.append(sv("clipPath", { id: id + "corpo" }, sv("path", { d: franzido(176, 7, 18) })));
    s.append(sv("g", { "clip-path": "url(#" + id + "corpo)" },
      sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: c1 }),
      macio(dobras(70, 200, 30, 0, 0.1)),
      sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: brilho })));
    const meio = tipo === "faixa" ? c2 : c1;
    if (tipo === "faixa") {
      defs.append(sv("clipPath", { id: id + "faixa" }, sv("path", { d: franzido(122, 4, 34, 0.5) })));
      s.append(sv("g", { "clip-path": "url(#" + id + "faixa)" },
        sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: c2 }),
        macio(dobras(80, 130, 40, 0.2, 0.05)),
        sv("circle", { cx: 200, cy: 200, r: 122, fill: "none", stroke: "#000", "stroke-opacity": ".22", "stroke-width": 6 }),
        sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: brilho })));
    }
    // abertura (forro) com franzido do elástico
    defs.append(sv("clipPath", { id: id + "meio" }, sv("path", { d: franzido(86, 3, 30, 1) })));
    s.append(sv("g", { "clip-path": "url(#" + id + "meio)" },
      sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: meio }),
      sv("rect", { x: 0, y: 0, width: 400, height: 400, fill: "url(#" + id + "fundo)" }),
      sv("ellipse", { cx: 182, cy: 178, rx: 44, ry: 26, fill: "#fff", opacity: ".32", filter: "url(#" + id + "luz)", transform: "rotate(-25 182 178)" }),
      sv("circle", { cx: 200, cy: 200, r: 86, fill: "none", stroke: "#000", "stroke-opacity": ".3", "stroke-width": 8 })));
    return s;
  }

  const TIPOS_MONTE = [
    { id: "simples", codigo: "simples", nome: "Touca simples", partes: [["cor", "Cor da touca"]] },
    { id: "faixa", codigo: "dupla", nome: "Touca com faixa", partes: [["cor", "Cor da touca"], ["cor2", "Cor da faixa"]] },
    { id: "xuxinha", codigo: "xuxinha", nome: "Xuxinha", partes: [["cor", "Cor da xuxinha"]] }
  ];
  const monte = { tipo: "faixa", cor: "Roxo", cor2: "Pink", modelo: null, qtd: 1 };
  function renderMonte() {
    const caixa = $("#monteOpcoes"), palco = $("#monteDesenho");
    if (!caixa || !palco) return;
    const tipos = TIPOS_MONTE.filter((t) => produtos.some((p) => p.codigo === t.codigo && p.cores.length));
    if (!tipos.length) { $("#monte").hidden = true; return; }
    if (!tipos.some((t) => t.id === monte.tipo)) monte.tipo = tipos[0].id;
    const tipo = tipos.find((t) => t.id === monte.tipo);
    const p = produtos.find((x) => x.codigo === tipo.codigo);
    if (!p.cores.includes(monte.cor)) monte.cor = p.cores[0];
    if (!p.cores.includes(monte.cor2)) monte.cor2 = p.cores[1] || p.cores[0];
    if (!p.modelos.includes(monte.modelo)) monte.modelo = p.modelos[0] || null;
    const livre = () => Math.max(0, p.estoque - noCarrinho(p.codigo));
    if (monte.qtd > livre()) monte.qtd = Math.max(1, livre());

    const resumo = () => tipo.nome + (tipo.id === "faixa" ? ", touca " + monte.cor + " com faixa " + monte.cor2 : ", cor " + monte.cor);
    palco.replaceChildren(desenhoPeca(tipo.id, corHex(monte.cor), corHex(monte.cor2)));
    palco.setAttribute("aria-label", "Desenho da " + resumo());
    $("#monteLegenda").textContent = resumo();

    const unit = p.preco_atacado !== null && monte.qtd >= p.atacado_min ? Math.min(p.preco_atacado, p.preco) : p.preco;
    caixa.replaceChildren(...[
      h("div", { class: "monte-tipos", role: "radiogroup", "aria-label": "Peça" }, tipos.map((t) => h("button", {
        class: "chip", type: "button", role: "radio", "aria-checked": String(t.id === monte.tipo), "aria-pressed": String(t.id === monte.tipo),
        onclick: () => { monte.tipo = t.id; renderMonte(); }
      }, t.nome))),
      ...tipo.partes.map(([chave, titulo]) => h("div", { class: "monte-grupo" },
        h("p", { class: "opcao-tit" }, titulo, h("span", null, monte[chave])),
        h("div", { class: "amostras", role: "radiogroup", "aria-label": titulo }, p.cores.map((c) => h("button", {
          class: "amostra", type: "button", role: "radio", style: { background: corHex(c) }, title: c, "aria-label": c,
          "aria-checked": String(monte[chave] === c), "aria-pressed": String(monte[chave] === c),
          onclick: () => { monte[chave] = c; renderMonte(); }
        }))))),
      p.modelos.length > 1 ? h("div", { class: "monte-grupo" }, h("p", { class: "opcao-tit" }, "Modelo"),
        h("div", { class: "modelos" }, p.modelos.map((md) => h("button", { class: "chip", type: "button", "aria-pressed": String(monte.modelo === md),
          onclick: () => { monte.modelo = md; renderMonte(); } }, md)))) : null,
      h("div", { class: "monte-fim" },
        h("div", { class: "qtd" },
          h("button", { type: "button", "aria-label": "Diminuir", onclick: () => { monte.qtd = Math.max(1, monte.qtd - 1); renderMonte(); } }, "−"),
          h("output", { "aria-live": "polite" }, String(monte.qtd)),
          h("button", { type: "button", "aria-label": "Aumentar", onclick: () => { if (monte.qtd < livre()) { monte.qtd++; renderMonte(); } else avisar("Só temos " + livre() + " disponíveis."); } }, "+")),
        h("p", { class: "preco" }, brl(unit * monte.qtd))),
      h("div", { class: "acoes" },
        h("button", { class: "btn btn-pri btn-cheio", type: "button", disabled: livre() <= 0 ? true : null, onclick: () => {
          if (livre() <= 0) return;
          adicionar(p, { cor: monte.cor, cor2: p.duas_cores ? monte.cor2 : null, modelo: monte.modelo, qtd: monte.qtd });
          avisar(monte.qtd + "× " + p.nome + " no carrinho"); renderMonte();
        } }, icone("sacola"), livre() <= 0 ? "Indisponível" : "Adicionar ao carrinho"),
        h("a", { class: "btn btn-zap btn-cheio", target: "_blank", rel: "noopener",
          href: zapLink("Olá! Montei no site: " + resumo() + (monte.modelo ? ", modelo " + monte.modelo : "") + ", " + monte.qtd + " un. Valor: " + brl(unit * monte.qtd) + ".") },
          icone("zap"), "Pedir pelo WhatsApp"))
    ].filter(Boolean));
  }

  function renderChips() {
    const g = $("#chipsCat"); g.replaceChildren();
    const opcoes = [{ id: "todos", curto: "Todos" }, ...CATEGORIAS.filter((c) => produtos.some((p) => p.categoria === c.id))];
    for (const c of opcoes) {
      g.append(h("button", { class: "chip", type: "button", "aria-pressed": String(filtro.cat === c.id), onclick: () => escolherCat(c.id, false) },
        c.id === "todos" ? null : h("img", { src: (produtos.find((p) => p.categoria === c.id) || {}).foto_url || c.foto, alt: "", width: 34, height: 34 }), c.curto));
      if (c.id === "todos") g.lastChild.classList.add("so");
    }
  }

  function escolherCat(id, irParaLoja) {
    filtro.cat = id; renderChips(); renderLoja();
    // com a página rolada, leva de volta ao começo da lista
    const barra = $(".barra-filtros");
    if (location.hash === "#loja" && barra.getBoundingClientRect().top <= 77) window.scrollTo(0, $(".loja-topo").offsetTop + $(".loja-topo").offsetHeight - 76);
    if (irParaLoja && location.hash !== "#loja") location.hash = "#loja";
  }

  /* ---------- duas páginas: início e loja completa (#loja) ---------- */
  function rota() {
    const naLoja = location.hash === "#loja";
    $("#paginaInicio").hidden = naLoja;
    $("#paginaLoja").hidden = !naLoja;
    corDoTopo();
    document.querySelectorAll(".menu a").forEach((a) => a.toggleAttribute("aria-current", naLoja && a.getAttribute("href") === "#loja"));
    if (naLoja) { renderChips(); renderLoja(); window.scrollTo(0, 0); }
    else if (location.hash === "#inicio") window.scrollTo(0, 0);
    else if (location.hash && location.hash.length > 1) {
      const alvo = document.getElementById(location.hash.slice(1));
      if (alvo) requestAnimationFrame(() => alvo.scrollIntoView());
    }
  }
  window.addEventListener("hashchange", rota);

  const semAcento = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function renderLoja() {
    const g = $("#gradeLoja"); g.replaceChildren();
    const termo = semAcento(filtro.busca.trim());
    let lista = produtos.filter((p) => (filtro.cat === "todos" || p.categoria === filtro.cat) &&
      (!termo || semAcento(p.nome + " " + p.descricao + " " + p.cores.join(" ")).includes(termo)));
    const ord = {
      destaque: (a, b) => (b.destaque - a.destaque) || (a.ordem - b.ordem),
      menor: (a, b) => a.preco - b.preco, maior: (a, b) => b.preco - a.preco,
      nome: (a, b) => a.nome.localeCompare(b.nome, "pt-BR")
    }[filtro.ordem];
    lista.sort(ord);
    const cat = CATEGORIAS.find((c) => c.id === filtro.cat);
    $("#tLoja").textContent = cat ? cat.nome : "Todos os produtos";
    $("#contaLoja").textContent = lista.length + (lista.length === 1 ? " produto" : " produtos");
    if (!lista.length) {
      g.append(h("div", { class: "vazio" }, h("b", null, "Nenhum produto encontrado"), "Tente outra cor ou veja a loja toda.",
        h("div", { style: { marginTop: "16px" } }, h("button", { class: "btn btn-sec", type: "button", onclick: () => { filtro.busca = ""; $("#busca").value = ""; escolherCat("todos", false); } }, "Limpar filtros"))));
      return;
    }
    lista.forEach((p) => g.append(card(p)));
  }

  function renderTudo() {
    const min = Math.min(...produtos.filter((p) => p.categoria !== "acessorios").map((p) => p.preco));
    if (isFinite(min)) $("#precoMinimo").textContent = brl(min);
    renderMais(); renderCats(); renderMonte(); renderChips(); renderLoja();
    document.dispatchEvent(new Event("produtos-prontos"));
  }

  /* ---------- opiniões das clientes ---------- */
  let opinioesLocais = []; // só no modo demonstração
  async function lerDepoimentos() {
    const g = $("#gradeDepos"); g.replaceChildren();
    let lista = [];
    if (!DEMO) {
      try {
        const { data, error } = await sb.rpc("avaliacoes_publicas", { n: 6 });
        if (!error && data) lista = data;
      } catch { /* sem opiniões */ }
    } else lista = opinioesLocais;
    if (!lista.length) {
      // ainda sem opiniões reais: espaço reservado, nada inventado
      for (let i = 0; i < 2; i++) {
        g.append(h("figure", { class: "depo vazio-depo" },
          h("div", { class: "estrelas", "aria-hidden": "true" }, [1, 2, 3, 4, 5].map(estrela)),
          h("blockquote", null, "Ainda não temos opiniões publicadas. Comprou com a gente? Conte como foi no formulário ao lado."),
          h("footer", null, h("b", null, "Nome da cliente"), " · cidade")));
      }
      return;
    }
    for (const d of lista.slice(0, 6)) {
      const nota = Math.max(1, Math.min(5, Number(d.nota) || 5));
      g.append(h("figure", { class: "depo" },
        h("div", { class: "estrelas", role: "img", "aria-label": nota + " de 5 estrelas" }, Array.from({ length: nota }, estrela)),
        h("blockquote", null, "“" + String(d.comentario || "").trim().slice(0, 300) + "”"),
        h("footer", null, h("b", null, String(d.nome || "Cliente")), [d.cidade, d.produto].filter(Boolean).map((x) => " · " + x).join(""))));
    }
  }

  function ligarOpiniao() {
    let nota = 0;
    const caixa = $("#notas");
    const botoes = [1, 2, 3, 4, 5].map((n) => h("button", { type: "button", role: "radio", "aria-checked": "false", "aria-label": n + (n === 1 ? " estrela" : " estrelas"),
      onclick: () => { nota = n; botoes.forEach((b, i) => { b.classList.toggle("on", i < n); b.setAttribute("aria-checked", String(i === n - 1)); }); } }, estrela()));
    caixa.append(...botoes);
    const sel = $("#opProduto");
    const preencher = () => { sel.replaceChildren(h("option", { value: "" }, "Escolha"), ...produtos.map((p) => h("option", { value: p.nome }, p.nome))); };
    preencher(); document.addEventListener("produtos-prontos", preencher);
    $("#formOpiniao").addEventListener("submit", async (e) => {
      e.preventDefault();
      const erro = $("#opErro"), ok = $("#opOk"), btn = e.target.querySelector("button[type=submit]");
      erro.hidden = true; ok.hidden = true;
      const d = { nome: $("#opNome").value.trim(), cidade: $("#opCidade").value.trim(), produto: sel.value, comentario: $("#opTexto").value.trim(), nota, site: $("#opSite").value };
      const falha = !nota ? "Toque nas estrelas para dar sua nota." : d.nome.length < 2 ? "Escreva seu nome." : d.comentario.length < 10 ? "Conte um pouco mais (pelo menos 10 letras)." : /https?:\/\/|www\./i.test(d.comentario) ? "Não use links na opinião." : null;
      if (falha) { erro.textContent = falha; erro.hidden = false; return; }
      btn.disabled = true;
      try {
        if (DEMO) { opinioesLocais.unshift({ nome: d.nome.split(" ")[0], cidade: d.cidade, produto: d.produto, nota, comentario: d.comentario }); }
        else { const { error } = await sb.rpc("enviar_avaliacao", { dados: d }); if (error) throw error; }
        ok.textContent = "Obrigada! Sua opinião já aparece no site."; ok.hidden = false;
        e.target.reset(); nota = 0; botoes.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); });
        lerDepoimentos();
      } catch (er) { erro.textContent = (er && er.message) || "Não deu para enviar agora. Tente de novo."; erro.hidden = false; }
      finally { btn.disabled = false; }
    });
  }

  /* ---------- acompanhe seu pedido ---------- */
  const ETAPAS = [
    { st: "novo", tit: "Pedido recebido", txt: "Já está na nossa lista.", campo: "criado_em", ic: "check" },
    { st: "em_andamento", tit: "Em produção", txt: "Sua touca está sendo costurada.", campo: "producao_em", ic: "agulha" },
    { st: "pronto", tit: "Pronto", txt: "Conferido e embalado com carinho.", campo: "pronto_em", ic: "presente" },
    { st: "enviado", tit: "A caminho", txt: "Saiu para entrega.", campo: "enviado_em", ic: "caminhao" },
    { st: "concluido", tit: "Entregue", txt: "Aproveite o seu toque especial.", campo: "concluido_em", ic: "coracao" }
  ];
  const fmtDia = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  function mostrarAcomp(p) {
    const box = $("#resAcomp"); box.replaceChildren();
    if (!p) { box.append(h("p", { class: "erro-msg", style: { marginTop: "16px" } }, "Não encontramos esse pedido. Confira o número e o WhatsApp usado na compra.")); return; }
    if (p.status === "cancelado") {
      box.append(h("p", { class: "erro-msg", style: { marginTop: "16px" } }, "O pedido nº " + p.numero + " foi cancelado. Fale com a gente no WhatsApp se tiver dúvida."));
      return;
    }
    const idx = Math.max(0, ETAPAS.findIndex((e) => e.st === p.status));
    const QUANDO = { agora: "pagamento antecipado", na_entrega: "paga quando receber" };
    box.append(h("div", { style: { marginTop: "24px" } },
      h("div", { class: "resumo-acomp" }, h("h3", null, "Pedido nº " + p.numero),
        h("span", { style: { color: "var(--tinta-2)", fontSize: ".9rem" } }, [brl(p.total), p.pagamento, QUANDO[p.pagamento_quando]].filter(Boolean).join(" · "))),
      h("ol", { class: "linha-tempo" }, ETAPAS.map((e, i) => {
        const estado = i < idx || p.status === "concluido" ? "feito" : i === idx ? "atual" : "";
        const quando = p[e.campo];
        return h("li", { class: estado, "aria-current": i === idx ? "step" : null },
          h("span", { class: "bola" }, icone(estado === "feito" ? "check" : e.ic)),
          h("div", null, h("b", null, e.tit),
            h("small", null, i <= idx ? [e.txt, quando ? fmtDia(quando) : ""].filter(Boolean).join(" · ") : e.txt),
            e.st === "enviado" && p.codigo_rastreio && i <= idx ? h("small", null, "Rastreio dos Correios: " + p.codigo_rastreio) : null));
      })),
      p.itens && p.itens.length ? h("p", { style: { fontSize: ".86rem", color: "var(--tinta-2)" } }, p.itens.map((i) => i.qtd + "× " + i.produto + (i.cor ? " (" + [i.cor, i.cor2].filter(Boolean).join(" / ") + ")" : "")).join(" · ")) : null));
  }
  function ligarAcomp() {
    const num = $("#acNumero"), zap = $("#acZap");
    zap.addEventListener("input", (e) => mascaraZap(e.target));
    // vindo do pedido recém-feito, já deixa preenchido
    const salvo = lerJSON(CHAVE_CLIENTE, {});
    if (salvo.whatsapp) zap.value = salvo.whatsapp;
    if (salvo.ultimo_numero) num.value = salvo.ultimo_numero;
    $("#formAcomp").addEventListener("submit", async (e) => {
      e.preventDefault();
      const n = num.value.replace(/\D/g, ""), z = zap.value.replace(/\D/g, "");
      const box = $("#resAcomp");
      if (!n || z.length < 10) { box.replaceChildren(h("p", { class: "erro-msg", style: { marginTop: "16px" } }, "Digite o número do pedido e o WhatsApp com DDD.")); return; }
      const btn = e.target.querySelector("button"); btn.disabled = true; btn.textContent = "Procurando…";
      try {
        if (DEMO) {
          // demonstração: mostra um pedido de exemplo em produção
          await new Promise((ok) => setTimeout(ok, 400));
          const agora = Date.now();
          mostrarAcomp({ numero: n, status: "em_andamento", total: 48, pagamento: "Boleto", pagamento_quando: "na_entrega",
            criado_em: new Date(agora - 864e5 * 2).toISOString(), producao_em: new Date(agora - 864e5).toISOString(),
            itens: [{ qtd: 2, produto: "Touca Simples (exemplo)", cor: "Vinho" }, { qtd: 1, produto: "Premium Rosa & Lilás (exemplo)" }] });
        } else {
          const { data, error } = await sb.rpc("acompanhar_pedido", { p_numero: Number(n), p_whatsapp: z });
          if (error) throw error;
          mostrarAcomp(data);
        }
      } catch { box.replaceChildren(h("p", { class: "erro-msg", style: { marginTop: "16px" } }, "Não conseguimos consultar agora. Tente de novo em instantes.")); }
      finally { btn.disabled = false; btn.textContent = "Ver andamento"; }
    });
  }
  function mascaraZap(el) {
    const d = el.value.replace(/\D/g, "").slice(0, 11);
    el.value = d.length > 6 ? "(" + d.slice(0, 2) + ") " + d.slice(2, d.length - 4) + "-" + d.slice(-4) : d.length > 2 ? "(" + d.slice(0, 2) + ") " + d.slice(2) : d;
  }

  /* ---------- diálogo do produto ---------- */
  const dlgP = $("#dlgProduto");
  function noCarrinho(codigo) { return carrinho.filter((i) => i.codigo === codigo).reduce((s, i) => s + i.qtd, 0); }

  function abrirProduto(codigo, look) {
    const p = produtos.find((x) => x.codigo === codigo); if (!p) return;
    const sel = { cor: p.cores[0] || null, cor2: p.duas_cores ? (p.cores[1] || p.cores[0] || null) : null, modelo: p.modelos[0] || null, qtd: 1 };
    if (look && p.cores.includes(look.cor)) sel.cor = look.cor;
    if (look && p.duas_cores && p.cores.includes(look.cor2)) sel.cor2 = look.cor2;
    // aberto pela vitrine: mostra a mesma arte do card; pela página de produtos: a foto da touca
    const fotos = [look ? look.foto : p.foto_url];
    const fotoGrande = h("img", { src: fotos[0], alt: p.nome });
    const livre = () => Math.max(0, p.estoque - noCarrinho(p.codigo));

    const m = $("#modalProduto"); m.replaceChildren();
    const out = h("output", { "aria-live": "polite" }, "1");
    const txtEstoque = h("p", { class: "estoque" });
    const dica = h("p", { class: "dica" });
    const precoEl = h("p", { class: "preco" });
    const btnAdd = h("button", { class: "btn btn-pri btn-cheio", type: "button" });
    const linkZap = h("a", { class: "btn btn-zap btn-cheio", target: "_blank", rel: "noopener" }, icone("zap"), "Comprar pelo WhatsApp");

    function unit() {
      const at = p.preco_atacado !== null && sel.qtd >= p.atacado_min ? Math.min(p.preco_atacado, p.preco) : p.preco;
      return at;
    }
    function atualizar() {
      const lv = livre();
      if (sel.qtd > lv) sel.qtd = Math.max(1, lv);
      out.textContent = String(sel.qtd);
      precoEl.textContent = brl(unit());
      txtEstoque.textContent = lv <= 0 ? (p.estoque <= 0 ? "Esgotado no momento." : "Você já colocou todo o estoque no carrinho.")
        : lv + (lv === 1 ? " disponível" : " disponíveis") + (noCarrinho(p.codigo) ? " (além das " + noCarrinho(p.codigo) + " no carrinho)" : "");
      txtEstoque.className = "estoque" + (lv <= 3 ? " pouco" : "");
      const temAtacado = p.preco_atacado !== null && p.preco_atacado < p.preco;
      dica.hidden = !temAtacado;
      if (temAtacado) dica.textContent = sel.qtd >= p.atacado_min
        ? "Preço de atacado aplicado: " + brl(p.preco_atacado) + " a peça."
        : "Atacado: a partir de " + p.atacado_min + " peças sai " + brl(p.preco_atacado) + " cada.";
      btnAdd.replaceChildren(icone("sacola"), lv <= 0 ? "Indisponível" : "Adicionar ao carrinho · " + brl(unit() * sel.qtd));
      btnAdd.disabled = lv <= 0;
      const partes = [p.nome, sel.cor && "cor " + sel.cor + (sel.cor2 ? " com faixa " + sel.cor2 : ""), sel.modelo && "modelo " + sel.modelo, sel.qtd + " un."].filter(Boolean);
      linkZap.href = zapLink("Olá! Quero comprar: " + partes.join(", ") + ". Valor: " + brl(unit() * sel.qtd) + ".");
    }

    function grupoCores(titulo, chave) {
      const rot = h("span", null, sel[chave] || "");
      const caixa = h("div", { class: "amostras", role: "radiogroup", "aria-label": titulo });
      const botoes = p.cores.map((c) => h("button", {
        class: "amostra", type: "button", role: "radio", style: { background: corHex(c) }, title: c, "aria-label": c,
        "aria-checked": String(sel[chave] === c), "aria-pressed": String(sel[chave] === c),
        onclick: (e) => {
          sel[chave] = c; rot.textContent = c;
          botoes.forEach((b) => { const on = b === e.currentTarget; b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-checked", String(on)); });
          atualizar();
        }
      }));
      caixa.append(...botoes);
      return h("div", null, h("p", { class: "opcao-tit" }, titulo, rot), caixa);
    }

    const blocoModelo = p.modelos.length ? (() => {
      const chips = p.modelos.map((md) => h("button", {
        class: "chip", type: "button", "aria-pressed": String(sel.modelo === md),
        onclick: (e) => { sel.modelo = md; chips.forEach((c) => c.setAttribute("aria-pressed", String(c === e.currentTarget))); atualizar(); }
      }, md));
      return h("div", null, h("p", { class: "opcao-tit" }, "Modelo"), h("div", { class: "modelos" }, chips));
    })() : null;

    m.append(
      h("button", { class: "icone-btn fechar", type: "button", "aria-label": "Fechar", onclick: () => dlgP.close() }, icone("x")),
      h("div", { class: "galeria" }, fotoGrande,
        fotos.length > 1 ? h("div", { class: "miniaturas" }, fotos.map((f, i) => h("button", { type: "button", "aria-label": "Ver foto " + (i + 1), "aria-pressed": String(i === 0),
          onclick: (e) => { fotoGrande.src = f; e.currentTarget.parentNode.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget))); } },
          h("img", { src: f, alt: "", loading: "lazy" })))) : null),
      h("div", { class: "lado" },
        h("span", { class: "eyebrow" }, nomeCat(p.categoria)),
        h("h2", { id: "pNome" }, p.nome),
        precoEl,
        h("p", { class: "desc" }, p.descricao),
        p.cores.length ? grupoCores(p.duas_cores ? "Cor da touca" : "Cor", "cor") : null,
        p.duas_cores && p.cores.length ? grupoCores("Cor da faixa", "cor2") : null,
        blocoModelo,
        h("div", null, h("p", { class: "opcao-tit" }, "Quantidade"),
          h("div", { style: { display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap", marginTop: "8px" } },
            h("div", { class: "qtd" },
              h("button", { type: "button", "aria-label": "Diminuir", onclick: () => { sel.qtd = Math.max(1, sel.qtd - 1); atualizar(); } }, "−"),
              out,
              h("button", { type: "button", "aria-label": "Aumentar", onclick: () => { if (sel.qtd < livre()) { sel.qtd++; atualizar(); } else avisar("Só temos " + livre() + " disponíveis."); } }, "+")),
            txtEstoque)),
        dica,
        h("div", { class: "acoes" }, btnAdd, linkZap))
    );
    btnAdd.addEventListener("click", () => {
      if (livre() <= 0) return;
      adicionar(p, sel);
      dlgP.close();
      avisar(sel.qtd + "× " + p.nome + " no carrinho");
    });
    atualizar();
    dlgP.showModal();
  }
  dlgP.addEventListener("click", (e) => { if (e.target === dlgP) dlgP.close(); });

  /* ---------- carrinho ---------- */
  function chaveItem(i) { return [i.codigo, i.cor || "", i.cor2 || "", i.modelo || ""].join("|"); }
  function adicionar(p, sel) {
    const novo = { codigo: p.codigo, cor: sel.cor, cor2: sel.cor2, modelo: sel.modelo, qtd: sel.qtd };
    const ja = carrinho.find((i) => chaveItem(i) === chaveItem(novo));
    if (ja) ja.qtd += sel.qtd; else carrinho.push(novo);
    salvarCarrinho();
    const b = $("#bolhaCarrinho"); b.classList.add("pulo"); setTimeout(() => b.classList.remove("pulo"), 220);
  }
  function atualizarBolha() {
    const n = carrinho.reduce((s, i) => s + i.qtd, 0);
    const b = $("#bolhaCarrinho"); b.textContent = String(n); b.hidden = n === 0;
    $("#btnCarrinho").setAttribute("aria-label", n ? "Abrir carrinho, " + n + " " + (n === 1 ? "item" : "itens") : "Abrir carrinho");
  }
  /* preço estimado no navegador (o banco recalcula ao finalizar) */
  function precoItem(i) {
    const p = produtos.find((x) => x.codigo === i.codigo); if (!p) return 0;
    const qtdProduto = noCarrinho(p.codigo);
    return p.preco_atacado !== null && qtdProduto >= p.atacado_min ? Math.min(p.preco_atacado, p.preco) : p.preco;
  }
  const totalCarrinho = () => carrinho.reduce((s, i) => s + precoItem(i) * i.qtd, 0);
  const descreverOpcoes = (i) => [i.cor && (i.cor2 ? i.cor + " com faixa " + i.cor2 : i.cor), i.modelo].filter(Boolean).join(" · ");

  const dlgC = $("#dlgCarrinho");
  let passo = "itens"; // itens | dados | ok
  let ultimoPedido = null;
  $("#btnCarrinho").addEventListener("click", () => { if (passo === "ok") passo = "itens"; renderGaveta(); dlgC.showModal(); });
  dlgC.addEventListener("click", (e) => { if (e.target === dlgC) dlgC.close(); });

  function cabecaGaveta(titulo, voltar) {
    return h("header", null,
      voltar ? h("button", { class: "icone-btn", type: "button", "aria-label": "Voltar ao carrinho", onclick: voltar }, icone("voltar")) : null,
      h("h2", null, titulo),
      h("button", { class: "icone-btn", type: "button", "aria-label": "Fechar carrinho", onclick: () => dlgC.close() }, icone("x")));
  }
  function barraPassos(n) {
    return h("div", { class: "passos", "aria-hidden": "true" },
      ["Carrinho", "Seus dados", "Pedido enviado"].map((t, i) => h("span", { class: i < n ? "feito" : "" }, t)));
  }

  function renderGaveta() {
    const g = $("#gaveta"); g.replaceChildren();
    if (passo === "dados") return renderDados(g);
    if (passo === "ok") return renderOk(g);
    const corpo = h("div", { class: "corpo" }, barraPassos(1));
    g.append(cabecaGaveta("Seu carrinho"), corpo);
    if (!carrinho.length) {
      corpo.append(h("div", { class: "vazio" }, h("b", null, "Seu carrinho está vazio"), "Escolha uma touca e a cor que você mais gosta.",
        h("p", { style: { marginTop: "16px" } }, h("a", { class: "btn btn-pri", href: "#loja", onclick: () => dlgC.close() }, "Ver produtos"))));
      return;
    }
    for (const i of carrinho) {
      const p = produtos.find((x) => x.codigo === i.codigo);
      const mudar = (d) => {
        const outros = noCarrinho(i.codigo) - i.qtd;
        const nova = i.qtd + d;
        if (nova < 1) return;
        if (outros + nova > p.estoque) { avisar("Só temos " + p.estoque + " de " + p.nome + "."); return; }
        i.qtd = nova; salvarCarrinho(); renderGaveta();
      };
      corpo.append(h("div", { class: "item" },
        h("img", { src: p.foto_url, alt: "", loading: "lazy" }),
        h("div", null, h("b", null, p.nome), h("small", null, descreverOpcoes(i) || "Modelo único"),
          h("small", null, brl(precoItem(i)) + " cada"),
          h("div", { class: "qtd", style: { marginTop: "8px" } },
            h("button", { type: "button", "aria-label": "Diminuir " + p.nome, onclick: () => mudar(-1) }, "−"),
            h("output", null, String(i.qtd)),
            h("button", { type: "button", "aria-label": "Aumentar " + p.nome, onclick: () => mudar(1) }, "+"))),
        h("div", { class: "dir" }, h("b", null, brl(precoItem(i) * i.qtd)),
          h("button", { class: "tirar", type: "button", onclick: () => { carrinho = carrinho.filter((x) => x !== i); salvarCarrinho(); renderGaveta(); } }, "Remover"))));
    }
    const n = carrinho.reduce((s, i) => s + i.qtd, 0);
    g.append(h("footer", null,
      h("div", { class: "totais" },
        h("div", { class: "l" }, h("span", null, "Subtotal (" + n + (n === 1 ? " peça)" : " peças)")), h("span", null, brl(totalCarrinho()))),
        h("div", { class: "l" }, h("span", null, "Total"), h("span", { class: "total" }, brl(totalCarrinho()))),
        h("small", null, "Frete combinado no WhatsApp quando for envio pelos Correios.")),
      h("button", { class: "btn btn-pri btn-cheio", type: "button", onclick: () => { passo = "dados"; renderGaveta(); } }, "Continuar para os dados")));
  }

  function campo(rotulo, input, opcional) {
    return h("label", { class: "campo" }, h("span", null, rotulo, opcional ? h("span", { class: "opc" }, " (opcional)") : null), input);
  }
  function escolha(nome, valor, titulo, sub, marcado) {
    return h("label", { class: "escolha" }, h("input", { type: "radio", name: nome, value: valor, checked: marcado || null, required: true }),
      h("span", null, h("b", null, titulo), sub ? h("small", null, sub) : null));
  }

  function renderDados(g) {
    const salvo = lerJSON(CHAVE_CLIENTE, {});
    const en = salvo.endereco || {};
    const inp = (name, attrs = {}) => h("input", Object.assign({ type: "text", name, id: "f-" + name, value: salvo[name] || en[name] || null }, attrs));
    const erro = h("p", { class: "erro-msg", role: "alert", hidden: true });
    const blocoEnd = h("div", { class: "campos" },
      h("p", { class: "grupo-tit" }, "Endereço de entrega"),
      h("div", { class: "duplo" },
        campo("CEP", inp("cep", { inputmode: "numeric", autocomplete: "postal-code", maxlength: 9, placeholder: "00000-000" })),
        campo("Número", inp("numero", { type: "text", maxlength: 12, autocomplete: "address-line2" }))),
      campo("Rua", inp("logradouro", { type: "text", maxlength: 120, autocomplete: "address-line1" })),
      campo("Complemento", inp("complemento", { type: "text", maxlength: 80 }), true),
      campo("Bairro", inp("bairro", { type: "text", maxlength: 80 })),
      h("div", { class: "triplo", style: { gridTemplateColumns: "1fr 90px" } },
        campo("Cidade", inp("cidade", { type: "text", maxlength: 80, autocomplete: "address-level2" })),
        campo("UF", inp("uf", { type: "text", maxlength: 2, autocomplete: "address-level1", style: { textTransform: "uppercase" } }))));

    const form = h("form", { novalidate: true, id: "formPedido" },
      h("div", { class: "campos" },
        h("p", { class: "grupo-tit" }, "Seus dados"),
        campo("Nome completo", inp("nome", { type: "text", required: true, minlength: 2, maxlength: 80, autocomplete: "name" })),
        campo("WhatsApp", inp("whatsapp", { type: "tel", required: true, inputmode: "tel", autocomplete: "tel-national", placeholder: "(85) 99999-9999", maxlength: 16 })),
        campo("E-mail", inp("email", { type: "email", maxlength: 120, autocomplete: "email" }), true),
        h("p", { class: "grupo-tit" }, "Entrega"),
        h("div", { class: "escolhas" },
          escolha("entrega_tipo", "entrega_local", "Entrega em Fortaleza", "Taxa combinada pelo WhatsApp", salvo.entrega_tipo !== "envio"),
          escolha("entrega_tipo", "envio", "Envio pelos Correios", "Para todo o Brasil, frete à parte", salvo.entrega_tipo === "envio")),
        blocoEnd,
        h("p", { class: "grupo-tit" }, "Forma de pagamento"),
        h("div", { class: "escolhas" },
          escolha("pagamento", "Pix", "Pix", "Chave enviada no WhatsApp", (salvo.pagamento || "Pix") === "Pix"),
          escolha("pagamento", "Cartão", "Cartão", "Link de pagamento ou maquininha na entrega", salvo.pagamento === "Cartão"),
          escolha("pagamento", "Boleto", "Boleto", "Ideal para atacado. Enviamos o boleto pelo WhatsApp", salvo.pagamento === "Boleto"),
          escolha("pagamento", "Dinheiro", "Dinheiro", "Só na entrega em Fortaleza", salvo.pagamento === "Dinheiro")),
        h("p", { class: "grupo-tit" }, "Quando você vai pagar?"),
        h("div", { class: "escolhas dois" },
          escolha("pagamento_quando", "agora", "Pagar agora", "Antes da produção", (salvo.pagamento_quando || "agora") === "agora"),
          escolha("pagamento_quando", "na_entrega", "Pagar ao receber", "Quando o pedido chegar", salvo.pagamento_quando === "na_entrega")),
        campo("Observações", h("textarea", { name: "observacoes", rows: 3, maxlength: 500, placeholder: "Ex.: é para presente, preciso até sexta" }), true),
        // isca para robôs: pessoas não veem este campo
        h("div", { class: "isca", "aria-hidden": "true" }, h("label", null, "Site", h("input", { name: "site", tabindex: "-1", autocomplete: "off" }))),
        erro));

    // dinheiro só faz sentido pagando na entrega
    const ajustarPagamento = () => {
      const din = form.elements.pagamento.value === "Dinheiro";
      const agora = form.querySelector('input[name=pagamento_quando][value=agora]');
      agora.disabled = din; if (din) form.querySelector('input[name=pagamento_quando][value=na_entrega]').checked = true;
    };
    form.addEventListener("change", (e) => { if (e.target.name === "pagamento") ajustarPagamento(); });
    // máscara simples do WhatsApp e do CEP
    form.elements.whatsapp.addEventListener("input", (e) => mascaraZap(e.target));
    form.elements.cep.addEventListener("input", (e) => {
      const d = e.target.value.replace(/\D/g, "").slice(0, 8);
      e.target.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
    });
    ajustarPagamento();

    const btn = h("button", { class: "btn btn-pri btn-cheio", type: "submit", form: "formPedido" }, "Finalizar pedido · " + brl(totalCarrinho()));
    form.addEventListener("submit", (e) => { e.preventDefault(); finalizar(form, btn, erro); });

    g.append(cabecaGaveta("Finalizar pedido", () => { passo = "itens"; renderGaveta(); }),
      h("div", { class: "corpo" }, barraPassos(2), form),
      h("footer", null,
        h("div", { class: "totais" }, h("div", { class: "l" }, h("span", null, "Total"), h("span", { class: "total" }, brl(totalCarrinho()))),
          h("small", null, "O pedido fica salvo na loja e abrimos o WhatsApp com tudo escrito.")), btn));
  }

  function lerForm(form) {
    const v = (n) => String((form.elements[n] && form.elements[n].value) || "").trim();
    const entrega = v("entrega_tipo") || "entrega_local";
    return {
      nome: v("nome"), whatsapp: v("whatsapp"), email: v("email"), entrega_tipo: entrega,
      endereco: {
        cep: v("cep"), logradouro: v("logradouro"), numero: v("numero"), complemento: v("complemento"),
        bairro: v("bairro"), cidade: v("cidade"), uf: v("uf").toUpperCase()
      },
      pagamento: v("pagamento"), pagamento_quando: v("pagamento_quando"), observacoes: v("observacoes"), site: v("site"),
      itens: carrinho.map((i) => ({ codigo: i.codigo, qtd: i.qtd, cor: i.cor, cor2: i.cor2, modelo: i.modelo }))
    };
  }

  /* validação no navegador (o banco valida de novo) */
  function validar(d) {
    if (d.nome.length < 2) return ["nome", "Escreva seu nome."];
    const zap = d.whatsapp.replace(/\D/g, "");
    if (zap.length < 10 || zap.length > 11) return ["whatsapp", "WhatsApp com DDD, ex: (85) 99999-9999."];
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return ["email", "Confira o e-mail."];
    {
      const e = d.endereco;
      if (d.entrega_tipo === "envio" && e.cep.replace(/\D/g, "").length !== 8) return ["cep", "CEP com 8 números."];
      if (!e.logradouro) return ["logradouro", "Escreva a rua."];
      if (!e.numero) return ["numero", "Escreva o número (ou s/n)."];
      if (!e.bairro) return ["bairro", "Escreva o bairro."];
      if (!e.cidade) return ["cidade", "Escreva a cidade."];
      if (!/^[A-Z]{2}$/.test(e.uf)) return ["uf", "UF com 2 letras, ex: CE."];
    }
    if (!d.pagamento) return ["pagamento", "Escolha a forma de pagamento."];
    if (!d.pagamento_quando) return ["pagamento_quando", "Escolha se vai pagar agora ou ao receber."];
    if (!d.itens.length) return [null, "Seu carrinho está vazio."];
    return null;
  }

  const ROTULO_ENTREGA = { entrega_local: "Entrega em Fortaleza", envio: "Envio pelos Correios" };
  const ROTULO_QUANDO = { agora: "pagar agora", na_entrega: "pagar ao receber" };
  function enderecoTexto(e) {
    if (!e || !e.logradouro) return "";
    return [e.logradouro + ", " + e.numero, e.complemento, e.bairro, e.cidade + " - " + e.uf, e.cep && "CEP " + e.cep].filter(Boolean).join(", ");
  }

  /* mensagem do WhatsApp: usa os preços que o banco devolveu */
  function mensagemZap(d, r) {
    const L = [];
    L.push(r.numero ? "Olá! Acabei de fazer o pedido nº " + r.numero + " no site da Nuvella." : "Olá! Quero fazer este pedido na Nuvella:");
    L.push("");
    L.push("Nome: " + d.nome);
    L.push("WhatsApp: " + d.whatsapp);
    L.push("");
    L.push("Produtos:");
    for (const i of r.itens) {
      const op = [i.cor && (i.cor2 ? i.cor + " com faixa " + i.cor2 : i.cor), i.modelo].filter(Boolean).join(", ");
      L.push("• " + i.qtd + "x " + i.produto + (op ? " (" + op + ")" : "") + " · " + brl(i.preco_unit) + " cada = " + brl(i.subtotal));
    }
    L.push("");
    L.push("Total: " + brl(r.total));
    L.push("Entrega: " + ROTULO_ENTREGA[d.entrega_tipo] + (enderecoTexto(d.endereco) ? " · " + enderecoTexto(d.endereco) : ""));
    L.push("Pagamento: " + d.pagamento + " · " + ROTULO_QUANDO[d.pagamento_quando]);
    if (d.pagamento === "Boleto") L.push("Por favor, me envie o boleto.");
    if (d.observacoes) L.push("Obs.: " + d.observacoes);
    return L.join("\n");
  }

  /* itens calculados no navegador (modo demonstração ou banco fora do ar) */
  function itensLocais() {
    return carrinho.map((i) => {
      const p = produtos.find((x) => x.codigo === i.codigo);
      const u = precoItem(i);
      return { produto: p.nome, cor: i.cor, cor2: i.cor2, modelo: i.modelo, qtd: i.qtd, preco_unit: u, subtotal: u * i.qtd };
    });
  }

  async function finalizar(form, btn, erro) {
    erro.hidden = true;
    const d = lerForm(form);
    const falha = validar(d);
    if (falha) {
      erro.textContent = falha[1]; erro.hidden = false;
      const el = falha[0] && form.elements[falha[0]];
      if (el && el.focus) el.focus(); else if (el && el[0]) el[0].focus();
      return;
    }
    btn.disabled = true; const rotulo = btn.textContent; btn.textContent = "Enviando pedido…";
    let r = null, offline = false;
    try {
      if (DEMO) {
        await new Promise((ok) => setTimeout(ok, 500));
        r = { numero: "DEMO-" + (1000 + Math.floor(Math.random() * 900)), total: totalCarrinho(), itens: itensLocais(), demo: true };
      } else {
        const { data, error } = await sb.rpc("criar_pedido_site", { dados: d });
        if (error) throw error;
        if (!data || !data.numero) throw new Error("Resposta vazia do servidor.");
        r = data;
      }
    } catch (e) {
      const msg = String((e && e.message) || "");
      // erro de regra (estoque, cor, limite): mostra para a cliente corrigir
      if (msg && !/fetch|network|Failed|Load failed|vazia/i.test(msg)) {
        erro.textContent = msg; erro.hidden = false; btn.disabled = false; btn.textContent = rotulo; return;
      }
      // sem internet ou banco fora: segue só pelo WhatsApp, sem perder a venda
      offline = true;
      r = { numero: null, total: totalCarrinho(), itens: itensLocais() };
    }
    // lembra os dados para a próxima compra (só neste aparelho)
    try {
      localStorage.setItem(CHAVE_CLIENTE, JSON.stringify({ nome: d.nome, whatsapp: d.whatsapp, email: d.email, entrega_tipo: d.entrega_tipo,
        pagamento: d.pagamento, pagamento_quando: d.pagamento_quando, endereco: d.endereco, ultimo_numero: r.numero && !r.demo ? String(r.numero) : null }));
    } catch { /* ignore */ }
    ultimoPedido = { d, r, offline };
    carrinho = []; salvarCarrinho();
    if (!DEMO && !offline) carregarEstoque();
    passo = "ok"; renderGaveta();
  }

  /* atualiza só o estoque depois de uma venda */
  async function carregarEstoque() {
    try {
      const { data } = await sb.from("produtos").select("codigo,estoque").eq("ativo", true);
      if (data) { for (const x of data) { const p = produtos.find((y) => y.codigo === x.codigo); if (p) p.estoque = Math.max(0, Number(x.estoque) || 0); } renderTudo(); }
    } catch { /* fica como está */ }
  }

  function renderOk(g) {
    const { d, r, offline } = ultimoPedido;
    const link = h("a", { class: "btn btn-pri btn-cheio", href: zapLink(mensagemZap(d, r)), target: "_blank", rel: "noopener" }, icone("zap"), offline ? "Enviar pedido pelo WhatsApp" : "Enviar no WhatsApp");
    const corpo = h("div", { class: "corpo" }, barraPassos(3),
      h("div", { class: "sucesso" },
        h("span", { class: "bola" }, icone("check")),
        offline
          ? [h("h2", { style: { fontSize: "1.6rem" } }, "Falta só um toque"), h("p", null, "Não conseguimos salvar na loja agora. Envie pelo WhatsApp que a gente registra para você.")]
          : [h("p", null, r.demo ? "Pedido de demonstração" : "Pedido recebido"), h("p", { class: "num" }, "nº " + r.numero),
             h("p", null, "Já está na nossa lista. Toque no botão abaixo para mandar o resumo no WhatsApp e combinar pagamento e entrega.")],
        h("div", { class: "resumo-env" },
          r.itens.map((i) => h("div", { class: "l", style: { display: "flex", justifyContent: "space-between", gap: "8px" } },
            h("span", null, i.qtd + "× " + i.produto), h("span", null, brl(i.subtotal)))),
          h("div", { style: { display: "flex", justifyContent: "space-between", fontWeight: 700, marginTop: "6px" } }, h("span", null, "Total"), h("span", null, brl(r.total))),
          h("small", { style: { color: "var(--tinta-2)" } }, ROTULO_ENTREGA[d.entrega_tipo] + " · " + d.pagamento + " · " + ROTULO_QUANDO[d.pagamento_quando]))),
        offline ? null : h("p", { style: { fontSize: ".88rem", color: "var(--tinta-2)" } }, "Acompanhe a produção em “Acompanhar pedido” com o nº " + r.numero + " e o seu WhatsApp."));
    g.append(cabecaGaveta("Pedido enviado"), corpo,
      h("footer", null, link,
        offline ? null : h("a", { class: "btn btn-sec btn-cheio", href: "#acompanhar", onclick: () => {
          passo = "itens"; dlgC.close(); $("#acNumero").value = String(r.numero).replace(/\D/g, "") || String(r.numero); $("#acZap").value = d.whatsapp;
          setTimeout(() => $("#formAcomp").requestSubmit(), 300);
        } }, "Acompanhar meu pedido"),
        h("button", { class: "btn btn-link", type: "button", onclick: () => { passo = "itens"; dlgC.close(); } }, "Continuar comprando")));
  }

  /* ---------- ligações da página ---------- */
  function ligarPagina() {
    const oi = zapLink("Olá! Vim pelo site da Nuvella e quero tirar uma dúvida.");
    for (const id of ["#canalZap", "#rodZap", "#zapFlutua", "#fimZap"]) { const el = $(id); if (el) el.href = oi; }
    const insta = "https://www.instagram.com/" + String(CFG.INSTAGRAM || "toquedemaetoucas").replace(/[^\w.]/g, "") + "/";
    $("#canalInsta").href = insta; $("#rodInsta").href = insta;
    $("#txtInsta").textContent = "@" + String(CFG.INSTAGRAM || "toquedemaetoucas").replace(/[^\w.]/g, "");
    const n = ZAP.replace(/^55/, "");
    $("#txtZap").textContent = n.length >= 10 ? "(" + n.slice(0, 2) + ") " + n.slice(2, n.length - 4) + "-" + n.slice(-4) : n;
    if (CFG.ENDERECO) $("#txtEndereco").textContent = CFG.ENDERECO;
    if (CFG.HORARIO) $("#txtHorario").textContent = CFG.HORARIO;
    $("#ano").textContent = String(new Date().getFullYear());

    const menu = $("#menu"), bm = $("#btnMenu");
    bm.addEventListener("click", () => { const ab = menu.classList.toggle("aberto"); bm.setAttribute("aria-expanded", String(ab)); });
    menu.addEventListener("click", (e) => { if (e.target.closest("a")) { menu.classList.remove("aberto"); bm.setAttribute("aria-expanded", "false"); } });

    let tb;
    $("#busca").addEventListener("input", (e) => { clearTimeout(tb); tb = setTimeout(() => { filtro.busca = e.target.value.slice(0, 60); renderLoja(); }, 150); });
    $("#ordem").addEventListener("change", (e) => { filtro.ordem = e.target.value; renderLoja(); });
    atualizarBolha();
  }

  ligarPagina();
  ligarOpiniao();
  ligarAcomp();
  rota();
  carregar();
})();
