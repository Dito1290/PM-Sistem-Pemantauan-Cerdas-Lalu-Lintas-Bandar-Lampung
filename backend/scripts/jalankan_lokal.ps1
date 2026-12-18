<#
Menyalakan CitySight di laptop (Windows): API, worker, ingest, beat, dan frontend,
masing-masing di jendela PowerShell sendiri supaya log-nya bisa dibaca terpisah.

    powershell -ExecutionPolicy Bypass -File backend\scripts\jalankan_lokal.ps1
    powershell -ExecutionPolicy Bypass -File backend\scripts\jalankan_lokal.ps1 -TanpaFrontend
    powershell -ExecutionPolicy Bypass -File backend\scripts\jalankan_lokal.ps1 -Berhenti

Syarat: Redis dan PostgreSQL sudah menyala, backend\.env sudah ada, dan
backend\.venv serta frontend\node_modules sudah terpasang.
Mematikan: Ctrl+C atau tutup tiap jendela, atau jalankan lagi dengan -Berhenti.
#>
param(
    [switch]$TanpaFrontend,
    [switch]$Berhenti
)

$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
$repo = Split-Path -Parent $backend
$frontend = Join-Path $repo 'frontend'
$venv = Join-Path $backend '.venv\Scripts'

if ($Berhenti) {
    # Only the processes this script starts (not, say, VS Code's Python or Node helpers that
    # also mention the repo). Whole trees, so ingest's ffmpeg children go too.
    $mine = Get-CimInstance Win32_Process | Where-Object {
        $_.CommandLine -and $_.CommandLine.Contains($repo) -and (
            ($_.Name -in 'python.exe', 'celery.exe', 'flask.exe' -and $_.CommandLine -match 'wsgi|celery_worker') -or
            ($_.Name -eq 'node.exe' -and $_.CommandLine -match 'vite'))
    }
    foreach ($p in $mine) {
        # A child may already be gone with its parent's tree.
        if (-not (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue)) { continue }
        $cmd = $p.CommandLine
        Write-Host ("  {0} {1}: {2}" -f $p.ProcessId, $p.Name, $cmd.Substring(0, [Math]::Min(100, $cmd.Length)))
        $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.ProcessId)")  # e.g. ingest's ffmpeg
        try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch {}
        foreach ($c in $children) {
            try { Stop-Process -Id $c.ProcessId -Force -ErrorAction Stop } catch {}
        }
    }
    Write-Host "Dihentikan: $(@($mine).Count) proses CitySight."
    exit 0
}

function Test-Port([int]$port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $wait = $client.BeginConnect('127.0.0.1', $port, $null, $null)
        return $wait.AsyncWaitHandle.WaitOne(1000) -and $client.Connected
    } catch { return $false } finally { $client.Close() }
}

$masalah = @()
if (-not (Test-Path (Join-Path $venv 'python.exe'))) { $masalah += "backend\.venv belum dibuat" }
if (-not (Test-Path (Join-Path $backend '.env'))) { $masalah += "backend\.env belum ada (salin dari .env.example)" }
if (-not (Test-Port 6379)) { $masalah += "Redis tidak menjawab di port 6379" }
if (-not (Test-Port 5432)) { $masalah += "PostgreSQL tidak menjawab di port 5432" }
if (-not $TanpaFrontend -and -not (Test-Path (Join-Path $frontend 'node_modules'))) {
    $masalah += "frontend\node_modules belum ada (jalankan npm install di folder frontend)"
}
if (Test-Port 5000) { $masalah += "port 5000 sudah dipakai (API lama masih jalan? coba -Berhenti)" }
if ($masalah.Count) {
    Write-Host "Belum bisa dijalankan:" -ForegroundColor Red
    $masalah | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    exit 1
}

Write-Host "Menerapkan migrasi basis data..."
Push-Location $backend
try {
    & (Join-Path $venv 'flask.exe') --app wsgi db upgrade
    if ($LASTEXITCODE -ne 0) { throw "flask db upgrade gagal (kode $LASTEXITCODE)" }
} finally { Pop-Location }

function Start-Jendela([string]$judul, [string]$folder, [string]$perintah) {
    $isi = "`$Host.UI.RawUI.WindowTitle = 'CitySight - $judul'; Set-Location '$folder'; $perintah"
    Start-Process powershell -ArgumentList '-NoExit', '-NoProfile', '-Command', $isi | Out-Null
    Write-Host "  $judul"
}

Write-Host "Membuka jendela:"
Start-Jendela 'API :5000' $backend "& '$venv\flask.exe' --app wsgi run --port 5000 --with-threads"
Start-Jendela 'Worker' $backend "& '$venv\celery.exe' -A celery_worker.celery worker -Q detection,stats --pool=threads --concurrency 3 -l info"
Start-Jendela 'Beat' $backend "& '$venv\celery.exe' -A celery_worker.celery beat -l info"
# Ingest last, so the worker has a head start loading the model.
Start-Sleep -Seconds 5
Start-Jendela 'Ingest' $backend "& '$venv\flask.exe' --app wsgi ingest run"
if (-not $TanpaFrontend) {
    Start-Jendela 'Frontend :5173' $frontend "npm run dev"
}

Write-Host ""
Write-Host "Selesai. Worker butuh 10-30 detik memuat YOLO (tunggu tulisan 'ready.' di jendela Worker)."
if (-not $TanpaFrontend) { Write-Host "Dashboard: http://localhost:5173" }
Write-Host "Mematikan semuanya: jalankan skrip ini lagi dengan -Berhenti."
