$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$packageRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$serviceRoot = Join-Path $packageRoot "service"
$testFile = Join-Path $packageRoot "r7-rtd-test-1000x100.xlsx"
$serviceUrl = "http://127.0.0.1:8765/health"
$logDir = Join-Path $packageRoot "logs"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$mainLog = Join-Path $logDir "run-$timestamp.log"
$serviceOutLog = Join-Path $logDir "service-$timestamp.out.log"
$serviceErrLog = Join-Path $logDir "service-$timestamp.err.log"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-Log {
    param(
        [string]$Message,
        [string]$Level = "INFO",
        [ConsoleColor]$Color = [ConsoleColor]::White
    )

    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Level, $Message
    Add-Content -LiteralPath $mainLog -Value $line -Encoding UTF8
    Write-Host $Message -ForegroundColor $Color
}

function Write-Title($text) {
    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host ("  " + $text) -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host ""
}

function Test-PortInUse {
    try {
        return [bool](Get-NetTCPConnection -LocalAddress "127.0.0.1" -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue)
    } catch {
        return $false
    }
}

function Stop-R7IfNeeded {
    $editorProcesses = Get-Process -Name "editors", "editors_helper" -ErrorAction SilentlyContinue |
        Sort-Object ProcessName, Id

    if ($editorProcesses) {
        Write-Log "ВНИМАНИЕ: сейчас табличный редактор Р7 будет закрыт." "WARN" Yellow
        Write-Log "Пожалуйста, сохраните все нужные документы в Р7." "WARN" Red
        Write-Log "После настройки редактор будет открыт заново с тестовым файлом." "WARN" Yellow
        Write-Host ""
        Write-Log "Найдены процессы редактора:" "INFO" Cyan
        foreach ($process in $editorProcesses) {
            Write-Log ("  - {0} (PID {1})" -f $process.ProcessName, $process.Id) "INFO" White
        }
        Write-Host ""
        Write-Log "Когда документы сохранены, нажмите ENTER." "INFO" Green
        Write-Log "Если вы не готовы закрывать Р7, просто закройте это окно." "INFO" Gray
        [void](Read-Host "Нажмите ENTER, чтобы продолжить")

        foreach ($process in $editorProcesses) {
            Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        }

        Start-Sleep -Seconds 2
    } else {
        Write-Log "Открытые окна редактора Р7 не найдены. Закрывать нечего." "INFO" Green
    }

    $rtdProcesses = Get-Process -Name "R7RTDServer" -ErrorAction SilentlyContinue
    if ($rtdProcesses) {
        Write-Log "Закрывается старый процесс R7RTDServer." "INFO" Yellow
        $rtdProcesses | Stop-Process -Force -ErrorAction SilentlyContinue
    }
}

function Test-RtdService {
    param(
        [int]$Attempts = 15,
        [int]$DelaySeconds = 1
    )

    for ($i = 1; $i -le $Attempts; $i++) {
        if ($serviceProcess) {
            $serviceProcess.Refresh()
            if ($serviceProcess.HasExited) {
                Write-Log ("Процесс сервиса завершился до ответа. Код завершения: {0}" -f $serviceProcess.ExitCode) "ERROR" Red
                return $false
            }
        }

        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $serviceUrl -TimeoutSec 2
            if ($response.StatusCode -eq 200) {
                Write-Log "Сервис запущен и отвечает: $serviceUrl" "INFO" Green
                return $true
            }
        } catch {
            Write-Log ("Ожидание запуска сервиса... попытка {0} из {1}. Ответа пока нет: {2}" -f $i, $Attempts, $_.Exception.Message) "WARN" Yellow
            Start-Sleep -Seconds $DelaySeconds
        }
    }

    return $false
}

Write-Title "Р7 RTD WebSocket тест"
Write-Log "Файл подробного лога: $mainLog" "INFO" Cyan
Write-Log "Лог вывода сервиса: $serviceOutLog" "INFO" Cyan
Write-Log "Лог ошибок сервиса: $serviceErrLog" "INFO" Cyan
Write-Log "Скрипт выполнит три действия:" "INFO" White
Write-Log "  1. Настроит Р7 на тестовый RTD-сервис." "INFO" White
Write-Log "  2. Запустит тестовый сервис и проверит, что он отвечает." "INFO" White
Write-Log "  3. Откроет тестовую таблицу." "INFO" White
Write-Host ""

Write-Log "Папка пакета: $packageRoot" "INFO" White
Write-Log "Папка сервиса: $serviceRoot" "INFO" White
Write-Log "Тестовый файл: $testFile" "INFO" White

$bundledNode = Join-Path $serviceRoot "runtime\node.exe"
if (Test-Path -LiteralPath $bundledNode) {
    Write-Log "Найден встроенный Node.js: $bundledNode" "INFO" Green
} else {
    Write-Log "Встроенный Node.js не найден: $bundledNode" "ERROR" Red
    exit 1
}

