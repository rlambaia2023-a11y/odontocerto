# Grava no .env o token do TeamViewer que esta na area de transferencia e testa a API. Nao mostra o token.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $raiz '.env'
$token = ([string](Get-Clipboard -Raw)).Trim()
if ($token -notmatch '^\d+-[A-Za-z0-9_-]{10,}$') { Write-Host 'A area de transferencia nao tem um token do TeamViewer. Copie o token e rode de novo.'; exit 1 }
$linhas = @(Get-Content $envFile -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch '^TEAMVIEWER_TOKEN=' })
[IO.File]::WriteAllLines($envFile, [string[]](@("TEAMVIEWER_TOKEN=$token") + $linhas))
Set-Clipboard -Value ' '
Write-Host 'Token salvo no .env. Testando...'
Push-Location $raiz
try { bun scripts/testar-teamviewer.ts } finally { Pop-Location }
