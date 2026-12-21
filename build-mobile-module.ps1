# Build the MyLingoStar Mobile web bundle ("Mobile module") for Star Typing Web.
# Output: D:\Star Typing Web\frontend\public\mobile-module  (served as /mobile-module/
# by the Vite dev server :5174, by the production build / Docker + Caddy, and by
# the FastAPI backend :8000 which mounts the same folder).
# The normal start-mylingo.ps1 launch is not affected.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\build-mobile-module.ps1

param(
    [string]$Target = 'D:\Star Typing Web\frontend\public\mobile-module'
)

$ErrorActionPreference = 'Stop'

$App = Split-Path -Parent $MyInvocation.MyCommand.Path
$Out = Join-Path $App 'dist-module'
$BaseUrl = '/mobile-module'

Write-Host '=== MyLingoStar Mobile -> Mobile module for Star Typing Web ===' -ForegroundColor Cyan

if (-not (Test-Path -LiteralPath (Join-Path $App 'node_modules'))) {
    Write-Host 'node_modules missing - running npm ci...' -ForegroundColor Yellow
    & npm.cmd ci --prefix $App
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
}

if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Recurse -Force }

# Base URL /mobile-module (see app.config.js). API on the same origin: "/" makes
# requests go to /api/... of the current site (Vite proxies /api to :8000, Caddy too).
$savedBase = $env:MYLINGO_MODULE_BASE_URL
$savedApi = $env:EXPO_PUBLIC_API_URL
$savedCi = $env:CI
try {
    $env:MYLINGO_MODULE_BASE_URL = $BaseUrl
    $env:EXPO_PUBLIC_API_URL = '/'
    $env:CI = '1'
    Push-Location -LiteralPath $App
    try {
        & npx.cmd expo export --platform web --output-dir $Out
        if ($LASTEXITCODE -ne 0) { throw "expo export failed ($LASTEXITCODE)" }
    } finally {
        Pop-Location
    }
} finally {
    if ($null -eq $savedBase) { Remove-Item Env:MYLINGO_MODULE_BASE_URL -ErrorAction SilentlyContinue } else { $env:MYLINGO_MODULE_BASE_URL = $savedBase }
    if ($null -eq $savedApi) { Remove-Item Env:EXPO_PUBLIC_API_URL -ErrorAction SilentlyContinue } else { $env:EXPO_PUBLIC_API_URL = $savedApi }
    if ($null -eq $savedCi) { Remove-Item Env:CI -ErrorAction SilentlyContinue } else { $env:CI = $savedCi }
}

$index = Join-Path $Out 'index.html'
if (-not (Test-Path -LiteralPath $index)) { throw "Not found: $index" }
$html = Get-Content -LiteralPath $index -Raw -Encoding UTF8
if ($html -notmatch [regex]::Escape('src="' + $BaseUrl + '/_expo/')) {
    Write-Host $html
    throw "index.html does not use base path $BaseUrl - check app.config.js"
}

# Copy into Star Typing Web
if (Test-Path -LiteralPath $Target) { Remove-Item -LiteralPath $Target -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Target | Out-Null
Copy-Item -Path (Join-Path $Out '*') -Destination $Target -Recurse -Force
$files = Get-ChildItem -LiteralPath $Target -Recurse -File
'{0} files, {1:N2} MB -> {2}' -f $files.Count, (($files | Measure-Object Length -Sum).Sum / 1MB), $Target | Write-Host -ForegroundColor Green
Write-Host 'Done. Open Star Typing Web -> Languages -> Mobile module.' -ForegroundColor Green
