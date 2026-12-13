# Chạy DSS chọn nhà cung cấp pin bằng một lệnh:  powershell -ExecutionPolicy Bypass -File app\run.ps1
# Tham số:  -Test   chạy toàn bộ kiểm thử (pytest + Playwright) rồi thoát
#           -Port   cổng web (mặc định 8000)
param([switch]$Test, [int]$Port = 8000)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$venv = Join-Path $root '.venv'
$py = Join-Path $venv 'Scripts\python.exe'

Write-Host '== 1/3 Chuẩn bị Python ==' -ForegroundColor Cyan
if (-not (Test-Path $py)) {
    python -m venv $venv
    if (-not $?) { throw 'Không tạo được môi trường Python. Cần cài Python 3.11 trở lên.' }
}
& $py -m pip install -q -r (Join-Path $root 'backend\requirements.txt')

Write-Host '== 2/3 Chuẩn bị giao diện ==' -ForegroundColor Cyan
$fe = Join-Path $root 'frontend'
if (-not (Test-Path (Join-Path $fe 'node_modules'))) { Push-Location $fe; npm install; Pop-Location }
if ($Test -or -not (Test-Path (Join-Path $fe 'dist\index.html'))) { Push-Location $fe; npm run build; Pop-Location }

if ($Test) {
    Write-Host '== Kiểm thử backend (pytest) ==' -ForegroundColor Cyan
    Push-Location (Join-Path $root 'backend'); & $py -m pytest -q; $code = $LASTEXITCODE; Pop-Location
    if ($code -ne 0) { exit $code }
    Write-Host '== Kiểm thử giao diện (Playwright) ==' -ForegroundColor Cyan
    $e2e = Join-Path $root 'e2e'
    Push-Location $e2e
    if (-not (Test-Path 'node_modules')) { npm install }
    npx playwright install chromium
    npx playwright test
    $code = $LASTEXITCODE
    Pop-Location
    exit $code
}

Write-Host "== 3/3 Khởi động tại http://127.0.0.1:$Port ==" -ForegroundColor Green
Write-Host 'Nhấn Ctrl+C để dừng.'
Start-Job -ScriptBlock { param($u) Start-Sleep 3; Start-Process $u } -ArgumentList "http://127.0.0.1:$Port" | Out-Null
Push-Location (Join-Path $root 'backend')
try { & $py -m uvicorn dss.api:app --host 127.0.0.1 --port $Port }
finally { Pop-Location }
