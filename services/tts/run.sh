#!/bin/bash
echo "[*] Khoi dong TTS Microservice API..."
cd "$(dirname "$0")"

export PYTHONPATH="${PYTHONPATH}:${PWD}"

if [ -f "venv/bin/python" ]; then
    PY_CMD="venv/bin/python"
elif [ -f "../venv/bin/python" ]; then
    PY_CMD="../venv/bin/python"
    export PYTHONPATH="${PYTHONPATH}:${PWD}/.."
else
    PY_CMD="python3"
fi

$PY_CMD -m uvicorn app.main:app --host 0.0.0.0 --port 8000
