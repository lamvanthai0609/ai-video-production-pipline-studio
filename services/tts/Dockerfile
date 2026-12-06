FROM nvidia/cuda:12.1.1-runtime-ubuntu22.04

# Cai dat Python va cac thu vien he thong
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3.11 \
    python3.11-venv \
    python3-pip \
    espeak-ng \
    libsndfile1 \
    ffmpeg \
    git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy requirements va cai dat
COPY requirements.txt .
RUN python3.11 -m pip install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cu121
RUN python3.11 -m pip install --no-cache-dir -r requirements.txt

# Copy source code
COPY . /app

EXPOSE 8000

CMD ["python3.11", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
