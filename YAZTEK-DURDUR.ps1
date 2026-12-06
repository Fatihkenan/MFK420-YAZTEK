[CmdletBinding()]
param()

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeRoot = Join-Path $ProjectRoot '.yaztek-launcher'
$StatePath = Join-Path $RuntimeRoot 'state.json'
$script:HadError = $false

function Write-Ok([string]$Message) { Write-Host ('[  OK  ] ' + $Message) -ForegroundColor Green }
function Write-Warn([string]$Message) { Write-Host ('[ UYARI] ' + $Message) -ForegroundColor Yellow }

function Stop-VerifiedProcessTree([int]$RootProcessId) {
    $queue = New-Object System.Collections.Generic.Queue[int]
    $descendants = New-Object System.Collections.Generic.List[int]
    $queue.Enqueue($RootProcessId)
    while ($queue.Count -gt 0) {
        $parentId = $queue.Dequeue()
        try {
            $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $parentId" -ErrorAction Stop)
        }
        catch {
            $children = @()
        }
        foreach ($child in $children) {
            $childId = [int]$child.ProcessId
            $descendants.Add($childId)
            $queue.Enqueue($childId)
        }
    }
    for ($index = $descendants.Count - 1; $index -ge 0; $index--) {
        Stop-Process -Id $descendants[$index] -Force -ErrorAction SilentlyContinue
    }
    Stop-Process -Id $RootProcessId -Force -ErrorAction Stop
}

function Stop-OwnedProcess($Entry) {
    $process = Get-Process -Id ([int]$Entry.Id) -ErrorAction SilentlyContinue
    if ($null -eq $process) {
        Write-Ok "$($Entry.Service) zaten kapali."
        return $true
    }
    try {
        $actualTicks = $process.StartTime.ToUniversalTime().Ticks
        $expectedTicks = [long]$Entry.StartTimeUtcTicks
        if ($process.ProcessName -ne [string]$Entry.Name -or ($expectedTicks -gt 0 -and $actualTicks -ne $expectedTicks)) {
            Write-Warn "$($Entry.Service) PID'si baska bir surece ait; guvenlik icin dokunulmadi."
            return $true
        }
        Stop-VerifiedProcessTree -RootProcessId $process.Id
        Write-Ok "$($Entry.Service) durduruldu."
        return $true
    }
    catch {
        Write-Warn "$($Entry.Service) durdurulurken hata olustu: $($_.Exception.Message)"
        return $false
    }
}

try {
    if (-not (Test-Path -LiteralPath $StatePath -PathType Leaf)) {
        Write-Warn 'Baslaticiya ait calisan surec kaydi bulunamadi. Mevcut servislere dokunulmadi.'
        exit 0
    }

    $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    $remaining = @()
    $orderedProcesses = @($state.Processes) | Sort-Object {
        if ($_.Service -eq 'Frontend') { 0 }
        elseif ($_.Service -eq 'Inference') { 1 }
        elseif ($_.Service -eq 'Backend') { 2 }
        else { 3 }
    }

    foreach ($entry in $orderedProcesses) {
        if (-not (Stop-OwnedProcess $entry)) {
            $remaining += $entry
            $script:HadError = $true
        }
    }

    $postgresStillOwned = $false
    $pgOwned = ($state.PSObject.Properties.Name -contains 'PostgreSqlStartedByLauncher') -and ($state.PostgreSqlStartedByLauncher -eq $true)
    if ($pgOwned) {
        $docker = Get-Command docker.exe -ErrorAction SilentlyContinue
        if ($null -ne $docker) {
            & $docker.Source stop yaztek-postgres *> $null
            if ($LASTEXITCODE -eq 0) {
                Write-Ok 'Baslatici tarafindan acilan yaztek-postgres durduruldu.'
            }
            else {
                Write-Warn 'yaztek-postgres durdurulamadi.'
                $postgresStillOwned = $true
                $script:HadError = $true
            }
        }
    }

    if ($remaining.Count -eq 0 -and -not $postgresStillOwned) {
        Remove-Item -LiteralPath $StatePath -Force
    }
    else {
        $state.Processes = $remaining
        $state.PostgreSqlStartedByLauncher = $postgresStillOwned
        $state | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $StatePath -Encoding UTF8
    }

    Write-Host ''
    Write-Host 'Durdurma tamamlandi.' -ForegroundColor Cyan
    if ($script:HadError) { exit 1 }
    exit 0
}
catch {
    Write-Host ('YAZTEK servisleri durdurulamadi: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
}