// Página aberta (/p/:slug) com o conteúdo dentro do HTML (21/12/2026, velocidade): igual ao api/quiz.js, o servidor já entrega a página
// publicada e avisa o navegador da foto do topo (preload do LCP), então o app não precisa buscar no banco antes de desenhar.
// Sem a página (ou link de afiliado, que o app resolve sozinho) ou falha ao ler: entrega o index.html puro e o app busca como antes.
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "https://ucjyobemrxqfcoopkcgb.supabase.co";
const CHAVE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_Dk8OEOFtfB49sU2EYrUEEg_0-eUs64C";

export default async function handler(req, res) {
  const slug = String((req.query && req.query.slug) || "").toLowerCase().trim();
  try {
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    const buscar = () => fetch(`https://${host}/index.html`).then((r) => (r.ok ? r.text() : Promise.reject(new Error("index"))));
    const pagina = buscar().catch(() => buscar());
    let dados = "";
    let foto = "";
    if (/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) {
      try {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/landpage_publica`, {
          method: "POST", headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" }, body: JSON.stringify({ p_slug: slug }),
        });
        const p = r.ok ? await r.json() : null;
        if (p && p.config && Array.isArray(p.config.blocos) && p.config.blocos.length) {
          const json = JSON.stringify({ slug, dados: p }).replace(/</g, "\\u003c").replace(new RegExp("\\u2028", "g"), "\\u2028").replace(new RegExp("\\u2029", "g"), "\\u2029");
          if (json.length < 400000) dados = json;
          const img = p.config.blocos.find((b) => b && b.tipo === "imagem" && typeof b.url === "string");
          if (img && /^https:\/\/[^\s"'<>]+$/.test(img.url)) foto = img.url;
        }
      } catch { /* sem dados no servidor: o app busca depois */ }
    }
    let html = await pagina;
    html = html.replace("</head>", `<link rel="preconnect" href="${SUPABASE_URL}" crossorigin />\n<link rel="preconnect" href="https://pub-1e9d5d0c39e44e62b4bd76d5ce6048ac.r2.dev" crossorigin />\n</head>`);
    if (dados) html = html.replace("</head>", `<script>window.__lpPre=${dados};</script>\n</head>`);
    if (foto) html = html.replace("</head>", `<link rel="preload" as="image" href="${foto}" fetchpriority="high" />\n</head>`);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
    res.end(html);
  } catch {
    res.statusCode = 502; res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.end("Não consegui abrir a página agora. Tente de novo.");
  }
}
