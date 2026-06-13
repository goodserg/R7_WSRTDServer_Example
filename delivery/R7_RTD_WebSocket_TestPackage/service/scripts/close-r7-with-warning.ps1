$ErrorActionPreference = "SilentlyContinue"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$processNames = @("editors", "editors_helper", "R7RTDServer")
$running = Get-Process |
    Where-Object { $processNames -contains $_.ProcessName } |
    Sort-Object ProcessName, Id

if (-not $running) {
    Write-Host ""
    Write-Host "Открытые процессы редактора Р7 не найдены. Можно продолжать." -ForegroundColor Green
    exit 0
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Yellow
Write-Host "                     ВНИМАНИЕ!" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Yellow
Write-Host ""
Write-Host "Сейчас табличный редактор Р7 будет закрыт." -ForegroundColor Yellow
Write-Host "После настройки он будет открыт заново с тестовым файлом." -ForegroundColor Yellow
Write-Host ""
Write-Host "Пожалуйста, СЕЙЧАС сохраните и закройте все нужные файлы в Р7." -ForegroundColor Red
Write-Host ""
Write-Host "Найдены запущенные процессы Р7:" -ForegroundColor Cyan
$running | ForEach-Object {
    Write-Host ("  - {0} (PID {1})" -f $_.ProcessName, $_.Id)
}
Write-Host ""
Write-Host "Когда все документы сохранены, нажмите ENTER в этом окне." -ForegroundColor Green
Write-Host "Если вы НЕ готовы закрывать Р7, просто закройте это окно." -ForegroundColor Gray
Write-Host ""
[void](Read-Host "Нажмите ENTER, чтобы продолжить")

Write-Host ""
Write-Host "Закрываются процессы Р7..." -ForegroundColor Yellow

foreach ($name in $processNames) {
    Get-Process -Name $name | Stop-Process -Force
}

Start-Sleep -Seconds 2

$stillRunning = Get-Process |
    Where-Object { $processNames -contains $_.ProcessName }

if ($stillRunning) {
    Write-Host "Не все процессы Р7 удалось закрыть автоматически." -ForegroundColor Red
    Write-Host "Закройте Р7 вручную и запустите RUN_R7_RTD_TEST.cmd еще раз." -ForegroundColor Red
    exit 1
}

Write-Host "Редактор Р7 закрыт. Продолжаем запуск теста." -ForegroundColor Green
