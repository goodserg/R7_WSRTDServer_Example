param(
    [string]$ConfigPath = "$env:APPDATA\R7\editor\R7RTD_settings.json",
    [string]$HostName = "127.0.0.1",
    [int]$Port = 8765,
    [int]$ReadTimeMs = 2000
)

$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$configDir = Split-Path -Parent $ConfigPath
if (-not (Test-Path -LiteralPath $configDir)) {
    New-Item -ItemType Directory -Force -Path $configDir | Out-Null
    Write-Host "Создана папка настроек Р7: $configDir"
}

$backupPath = $null
if (Test-Path -LiteralPath $ConfigPath) {
    $backupPath = "$ConfigPath.bak-direct-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Copy-Item -LiteralPath $ConfigPath -Destination $backupPath
    $settings = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
} else {
    Write-Host "Файл настроек Р7 не найден, будет создан новый: $ConfigPath"
    $settings = [PSCustomObject]@{
        RTDserverHost = $HostName
        RTDserverPort = $Port
        ReadTime_ms = $ReadTimeMs
        listenHost = $HostName
        listenPort = $Port
        logLevel = "info"
        useJSONtoRTD = $false
    }
}
$settings.RTDserverHost = $HostName
$settings.RTDserverPort = $Port
$settings.ReadTime_ms = $ReadTimeMs
$settings.listenHost = $HostName
$settings.listenPort = $Port

$settings |
    ConvertTo-Json -Compress |
    Set-Content -LiteralPath $ConfigPath -Encoding UTF8

Write-Host "Настройки Р7 обновлены: $ConfigPath"
Write-Host "Адрес тестового WebSocket-сервиса: ws://$HostName`:$Port"
if ($backupPath) {
    Write-Host "Резервная копия старых настроек: $backupPath"
} else {
    Write-Host "Резервная копия не создавалась, потому что старого файла настроек не было."
}
