param(
    [Parameter(Mandatory = $true)]
    [string]$NodeArchivePath,
    [string]$PythonPath = "python",
    [string]$VersionDate = "2026-09-01-r4"
)

$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
$env:PYTHONIOENCODING = "utf-8"

$repoRoot = Split-Path -Parent $PSScriptRoot
$deliveryRoot = Join-Path $repoRoot "delivery"
$stageRoot = Join-Path $deliveryRoot "R7_RTD_WebSocket_TestPackage_Linux_x64"
$serviceRoot = Join-Path $stageRoot "service"
$sourceRoot = Join-Path $stageRoot "source-code"
$tempRoot = Join-Path $env:TEMP "r7-rtd-linux-package-build"
$archivePath = Join-Path $deliveryRoot "R7_RTD_WebSocket_TestPackage_Linux_x64_Offline_Source_$VersionDate.zip"

$nodeArchive = Resolve-Path -LiteralPath $NodeArchivePath
$testWorkbook = Join-Path $repoRoot "r7-rtd-test-1000x100.xlsx"
$userGuide = Join-Path $deliveryRoot "R7_RTD_WebSocket_Test_User_Guide_Linux.docx"
$developerGuide = Join-Path $deliveryRoot "R7_RTD_WebSocket_Developer_Guide_Linux.docx"

foreach ($required in @($testWorkbook, $userGuide, $developerGuide)) {
    if (-not (Test-Path -LiteralPath $required)) {
        throw "Не найден обязательный файл: $required"
    }
}

if (Test-Path -LiteralPath $stageRoot) {
    Remove-Item -LiteralPath $stageRoot -Recurse -Force
}
if (Test-Path -LiteralPath $tempRoot) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force
}

New-Item -ItemType Directory -Force -Path $serviceRoot, $sourceRoot, $tempRoot | Out-Null

tar.exe -xf $nodeArchive -C $tempRoot --strip-components=1 `
    "node-v24.14.0-linux-x64/bin/node" `
    "node-v24.14.0-linux-x64/LICENSE"
if ($LASTEXITCODE -ne 0) {
    throw "Не удалось распаковать архив Node.js: $nodeArchive"
}

$nodeBinary = Get-Item -LiteralPath (Join-Path $tempRoot "bin\node") -ErrorAction SilentlyContinue
if (-not $nodeBinary) {
    throw "В архиве не найден Linux-файл bin/node: $nodeArchive"
}
$nodeLicense = Join-Path $tempRoot "LICENSE"
if (-not (Test-Path -LiteralPath $nodeLicense)) {
    throw "В архиве Node.js не найден файл LICENSE: $nodeArchive"
}

$packageDirectories = @(
    (Join-Path $serviceRoot "runtime"),
    (Join-Path $serviceRoot "src"),
    (Join-Path $serviceRoot "scripts"),
    (Join-Path $serviceRoot "node_modules"),
    (Join-Path $stageRoot "docs"),
    (Join-Path $sourceRoot "scripts"),
    (Join-Path $sourceRoot "vendor")
)
New-Item -ItemType Directory -Force -Path $packageDirectories | Out-Null

