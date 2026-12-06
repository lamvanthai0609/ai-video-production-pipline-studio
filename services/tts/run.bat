@echo off
chcp 65001 >nul
echo [*] Dang khoi dong TTS Microservice API tren Windows...
cd /d "%~dp0"

set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
set "HF_HOME=D:\model\audio\huggingface"
set "TTS_HOME=D:\model\audio"
set PYTHONPATH=%PYTHONPATH%;%CD%

if exist "venv\Scripts\python.exe" (
    set "PY_CMD=venv\Scripts\python.exe"
) else if exist "..\venv\Scripts\python.exe" (
    set "PY_CMD=..\venv\Scripts\python.exe"
    set "PYTHONPATH=%PYTHONPATH%;%CD%\.."
) else if exist "..\..\venv\Scripts\python.exe" (
    set "PY_CMD=..\..\venv\Scripts\python.exe"
    set "PYTHONPATH=%PYTHONPATH%;%CD%\..\.."
) else (
    where py >nul 2>&1
    if %ERRORLEVEL% equ 0 (
        set "PY_CMD=py"
    ) else (
        set "PY_CMD=python"
    )
)

%PY_CMD% -m uvicorn app.main:app --host 0.0.0.0 --port 8000
if %ERRORLEVEL% neq 0 (
    if "%1"=="" (
        echo.
        echo [!] Da xay ra loi khi khoi chay TTS Microservice.
        pause
    )
)
