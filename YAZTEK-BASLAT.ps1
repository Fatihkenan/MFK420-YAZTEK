[CmdletBinding()]
param(
    [switch]$ValidateOnly,
    [switch]$SkipBrowser
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeRoot = Join-Path $ProjectRoot '.yaztek-launcher'
$LogRoot = Join-Path $RuntimeRoot 'logs'
$StatePath = Join-Path $RuntimeRoot 'state.json'
$BackendRoot = Join-Path $ProjectRoot 'Backend'
$InferenceDir = Join-Path $ProjectRoot 'inference'
$InferencePython = Join-Path $InferenceDir '.venv\Scripts\python.exe'
$FrontendDir = Join-Path $ProjectRoot 'frontend'
$FrontendPackage = Join-Path $FrontendDir 'package.json'
$script:State = $null

function Write-Step([string]$Message) { Write-Host ('[YAZTEK] ' + $Message) -ForegroundColor Cyan }
function Write-Ok([string]$Message) { Write-Host ('[  OK  ] ' + $Message) -ForegroundColor Green }
function Write-Warn([string]$Message) { Write-Host ('[ UYARI] ' + $Message) -ForegroundColor Yellow }
function Fail([string]$Message) { throw $Message }

function Require-File([string]$Path, [string]$Description) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { Fail "$Description bulunamadi: $Path" }
}

function Require-Command([string]$Name, [string]$InstallHint) {
    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if ($null -eq $command) { Fail "$Name bulunamadi. $InstallHint" }
    return $command.Source
}

function Find-BackendProject {
    if (-not (Test-Path -LiteralPath $BackendRoot -PathType Container)) {
        Fail "Backend klasoru bulunamadi: $BackendRoot"
    }
    $all = @(Get-ChildItem -Path $BackendRoot -Filter '*.csproj' -Recurse -File)
    if ($all.Count -eq 0) {
        Fail "Backend klasorunde .csproj dosyasi bulunamadi: $BackendRoot"
    }
    $api = $all | Where-Object { $_.Name -match 'API' } | Select-Object -First 1
    if ($null -ne $api) { return $api.FullName }
    return $all[0].FullName
}

function New-EmptyState {
    return [pscustomobject]@{
        Version = 2
        StartedAtUtc = [DateTime]::UtcNow.ToString('o')
        PostgreSqlStartedByLauncher = $false
        Processes = @()
    }
}

function Load-State {
    if (-not (Test-Path -LiteralPath $StatePath -PathType Leaf)) { return New-EmptyState }
    try {
        $loaded = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
        if (-not ($loaded.PSObject.Properties.Name -contains 'Processes') -or $null -eq $loaded.Processes) {
            $loaded | Add-Member -NotePropertyName Processes -NotePropertyValue @() -Force
        }
        if (-not ($loaded.PSObject.Properties.Name -contains 'PostgreSqlStartedByLauncher')) {
            $loaded | Add-Member -NotePropertyName PostgreSqlStartedByLauncher -NotePropertyValue $false -Force
        }
        return $loaded
    }
    catch {
        Write-Warn 'Onceki durum dosyasi okunamadi; yeni durum dosyasi olusturulacak.'
        return New-EmptyState
    }
}

function Save-State {
    if (-not (Test-Path -LiteralPath $RuntimeRoot)) { New-Item -ItemType Directory -Path $RuntimeRoot -Force | Out-Null }
    $script:State | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $StatePath -Encoding UTF8
}

function Add-OwnedProcess([string]$Service, [System.Diagnostics.Process]$Process) {
    $startTicks = 0L
    try { $startTicks = $Process.StartTime.ToUniversalTime().Ticks } catch {}
    $entry = [pscustomobject]@{
        Service = $Service
        Id = $Process.Id
        Name = $Process.ProcessName
        StartTimeUtcTicks = $startTicks
    }
    $script:State.Processes = @($script:State.Processes | Where-Object { $_.Service -ne $Service }) + $entry
    Save-State
}

