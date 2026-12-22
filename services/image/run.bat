@echo off
chcp 65001 >nul
echo [*] Dang khoi dong Image & Video AI Microservice tren Windows...
cd /d "%~dp0"

set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
set PYTHONPATH=%PYTHONPATH%;%CD%

if exist "venv\Scripts\python.exe" (
    set "PY_CMD=venv\Scripts\python.exe"
) else (
    where py >nul 2>&1
    if %ERRORLEVEL% equ 0 (
        set "PY_CMD=py -3.11"
    ) else (
        set "PY_CMD=python"
    )
)

if "%IMAGE_PORT%"=="" (
    for /f "delims=" %%p in ('%PY_CMD% -c "import json,pathlib; p=pathlib.Path(r'..\..\ports.json'); print(json.loads(p.read_text(encoding='utf-8')).get('image',8300) if p.exists() else 8300)"') do set "IMAGE_PORT=%%p"
)
if "%IMAGE_PORT%"=="" set "IMAGE_PORT=8300"

%PY_CMD% -m uvicorn app.main:app --host 127.0.0.1 --port %IMAGE_PORT%
if %ERRORLEVEL% neq 0 (
    if "%1"=="" (
        echo.
        echo [!] Da xay ra loi khi khoi chay Image AI Microservice.
        pause
    )
)
