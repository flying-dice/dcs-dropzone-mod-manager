@echo off
SETLOCAL
TITLE DCS Dropzone Mod Manager Launcher
CD /D "%~dp0"

:: Prefer PowerShell 7 (pwsh) when available, fall back to Windows PowerShell.
SET "PS=powershell"
WHERE pwsh >NUL 2>&1 && SET "PS=pwsh"

:: All arguments are forwarded to run.ps1, for example:
::   run.bat -CheckOnly   only verify Node.js / npm / dependencies
::   run.bat -Prod        run a production build instead of dev mode
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1" %*
SET "EXITCODE=%ERRORLEVEL%"

IF NOT "%EXITCODE%"=="0" (
    echo.
    echo [!] The launcher failed with exit code %EXITCODE%.
    echo     Run "run.bat -CheckOnly" to see the dependency check results.
    echo     Press any key to close this window...
    pause
)
EXIT /b %EXITCODE%
