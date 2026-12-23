@echo off
rem Runs any toolbox command on Windows with the right Python, tools and text encoding: vp help
setlocal
set "VP_HOME=%~dp0"
if not defined VP_DATA_DIR if exist "%~dp0.vp-local" set /p VP_DATA_DIR=<"%~dp0.vp-local"
if not defined VP_DATA_DIR (
  echo The toolbox is not installed yet. Run install-windows.cmd first. 1>&2
  exit /b 1
)
set PYTHONUTF8=1
"%VP_DATA_DIR%\venvs\base\Scripts\python.exe" "%~dp0scripts\windows\vp.py" %*
exit /b %ERRORLEVEL%