function Start-OwnedProcess {
    param(
        [string]$Service,
        [string]$FilePath,
        [string[]]$ArgumentList,
        [string]$WorkingDirectory,
        [hashtable]$Environment = @{}
    )
    $savedEnvironment = @{}
    foreach ($key in $Environment.Keys) {
        $savedEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
        [Environment]::SetEnvironmentVariable($key, [string]$Environment[$key], 'Process')
    }
    $safeName = $Service.ToLowerInvariant() -replace '[^a-z0-9-]', '-'
    $stdout = Join-Path $LogRoot ($safeName + '.out.log')
    $stderr = Join-Path $LogRoot ($safeName + '.err.log')
    try {
        $process = Start-Process `
            -FilePath $FilePath `
            -ArgumentList $ArgumentList `
            -WorkingDirectory $WorkingDirectory `
            -WindowStyle Hidden `
            -RedirectStandardOutput $stdout `
            -RedirectStandardError $stderr `
            -PassThru
    }
    finally {
        foreach ($key in $Environment.Keys) {
            [Environment]::SetEnvironmentVariable($key, $savedEnvironment[$key], 'Process')
        }
    }
    Add-OwnedProcess -Service $Service -Process $process
    return $process
}

function Test-TcpPort([string]$HostName, [int]$Port, [int]$TimeoutMilliseconds = 800) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $result = $client.BeginConnect($HostName, $Port, $null, $null)
        if (-not $result.AsyncWaitHandle.WaitOne($TimeoutMilliseconds, $false)) { return $false }
        $client.EndConnect($result)
        return $true
    }
    catch { return $false }
    finally { $client.Dispose() }
}

function Test-HttpOk([string]$Uri, [int]$TimeoutSeconds = 3) {
    try {
        $response = Invoke-WebRequest -Uri $Uri -Method Get -TimeoutSec $TimeoutSeconds -UseBasicParsing
        return ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300)
    }
    catch { return $false }
}

function Get-Json([string]$Uri, [int]$TimeoutSeconds = 4) {
    try { return Invoke-RestMethod -Uri $Uri -Method Get -TimeoutSec $TimeoutSeconds -UseBasicParsing }
    catch { return $null }
}

function Wait-ForCondition {
    param(
        [scriptblock]$Condition,
        [int]$TimeoutSeconds,
        [string]$Description,
        [System.Diagnostics.Process]$Process = $null
    )
    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    while ([DateTime]::UtcNow -lt $deadline) {
        if (& $Condition) { return }
        if ($null -ne $Process) {
            $Process.Refresh()
            if ($Process.HasExited) {
                Fail "$Description hazir olmadan kapandi (cikis kodu: $($Process.ExitCode)). Loglara bakin: $LogRoot"
            }
        }
        Start-Sleep -Seconds 2
    }
    Fail "$Description $TimeoutSeconds saniye icinde hazir olmadi. Loglara bakin: $LogRoot"
}

function Ensure-PostgreSql {
    Write-Step 'PostgreSQL kontrol ediliyor (port 5432)...'
    if (Test-TcpPort '127.0.0.1' 5432) {
        Write-Ok 'PostgreSQL 5432 portunda hazir.'
        return
    }

    # Eger Docker uzerinde yaztek-postgres container'i varsa baslatmayi dene
    $docker = Get-Command 'docker.exe' -ErrorAction SilentlyContinue
    if ($null -ne $docker) {
        $status = (& $docker.Source inspect --format '{{.State.Status}}' yaztek-postgres 2>$null) -join ''
        if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($status) -and $status.Trim() -ne 'running') {
            Write-Step "yaztek-postgres Docker container'i baslatiliyor..."
            & $docker.Source start yaztek-postgres *> $null
            if ($LASTEXITCODE -eq 0) {
                $script:State.PostgreSqlStartedByLauncher = $true
                Save-State
                Wait-ForCondition -Condition { Test-TcpPort '127.0.0.1' 5432 } -TimeoutSeconds 45 -Description 'PostgreSQL'
                Write-Ok 'yaztek-postgres baslatildi ve 5432 portunda hazir.'
                return
            }
        }
    }

    Fail 'PostgreSQL 5432 portunda calismiyor. Yerel PostgreSQL servisini veya Docker containerini baslatip tekrar deneyin.'
}

function Test-InferenceReady {
    $health = Get-Json 'http://127.0.0.1:8000/health' 4
    if ($null -ne $health) {
        if ($health.PSObject.Properties.Name -contains 'ready') {
            return ($health.ready -eq $true)
        }
        return $true
    }
    return (Test-HttpOk 'http://127.0.0.1:8000/docs' 3)
}

function Ensure-Inference {
    Write-Step 'Python AI ses analizi servisi kontrol ediliyor (port 8000)...'
    if (Test-InferenceReady) {
        Write-Ok 'Python AI servisi zaten 8000 portunda hazir.'
        return
    }
    if (Test-TcpPort '127.0.0.1' 8000) {
        Fail '8000 portu kullanimda ancak Python AI servisinden yanit alinamadi. Portu kullanan uygulamayi kontrol edin.'
    }

    $environment = @{
        'PYTHONUNBUFFERED' = '1'
        'YAZTEK_TEMP_DIR' = (Join-Path $InferenceDir '.runtime-temp')
    }
    Write-Step 'Python AI servisi baslatiliyor (ilk acilista model yuklenmesi 10-30 sn surebilir)...'
    $process = Start-OwnedProcess `
        -Service 'Inference' `
        -FilePath $InferencePython `
        -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000') `
        -WorkingDirectory $InferenceDir `
        -Environment $environment

    Wait-ForCondition -Condition { Test-InferenceReady } -TimeoutSeconds 180 -Description 'Python AI servisi (8000)' -Process $process
    Write-Ok 'Python AI servisi http://127.0.0.1:8000 adresinde hazir.'
}

function Test-BackendReady {
    return (Test-HttpOk 'http://127.0.0.1:5020/api/ReadingTexts' 3) -or (Test-HttpOk 'http://127.0.0.1:5020/api/Students' 3)
}

function Ensure-Backend([string]$DotnetExe, [string]$BackendProject) {
    Write-Step 'ASP.NET Core backend kontrol ediliyor (port 5020)...'
    if (Test-BackendReady) {
        Write-Ok 'Backend zaten 5020 portunda hazir.'
        return
    }
    if (Test-TcpPort '127.0.0.1' 5020) {
        Fail '5020 portu kullanimda ancak YAZTEK API yanit vermiyor. Portu kullanan uygulamayi kontrol edin.'
    }

    $backendProjectDir = Split-Path -Parent $BackendProject
    $environment = @{
        'ASPNETCORE_ENVIRONMENT' = 'Development'
    }
    Write-Step 'ASP.NET Core backend baslatiliyor...'
    $process = Start-OwnedProcess `
        -Service 'Backend' `
        -FilePath $DotnetExe `
        -ArgumentList @('run', '--project', $BackendProject, '--no-launch-profile', '--urls', 'http://localhost:5020') `
        -WorkingDirectory $backendProjectDir `
        -Environment $environment

    Wait-ForCondition -Condition { Test-BackendReady } -TimeoutSeconds 120 -Description 'ASP.NET Core backend (5020)' -Process $process
    Write-Ok 'Backend http://localhost:5020 adresinde hazir.'
}

function Test-YaztekFrontend {
    foreach ($url in @('http://localhost:5173', 'http://127.0.0.1:5173')) {
        try {
            $response = Invoke-WebRequest -Uri $url -TimeoutSec 3 -UseBasicParsing
            if ($response.StatusCode -eq 200 -and $response.Content -match 'YAZTEK') { return $true }
        }
        catch {}
    }
    return $false
}

function Ensure-Frontend([string]$NpmCommand) {
    Write-Step 'React frontend kontrol ediliyor (port 5173)...'
    if (Test-YaztekFrontend) {
        Write-Ok 'Frontend zaten http://localhost:5173 adresinde hazir.'
        return
    }
    if (Test-TcpPort '127.0.0.1' 5173) {
        Fail '5173 portu kullanimda ancak YAZTEK frontend yanit vermiyor. Portu kullanan uygulamayi kontrol edin.'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $FrontendDir 'node_modules') -PathType Container)) {
        Fail "Frontend bagimliliklari eksik. Once frontend klasorunde 'npm install' calistirin."
    }

    Write-Step 'React frontend baslatiliyor...'
    $process = Start-OwnedProcess `
        -Service 'Frontend' `
        -FilePath $NpmCommand `
        -ArgumentList @('run', 'dev', '--', '--port', '5173', '--strictPort') `
        -WorkingDirectory $FrontendDir

    Wait-ForCondition -Condition { Test-YaztekFrontend } -TimeoutSeconds 60 -Description 'React frontend (5173)' -Process $process
    Write-Ok 'Frontend http://localhost:5173 adresinde hazir.'
}

