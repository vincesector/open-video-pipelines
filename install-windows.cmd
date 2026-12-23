@echo off
rem Double-click this file, or run it from a terminal with options: install-windows.cmd -Light
rem Windows does not run .ps1 files by default. -ExecutionPolicy Bypass below applies to this one process only;
rem no Windows setting is changed.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1" %*
set "VP_EXIT=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %VP_EXIT%
