// Testa o token do TeamViewer lendo o .env (só leitura; não mostra o token). Uso: bun scripts/testar-teamviewer.ts
const token = (Bun.env.TEAMVIEWER_TOKEN || "").trim();
if (!token) { console.error("Preencha TEAMVIEWER_TOKEN no arquivo .env"); process.exit(1); }
let falhas = 0;
for (const [nome, path] of [["Grupos", "groups"], ["Pedidos de suporte", "sessions"]]) {
  const r = await fetch("https://webapi.teamviewer.com/api/v1/" + path, { headers: { Authorization: "Bearer " + token } });
  if (!r.ok) falhas++;
  console.log(nome + ":", r.ok ? "ok (" + ((await r.json() as any)[path]?.length ?? 0) + ")" : "ERRO " + r.status);
}
process.exit(falhas ? 1 : 0);
