// =====================================================================
// google-oauth — conecta a conta Google da Toque de Mãe ao painel.
//
//  1) O painel (logado como admin) chama POST {acao:"iniciar"}
//     e recebe o link de autorização do Google.
//  2) O Google devolve a pessoa para esta mesma função com ?code=&state=
//     Aqui o código vira um refresh_token, que fica guardado na tabela
//     google_conexao (só o servidor lê). Depois volta para o painel.
//
//  Publicar SEM verificação de JWT (o Google não manda token de login):
//    supabase functions deploy google-oauth --no-verify-jwt
//  A etapa 1 confere o login manualmente; a etapa 2 confere o "state".
// =====================================================================
import {
  admin, cors, json, ErroHttp, usuarioDaRequisicao, exigirAdmin,
  SUPABASE_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PAINEL_URL,
} from "../_shared/comum.ts";

const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/google-oauth`;
// Conta Google da loja. Se estiver preenchida (segredo GOOGLE_CONTA), só essa
// conta é aceita: qualquer outra é recusada e o acesso dela é revogado na hora.
const CONTA_PERMITIDA = (Deno.env.get("GOOGLE_CONTA") ?? "").trim().toLowerCase();
// Permissões mínimas: só eventos da agenda e só arquivos criados pelo painel no Drive
const ESCOPOS = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

function voltarAoPainel(resultado: "ok" | "erro" | "conta"): Response {
  const destino = PAINEL_URL ? `${PAINEL_URL.replace(/#.*$/, "")}#agenda?google=${resultado}` : "about:blank";
  return new Response(null, { status: 302, headers: { Location: destino } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const url = new URL(req.url);

  // ---------- Etapa 2: retorno do Google ----------
  if (req.method === "GET" && (url.searchParams.has("code") || url.searchParams.has("error"))) {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state") ?? "";
    if (!code || !/^[a-f0-9]{64}$/.test(state)) return voltarAoPainel("erro");

    // o state precisa existir, ter menos de 15 min e é apagado ao usar (uso único)
    const { data: est } = await admin.from("oauth_estados").delete().eq("state", state).select().maybeSingle();
    if (!est || Date.now() - new Date(est.criado_em).getTime() > 15 * 60 * 1000) {
      return voltarAoPainel("erro");
    }

    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });
    const tok = await r.json();
    if (!r.ok || !tok.refresh_token) {
      console.error("OAuth Google falhou", r.status, tok.error);
      return voltarAoPainel("erro");
    }

    // e-mail da conta conectada, só para mostrar no painel
    let email: string | null = null;
    try {
      const u = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tok.access_token}` },
      }).then((x) => x.json());
      email = typeof u.email === "string" ? u.email : null;
    } catch { /* sem e-mail, segue */ }

    if (CONTA_PERMITIDA && (email ?? "").toLowerCase() !== CONTA_PERMITIDA) {
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: tok.refresh_token }),
      }).catch(() => {});
      return voltarAoPainel("conta");
    }

    const { error } = await admin.from("google_conexao").upsert({
      id: 1,
      email,
      refresh_token: tok.refresh_token,
      calendar_id: "primary",
      conectado_em: new Date().toISOString(),
    });
    if (error) { console.error(error); return voltarAoPainel("erro"); }
    return voltarAoPainel("ok");
  }

  // ---------- Etapa 1: painel pede o link de autorização ----------
  try {
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      throw new ErroHttp(500, "Faltam os segredos GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no Supabase.");
    }
    const usuario = await usuarioDaRequisicao(req);
    exigirAdmin(usuario);

    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const state = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

    // limpa estados velhos e grava o novo
    await admin.from("oauth_estados").delete().lt("criado_em", new Date(Date.now() - 3600_000).toISOString());
    await admin.from("oauth_estados").insert({ state, user_id: usuario.id });

    const link = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    link.search = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: ESCOPOS,
      access_type: "offline",
      prompt: "consent",          // garante que o Google mande o refresh_token
      include_granted_scopes: "true",
      state,
      ...(CONTA_PERMITIDA ? { login_hint: CONTA_PERMITIDA } : {}), // já sugere a conta da loja
    }).toString();
    return json({ url: link.toString() });
  } catch (e) {
    const status = e instanceof ErroHttp ? e.status : 500;
    if (status === 500) console.error(e);
    return json({ erro: e instanceof ErroHttp ? e.message : "Erro inesperado no servidor." }, status);
  }
});
