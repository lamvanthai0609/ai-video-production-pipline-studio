@echo off
chcp 65001 >nul
echo [*] Dang khoi dong Google Flow Image Microservice API tren Windows...
cd /d "%~dp0"

set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
set PYTHONPATH=%PYTHONPATH%;%CD%

if exist "venv\Scripts\python.exe" (
    set "PY_CMD=venv\Scripts\python.exe"
) else if exist "..\venv\Scripts\python.exe" (
    set "PY_CMD=..\venv\Scripts\python.exe"
    set "PYTHONPATH=%PYTHONPATH%;%CD%\.."
) else (
    where py >nul 2>&1
    if %ERRORLEVEL% equ 0 (
        set "PY_CMD=py"
    ) else (
        set "PY_CMD=python"
    )
)

if "%FLOW_PORT%"=="" (
    for /f "delims=" %%p in ('%PY_CMD% -c "import json,pathlib; p=pathlib.Path(r'..\..\ports.json'); print(json.loads(p.read_text(encoding='utf-8')).get('flowImage',{}).get('profile1',8201) if p.exists() else 8201)"') do set "FLOW_PORT=%%p"
)
if "%FLOW_PORT%"=="" set "FLOW_PORT=8201"
%PY_CMD% -m uvicorn app.main:app --host 127.0.0.1 --port %FLOW_PORT%
if %ERRORLEVEL% neq 0 (
    if "%1"=="" (
        echo.
        echo [!] Da xay ra loi khi khoi chay Flow Image Microservice.
        pause
    )
)
