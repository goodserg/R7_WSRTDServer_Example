@echo off
setlocal
cd /d "%~dp0.."
set "NODE_EXE=%CD%\runtime\node.exe"
if exist "%NODE_EXE%" (
  "%NODE_EXE%" "%CD%\scripts\probe.js"
) else (
  node "%CD%\scripts\probe.js"
)
pause