try {
    $BackendProject = Find-BackendProject
    Require-File $InferencePython 'Python sanal ortami'
    Require-File $FrontendPackage 'Frontend package.json'

    if (-not (Test-Path -LiteralPath $RuntimeRoot)) { New-Item -ItemType Directory -Path $RuntimeRoot -Force | Out-Null }
    if (-not (Test-Path -LiteralPath $LogRoot)) { New-Item -ItemType Directory -Path $LogRoot -Force | Out-Null }

    $script:State = Load-State
    $dotnet = Require-Command 'dotnet.exe' '.NET SDK kurulumunu kontrol edin.'
    $npm = Require-Command 'npm.cmd' 'Node.js ve npm kurulumunu kontrol edin.'

    if ($ValidateOnly) {
        Write-Ok "Backend projesi bulundu: $BackendProject"
        Write-Ok 'Python, dotnet ve npm calistiricilari hazir.'
        if (Test-TcpPort '127.0.0.1' 5432) { Write-Ok 'PostgreSQL (5432) erisilebilir.' } else { Write-Warn 'PostgreSQL (5432) su an kapali.' }
        exit 0
    }

    Ensure-PostgreSql
    Ensure-Inference
    Ensure-Backend -DotnetExe $dotnet -BackendProject $BackendProject
    Ensure-Frontend -NpmCommand $npm

    if (-not $SkipBrowser) {
        Start-Process 'http://localhost:5173' | Out-Null
        Write-Ok 'YAZTEK varsayilan tarayicida acildi (http://localhost:5173).'
    }

    Write-Host ''
    Write-Host 'Tum YAZTEK servisleri hazir! (AI: 8000 | API: 5020 | UI: 5173)' -ForegroundColor Green
    Write-Host "Durdurmak icin YAZTEK-DURDUR.bat dosyasina cift tiklayin. Loglar: $LogRoot"
    exit 0
}
catch {
    Write-Host ''
    Write-Host ('YAZTEK baslatilamadi: ' + $_.Exception.Message) -ForegroundColor Red
    Write-Host 'Baslaticinin actigi servisleri kapatmak icin YAZTEK-DURDUR.bat kullanabilirsiniz.'
    exit 1
}