Copy-Item -LiteralPath $nodeBinary.FullName -Destination (Join-Path $serviceRoot "runtime\node") -Force
Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $serviceRoot "runtime\LICENSE-node.txt") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "src\server.js") -Destination (Join-Path $serviceRoot "src\server.js") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "src\r7-grpc-protocol.js") -Destination (Join-Path $serviceRoot "src\r7-grpc-protocol.js") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "src\events.proto") -Destination (Join-Path $serviceRoot "src\events.proto") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "config.rtd.json") -Destination (Join-Path $serviceRoot "config.rtd.json") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "package.json") -Destination (Join-Path $serviceRoot "package.json") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "vendor\ws") -Destination (Join-Path $serviceRoot "node_modules\ws") -Recurse -Force

Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\run-r7-rtd-test-linux.sh") -Destination (Join-Path $serviceRoot "scripts\run-r7-rtd-test-linux.sh") -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\configure-r7-rtd-linux.js") -Destination (Join-Path $serviceRoot "scripts\configure-r7-rtd-linux.js") -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\health-check.js") -Destination (Join-Path $serviceRoot "scripts\health-check.js") -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\port-check.js") -Destination (Join-Path $serviceRoot "scripts\port-check.js") -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\wait-for-r7-client.js") -Destination (Join-Path $serviceRoot "scripts\wait-for-r7-client.js") -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\test-grpc-rtd.js") -Destination (Join-Path $serviceRoot "scripts\test-grpc-rtd.js") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\probe.js") -Destination (Join-Path $serviceRoot "scripts\probe.js") -Force

Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux\RUN_R7_RTD_TEST.sh") -Destination (Join-Path $stageRoot "RUN_R7_RTD_TEST.sh") -Force
Copy-Item -LiteralPath $testWorkbook -Destination (Join-Path $stageRoot "r7-rtd-test-1000x100.xlsx") -Force
Copy-Item -LiteralPath $userGuide -Destination (Join-Path $stageRoot "README_START.docx") -Force
Copy-Item -LiteralPath $userGuide -Destination (Join-Path $stageRoot "docs\R7_RTD_WebSocket_Test_User_Guide_Linux.docx") -Force
Copy-Item -LiteralPath $developerGuide -Destination (Join-Path $stageRoot "docs\R7_RTD_WebSocket_Developer_Guide_Linux.docx") -Force

Copy-Item -LiteralPath (Join-Path $repoRoot "src") -Destination (Join-Path $sourceRoot "src") -Recurse -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "linux") -Destination (Join-Path $sourceRoot "scripts\linux") -Recurse -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\probe.js") -Destination (Join-Path $sourceRoot "scripts\probe.js") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\build-test-xlsx.mjs") -Destination (Join-Path $sourceRoot "scripts\build-test-xlsx.mjs") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\generate-grid-csv.js") -Destination (Join-Path $sourceRoot "scripts\generate-grid-csv.js") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\build-linux-package.ps1") -Destination (Join-Path $sourceRoot "scripts\build-linux-package.ps1") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\create-linux-package-archive.py") -Destination (Join-Path $sourceRoot "scripts\create-linux-package-archive.py") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "scripts\build-linux-docs.py") -Destination (Join-Path $sourceRoot "scripts\build-linux-docs.py") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "package.json") -Destination (Join-Path $sourceRoot "package.json") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "config.rtd.json") -Destination (Join-Path $sourceRoot "config.rtd.json") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "README.md") -Destination (Join-Path $sourceRoot "README.md") -Force
Copy-Item -LiteralPath (Join-Path $repoRoot "vendor\ws") -Destination (Join-Path $sourceRoot "vendor\ws") -Recurse -Force

$checksums = @(
    "Контрольные суммы файлов Linux-пакета",
    "",
    "SHA256  service/runtime/node  $((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $serviceRoot 'runtime\node')).Hash)",
    "SHA256  r7-rtd-test-1000x100.xlsx  $((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $stageRoot 'r7-rtd-test-1000x100.xlsx')).Hash)"
)
$checksums | Set-Content -LiteralPath (Join-Path $stageRoot "docs\CHECKSUMS.txt") -Encoding UTF8

@(
    "Сведения о сторонних компонентах",
    "",
    "1. Node.js v24.14.0 для Linux x86_64.",
    "   Оригинальный текст лицензии: service/runtime/LICENSE-node.txt",
    "",
    "2. Библиотека ws.",
    "   Оригинальный текст лицензии: service/node_modules/ws/LICENSE",
    "",
    "Эти файлы лицензий не являются инструкцией пользователя и сохранены без перевода."
) | Set-Content -LiteralPath (Join-Path $stageRoot "docs\THIRD_PARTY_LICENSES_RU.txt") -Encoding UTF8

& $PythonPath (Join-Path $PSScriptRoot "create-linux-package-archive.py") $stageRoot $archivePath
if ($LASTEXITCODE -ne 0) {
    throw "Не удалось создать ZIP-архив Linux-пакета."
}

Remove-Item -LiteralPath $tempRoot -Recurse -Force
Write-Host "Готовый Linux-пакет: $archivePath"
