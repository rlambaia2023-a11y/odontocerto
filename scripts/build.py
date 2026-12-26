import json, pathlib, sys, hashlib
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
html = (src / 'index.html').read_text()
css = (src / 'styles.css').read_text()
js = '\n'.join((src / f).read_text() for f in ['core.js', 'faceid.js', 'shell.js', 'pages-main.js', 'pages-record.js', 'pages-rx.js', 'pages-dental.js', 'pages-admin.js', 'pages-portal.js', 'pages-extra.js', 'pages-pdf.js', 'pages-auth.js', 'pages-weight.js', 'pages-prenatal.js', 'pages-guide.js', 'pages-places.js', 'pages-checkin.js', 'pages-receipts.js', 'pages-exams.js', 'pages-poscons.js', 'pages-contabil.js', 'pages-pastas.js', 'pages-online.js', 'pages-horarios.js', 'pages-suporte.js', 'pages-medicacoes.js', 'pages-auditoria.js', 'offline.js'])
js = js + '\nconst GAS_CODE = ' + json.dumps((root / 'google' / 'Codigo.gs').read_text()).replace('</', '<\\/') + ';\n'
out = html.replace('/*CSS*/', css).replace('/*JS*/', js)
dist = root / 'dist'; dist.mkdir(exist_ok=True)
(dist / 'index.html').write_text(out)
import base64
icons = root / 'src' / 'icons'
icon = (icons / 'icon.svg').read_text(encoding='utf-8')
pngs = {f.name: base64.b64encode(f.read_bytes()).decode() for f in sorted(icons.glob('*.png'))}
server = '''// PEPMH – servidor (Railway Function / Bun). Gerado por scripts/build.py — edite src/ e rode o build.
const HTML = %s;
const ICON = %s;
const PNGS = Object.fromEntries(Object.entries(%s).map(([k, v]) => [k, Uint8Array.from(atob(v), c => c.charCodeAt(0))]));
const SW = %s;
const URL_SB = Bun.env.SUPABASE_URL || "";
const KEY_SB = Bun.env.SUPABASE_KEY || "";
const page = HTML.replace('/*CONFIG*/{url:"",key:""}', JSON.stringify({ url: URL_SB, key: KEY_SB, suporte: !!(Bun.env.TEAMVIEWER_TOKEN && Bun.env.SUPORTE_ADMINS), master: !!Bun.env.SUPORTE_ADMINS }).replace(/</g, "\\\\u003c"));
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "frame-src 'self' blob:",
  "object-src 'self' blob:",
  "connect-src 'self' https://viacep.com.br https://brasilapi.com.br " + (URL_SB || ""),
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");
const sec = { "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Permissions-Policy": "camera=(), microphone=(), geolocation=()" };
const manifest = JSON.stringify({ name: "PEPMH", short_name: "PEPMH", start_url: "/", display: "standalone", background_color: "#f4f6f9", theme_color: "#0b57b3", lang: "pt-BR", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] });
const CANON = String(Bun.env.CANONICAL_HOST || "").trim().toLowerCase();
%s
medPrepararBase(); // pré-aquece a base da ANVISA na subida (anti-504); sem credencial, baixa em segundo plano
Bun.serve({
  port: Number(Bun.env.PORT || 3000),
  fetch(req) {
    const { pathname, search, host } = new URL(req.url);
    if (pathname === "/health") return new Response("ok");
    // domínio oficial: com CANONICAL_HOST definido no Railway (ex.: mhcuidar.com.br), qualquer outro endereço
    // (o *.up.railway.app antigo, o www) redireciona para ele mantendo o caminho; o navegador mantém o #/... da página
    if (CANON && host !== CANON) return new Response(null, { status: 301, headers: { Location: "https://" + CANON + pathname + search } });
    if (pathname.startsWith("/api/suporte/")) return suporte(req, pathname);
    if (pathname.startsWith("/api/medicacoes/")) return medicacoes(req, pathname);
    if (pathname === "/icon.svg") return new Response(ICON, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
    const png = PNGS[pathname.slice(1)];
    if (png) return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    if (pathname === "/sw.js") return new Response(SW, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" } });
    if (pathname === "/manifest.webmanifest") return new Response(manifest, { headers: { "Content-Type": "application/manifest+json" } });
    return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ...sec } });
  },
});
console.log("PEPMH no ar");
''' % (json.dumps(out, ensure_ascii=False), json.dumps(icon), json.dumps(pngs), json.dumps((src / 'sw.js').read_text(encoding='utf-8').replace('__VER__', hashlib.sha1(out.encode()).hexdigest()[:10])), (src / 'server-suporte.ts').read_text(encoding='utf-8') + '\n' + (src / 'server-medicacoes.ts').read_text(encoding='utf-8'))
(dist / 'index.tsx').write_text(server)
print('ok', len(out), 'bytes html;', len(server), 'bytes server')
for f in icons.iterdir():
    (dist / f.name).write_bytes(f.read_bytes())