$portInUseBeforeLaunch = Test-PortInUse
if ($portInUseBeforeLaunch) {
    Write-Log "Порт 8765 уже занят до запуска сервиса." "ERROR" Red
    Write-Log "Тестовый сервис не будет запущен, чтобы не перепутать его с уже работающей программой." "ERROR" Yellow
    Write-Log "Закройте прошлое окно теста или завершите программу, которая занимает порт 8765, затем запустите RUN_R7_RTD_TEST.cmd снова." "ERROR" Yellow
    Write-Log "Файл подробного лога: $mainLog" "ERROR" Yellow
    exit 1
} else {
    Write-Log "Порт 8765 свободен перед запуском сервиса." "INFO" Green
}

Stop-R7IfNeeded

Write-Host ""
Write-Log "Настраиваются параметры Р7..." "INFO" Cyan
try {
    $configOutput = & (Join-Path $serviceRoot "scripts\configure-r7-rtd-direct.ps1") 2>&1
    foreach ($line in $configOutput) {
        Write-Log ([string]$line) "INFO" White
    }
} catch {
    Write-Log ("Не удалось настроить параметры Р7: {0}" -f $_.Exception.Message) "ERROR" Red
    Write-Log "Тестовая таблица не будет открыта, потому что редактор не настроен на тестовый сервис." "ERROR" Yellow
    Write-Log "Файл подробного лога: $mainLog" "ERROR" Yellow
    exit 1
}

Write-Host ""
Write-Log "Запускается тестовый сервис..." "INFO" Cyan
Write-Log "Подробный вывод сервиса будет записан в файл: $serviceOutLog" "INFO" White
Write-Log "Ошибки сервиса будут записаны в файл: $serviceErrLog" "INFO" White

try {
    $serviceProcess = Start-Process -FilePath $bundledNode -ArgumentList @(
        "src/server.js",
        "--config",
        "config.rtd.json"
    ) -WorkingDirectory $serviceRoot -RedirectStandardOutput $serviceOutLog -RedirectStandardError $serviceErrLog -PassThru -WindowStyle Hidden
} catch {
    Write-Log ("Не удалось запустить сервис: {0}" -f $_.Exception.Message) "ERROR" Red
    Write-Log "Проверьте, что файл service\runtime\node.exe есть в архиве и не заблокирован антивирусом." "ERROR" Yellow
    Write-Log "Файл подробного лога: $mainLog" "ERROR" Yellow
    exit 1
}

Write-Log ("Процесс сервиса запущен. PID: {0}" -f $serviceProcess.Id) "INFO" Green
Write-Log "Ожидаем, пока сервис начнет отвечать..." "INFO" Cyan
if (-not (Test-RtdService)) {
    Write-Host ""
    Write-Log "Сервис не запустился или не отвечает на $serviceUrl" "ERROR" Red
    Write-Log "Тестовая таблица не будет открыта, потому что данные без сервиса не появятся." "ERROR" Red
    Write-Log "Проверьте лог вывода сервиса: $serviceOutLog" "ERROR" Yellow
    Write-Log "Проверьте лог ошибок сервиса: $serviceErrLog" "ERROR" Yellow
    if (Test-Path -LiteralPath $serviceErrLog) {
        $errorTail = Get-Content -LiteralPath $serviceErrLog -Tail 20 -ErrorAction SilentlyContinue
        if ($errorTail) {
            Write-Log "Последние строки лога ошибок сервиса:" "ERROR" Yellow
            foreach ($line in $errorTail) {
                Write-Log ("  " + $line) "ERROR" Yellow
            }
        }
    }
    Write-Log "Частые причины: порт 8765 занят, файл service\runtime\node.exe заблокирован, или сервис завершился сразу после старта." "ERROR" Yellow
    if ($serviceProcess -and -not $serviceProcess.HasExited) {
        Stop-Process -Id $serviceProcess.Id -Force -ErrorAction SilentlyContinue
    }
    exit 1
}

Write-Log "Проверка сервиса успешна. Теперь открывается тестовая таблица." "INFO" Green

if (-not (Test-Path -LiteralPath $testFile)) {
    throw "Тестовый файл не найден: $testFile"
}

Write-Host ""
Write-Log "Открывается тестовая таблица:" "INFO" Cyan
Write-Log "$testFile" "INFO" White
Start-Process -FilePath $testFile

Write-Host ""
Write-Log "Готово." "INFO" Green
Write-Log "Не закрывайте это окно, пока проверяете таблицу. Через него потом можно остановить сервис." "INFO" Yellow
Write-Log "Когда закончите проверку, вернитесь сюда и нажмите ENTER." "INFO" Cyan
Write-Host ""
[void](Read-Host "Нажмите ENTER, чтобы остановить тестовый сервис")

if ($serviceProcess -and -not $serviceProcess.HasExited) {
    Stop-Process -Id $serviceProcess.Id -Force -ErrorAction SilentlyContinue
    Write-Log "Тестовый сервис остановлен." "INFO" Green
} else {
    Write-Log "Тестовый сервис уже завершился." "WARN" Yellow
}
