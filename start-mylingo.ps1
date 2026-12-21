# MyLingoStar Mobile — запуск Expo (web + телефон) с подключением к API
# D:\Star Typing Web\backend (FastAPI, порт 8000).
# Скрипт ничего не меняет в D:\Star Typing Mobile, D:\Star_Typing и D:\Star Typing Web:
# он только запускает существующий бэкенд, если тот ещё не запущен, и Expo.
#
# Примеры:
#   powershell -ExecutionPolicy Bypass -File .\start-mylingo.ps1            # бэкенд + Expo, открыть в браузере
#   powershell -ExecutionPolicy Bypass -File .\start-mylingo.ps1 -NoBackend # только Expo (бэкенд уже запущен)
#   powershell -ExecutionPolicy Bypass -File .\start-mylingo.ps1 -Lan       # для телефона в той же Wi-Fi сети

param(
    [switch]$NoBackend,
    [switch]$Lan,
    [int]$Port = 5173
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$App         = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend     = if ($env:STW_BACKEND_DIR) { $env:STW_BACKEND_DIR } else { 'D:\Star Typing Web\backend' }
$DesktopRepo = if ($env:STAMINA_DESKTOP_DIR) { $env:STAMINA_DESKTOP_DIR } else { 'D:\Star_Typing' }
$ApiHealth   = 'http://127.0.0.1:8000/api/health'

function Test-Url([string]$Url) {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2
        return $r.StatusCode -eq 200
    } catch {
        return $false
    }
}

function Get-LanIp {
    $ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
        Sort-Object -Property InterfaceMetric |
        Select-Object -First 1 -ExpandProperty IPAddress
    if ($ip) { return $ip }
    return '127.0.0.1'
}

Write-Host '=== MyLingoStar Mobile ===' -ForegroundColor Cyan

# 1. .env с адресом API
$envFile = Join-Path $App '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
    $apiHost = if ($Lan) { Get-LanIp } else { '127.0.0.1' }
    Set-Content -LiteralPath $envFile -Value "EXPO_PUBLIC_API_URL=http://${apiHost}:8000" -Encoding ASCII
    Write-Host "Создан .env: EXPO_PUBLIC_API_URL=http://${apiHost}:8000" -ForegroundColor Yellow
}
Get-Content -LiteralPath $envFile | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
if ($Lan) {
    Write-Host "Для телефона в .env должен быть IP компьютера, например EXPO_PUBLIC_API_URL=http://$(Get-LanIp):8000" -ForegroundColor Yellow
}

# 2. Бэкенд (существующий FastAPI веб-проекта), данные десктопа — только чтение
if (-not $NoBackend) {
    if (Test-Url $ApiHealth) {
        Write-Host 'API уже запущен на порту 8000 — не дублирую.' -ForegroundColor DarkGray
    } elseif (Test-Path -LiteralPath (Join-Path $Backend 'app\main.py')) {
        $python = Join-Path $Backend '.venv\Scripts\python.exe'
        if (-not (Test-Path -LiteralPath $python)) { $python = 'python' }
        $apiHost = if ($Lan) { '0.0.0.0' } else { '127.0.0.1' }
        $cmd = "`$env:DEV_PILOTS='George Orwell'; $env:STAMINA_REPO_ROOT='$DesktopRepo'; " +
               "`$env:DESKTOP_DATA_DIR='$(Join-Path $env:APPDATA 'Stamina')'; " +
               "`$env:VOSK_MODEL_DIR='$(Join-Path $DesktopRepo 'models')'; " +
               "`$env:ENGLISH_DATA_DIR='$(Join-Path $DesktopRepo 'stamina\english\data')'; " +
               "& '$python' -m uvicorn app.main:app --host $apiHost --port 8000"
        Write-Host "Запускаю API: $Backend (порт 8000)..." -ForegroundColor Green
        Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoExit', '-Command', $cmd) -WorkingDirectory $Backend
        for ($i = 0; $i -lt 60; $i++) {
            if (Test-Url $ApiHealth) { break }
            Start-Sleep -Seconds 1
        }
        if (Test-Url $ApiHealth) { Write-Host 'API отвечает.' -ForegroundColor Green }
        else { Write-Host 'API пока не ответил — смотри окно uvicorn. Приложение откроется в офлайн-демо.' -ForegroundColor Yellow }
    } else {
        Write-Host "Не нашёл бэкенд: $Backend. Приложение откроется в офлайн-демо." -ForegroundColor Yellow
    }
}

# 3. Зависимости и Expo
if (-not (Test-Path -LiteralPath (Join-Path $App 'node_modules'))) {
    Write-Host 'Нет node_modules — выполняю npm ci...' -ForegroundColor Yellow
    & npm.cmd ci --prefix $App
}

Write-Host "Запускаю Expo на http://localhost:$Port (в терминале: w — браузер, QR-код — телефон с Expo Go)..." -ForegroundColor Green
Set-Location -LiteralPath $App
if ($Lan) {
    & npx.cmd expo start --port $Port --lan
} else {
    & npx.cmd expo start --port $Port --localhost
}
