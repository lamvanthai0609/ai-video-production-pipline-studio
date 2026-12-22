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

if "%TTS_PORT%"=="" (
    for /f "delims=" %%p in ('%PY_CMD% -c "import json,pathlib; p=pathlib.Path(r'..\..\ports.json'); print(json.loads(p.read_text(encoding='utf-8')).get('tts',8100) if p.exists() else 8100)"') do set "TTS_PORT=%%p"
)
if "%TTS_PORT%"=="" set "TTS_PORT=8100"

%PY_CMD% -m uvicorn app.main:app --host 0.0.0.0 --port %TTS_PORT%
if %ERRORLEVEL% neq 0 (
    if "%1"=="" (
        echo.
        echo [!] Da xay ra loi khi khoi chay TTS Microservice.
        pause
    )
)
