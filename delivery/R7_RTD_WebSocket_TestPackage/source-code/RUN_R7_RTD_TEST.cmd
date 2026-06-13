@echo off
setlocal
cd /d "%~dp0"

powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -File "%CD%\service\scripts\run-r7-rtd-test.ps1"
