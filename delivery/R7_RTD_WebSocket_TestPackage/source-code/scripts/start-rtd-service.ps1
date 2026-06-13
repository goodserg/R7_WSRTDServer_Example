param(
    [string]$HostName = "127.0.0.1",
    [Nullable[int]]$Port = $null,
    [Nullable[int]]$UpdateMs = $null,
    [Nullable[int]]$MaxVariables = $null,
    [string]$LogLevel = $null,
    [string]$ConfigPath = "config.rtd.json"
)

$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
$bundledNode = Join-Path $repoRoot "runtime\node.exe"
$nodeCommand = "node"

if (Test-Path -LiteralPath $bundledNode) {
    $nodeCommand = $bundledNode
}

Write-Host "Файл конфигурации: $ConfigPath"
Write-Host "Среда Node.js: $nodeCommand"
Write-Host ""

$argsList = @(".\src\server.js", "--config", $ConfigPath, "--host", $HostName)
if ($null -ne $Port) {
    $argsList += @("--port", $Port)
}
if ($null -ne $UpdateMs) {
    $argsList += @("--interval-ms", $UpdateMs)
}
if ($null -ne $MaxVariables) {
    $argsList += @("--max-variables", $MaxVariables)
}
if ($LogLevel) {
    $argsList += @("--log-level", $LogLevel)
}

& $nodeCommand @argsList
