# 🐸 TTS & SRT Microservice API (Coqui + VieNeu-TTS)

Dịch vụ backend Python API độc lập cung cấp tính năng **Tổng hợp giọng nói (Text-to-Speech)** và **Tự động xuất file phụ đề đồng bộ (.SRT)** hỗ trợ cả Tiếng Việt chất lượng cao (VieNeu-TTS v3 Turbo 48kHz) và Đa ngôn ngữ (Coqui TTS).

---

## 🚀 Tính năng nổi bật
- **Hỗ trợ mô hình VieNeu-TTS v3 Turbo (Tiếng Việt)**:
  - Tích hợp 25+ giọng đọc tiếng Việt dựng sẵn tự nhiên (như **Ngọc Huyền**, **Hải Đăng**, **Mai Anh**, **Trúc Ly**, **Quỳnh Anh**...).
  - Âm thanh chất lượng cao **48 kHz**, độ trễ cực thấp trên NVIDIA GPU (CUDA).
  - Tự động cắt câu theo ngữ pháp tiếng Việt và xuất file phụ đề `.srt` chính xác theo từng mốc thời gian.
- **Hỗ trợ các mô hình Coqui TTS (Đa ngôn ngữ & Tiếng Anh)**: VCTK (109 giọng), LJSpeech, XTTS v2, YourTTS.
- **Kiến trúc RESTful API**: Xây dựng bằng **FastAPI**, tự động sinh tài liệu tương tác tại `http://localhost:8000/docs`.
- **Hỗ trợ tải văn bản lớn (Anti Payload-Overflow)**: Nhận chuỗi văn bản (`text`) hoặc upload file (`file: .txt`) giúp giải quyết triệt để vấn đề payload quá lớn khi xử lý sách/kịch bản video dài.
- **Tiến trình xử lý bất đồng bộ (Polling Progress)**: Trả về `task_id` ngay lập tức, hỗ trợ ReactJS theo dõi `% tiến độ` theo từng câu mà không lo HTTP timeout.
- **Tối ưu hóa GPU (NVIDIA CUDA)**: Tận dụng GPU RTX để sinh âm thanh tốc độ cao, hỗ trợ kiểm tra dung lượng VRAM thực tế.
- **Bật/Tắt linh hoạt từ Node.js**: Hỗ trợ khởi động bằng script native (`run.bat` / `run.sh`) hoặc Docker container và shutdown an toàn để giải phóng VRAM.

---

## 📡 Danh sách Endpoints API

| Phương thức | Endpoint | Mô tả |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Kiểm tra trạng thái service và thông số GPU / VRAM |
| `GET` | `/api/models` | Lấy danh sách các mô hình có sẵn (VieNeu-TTS & Coqui) |
| `GET` | `/api/models/{model}/speakers` | Lấy danh sách toàn bộ giọng đọc của mô hình (ví dụ 25 giọng VieNeu hoặc 109 giọng VCTK) |
| `POST` | `/api/synthesize` | Tiếp nhận yêu cầu đọc (dạng chuỗi hoặc upload file `.txt`), trả về `task_id` |
| `GET` | `/api/tasks/{task_id}` | Kiểm tra trạng thái và tiến độ xử lý (`progress: 0 - 100%`) |
| `GET` | `/api/download/{task_id}/wav` | Tải về hoặc stream file âm thanh `.wav` |
| `GET` | `/api/download/{task_id}/srt` | Tải về file phụ đề `.srt` đồng bộ từng câu |
| `POST` | `/api/system/shutdown` | Tắt server giải phóng VRAM khi tắt tính năng TTS |

---

## 🎙️ Mô hình & Giọng đọc hỗ trợ

### 1. VieNeu-TTS v3 Turbo (`vieneu/v3-turbo`) — Khuyến nghị cho Tiếng Việt
- **Tên mô hình (`model`)**: `vieneu/v3-turbo`
- **Tần số lấy mẫu**: `48,000 Hz`
- **Các giọng tiêu biểu (`speaker`)**:
  - `Ngọc Huyền` (Nữ · Bắc · Giọng đọc tự nhiên)
  - `Hải Đăng` (Nam · Bắc · Phong cách tự nhiên)
  - `Mai Anh` (Nữ · Bắc · Phong cách tin tức)
  - `Trúc Ly` (Nữ · Bắc · Phong cách tự nhiên)
  - `Thiện Minh` (Nam · Bắc · Phong cách kể chuyện)
  - `Thùy Dung` (Nữ · Nam · Phong cách tin tức)
  - `Quang Sơn` (Nam · Trung · Phong cách tự nhiên)
  - `Quỳnh Anh` (Nữ · Bắc · Phong cách đọc truyện)
  - `Đức Trí` (Nam · Nam · Phong cách đọc truyện)
  *(Xem toàn bộ 25+ giọng tại `GET /api/models/vieneu/v3-turbo/speakers`)*

### 2. Coqui TTS Models (Tiếng Anh & Đa ngôn ngữ)
- `tts_models/en/vctk/vits` (109 giọng Anh VCTK)
- `tts_models/en/ljspeech/vits` (Nữ Anh LJSpeech)
- `tts_models/multilingual/multi-dataset/xtts_v2` (XTTS v2 đa ngôn ngữ)

---

## 🛠️ Hướng dẫn tích hợp Node.js Backend

### 1. Bật / Tắt Service từ Node.js (`child_process`)

```javascript
const { spawn } = require('child_process');
const path = require('path');
const axios = require('axios');

let ttsProcess = null;

// Khởi động TTS Service
function startTTSService() {
  if (ttsProcess) return;

  const scriptPath = path.join(__dirname, 'services', 'tts', 'run.bat');
  ttsProcess = spawn(scriptPath, [], { shell: true });

  ttsProcess.stdout.on('data', (data) => console.log(`[TTS] ${data}`));
  ttsProcess.stderr.on('data', (data) => console.error(`[TTS Error] ${data}`));
  ttsProcess.on('close', (code) => {
    console.log(`TTS Service exited with code ${code}`);
    ttsProcess = null;
  });
}

// Tắt TTS Service giải phóng GPU
async function stopTTSService() {
  try {
    await axios.post('http://127.0.0.1:8000/api/system/shutdown');
  } catch (err) {
    if (ttsProcess) ttsProcess.kill();
  }
  ttsProcess = null;
}
```

---

## ⚛️ Hướng dẫn tích hợp ReactJS Frontend

### 1. Gửi yêu cầu đọc Tiếng Việt với giọng Ngọc Huyền & Theo dõi tiến độ

```javascript
import axios from 'axios';

const API_BASE = 'http://127.0.0.1:8000';

async function generateVietnameseSpeech(text, speaker = 'Ngọc Huyền', onProgress) {
  // 1. Gửi yêu cầu tổng hợp
  const formData = new FormData();
  formData.append('text', text);
  formData.append('model', 'vieneu/v3-turbo');
  formData.append('speaker', speaker);
  formData.append('pause_duration', '0.25');

  const { data: initData } = await axios.post(`${API_BASE}/api/synthesize`, formData);
  const taskId = initData.task_id;

  // 2. Polling kiểm tra tiến độ mỗi 1 giây
  return new Promise((resolve, reject) => {
    const timer = setInterval(async () => {
      try {
        const { data: task } = await axios.get(`${API_BASE}/api/tasks/${taskId}`);
        if (onProgress) {
          onProgress(task.progress, task.current_sentence, task.total_sentences);
        }

        if (task.status === 'completed') {
          clearInterval(timer);
          resolve({
            wavUrl: `${API_BASE}${task.wav_url}`,
            srtUrl: `${API_BASE}${task.srt_url}`,
            duration: task.duration_seconds
          });
        } else if (task.status === 'failed') {
          clearInterval(timer);
          reject(new Error(task.error || 'Xử lý thất bại'));
        }
      } catch (err) {
        clearInterval(timer);
        reject(err);
      }
    }, 1000);
  });
}
```

---

## 📦 Cách chạy dịch vụ

### Cách 1: Chạy trực tiếp trên máy (Native)
Chạy file script tương ứng:
- **Windows**: Chạy `run.bat`
- **Linux/macOS**: Chạy `bash run.sh`

Truy cập tài liệu tương tác Swagger tại: `http://localhost:8000/docs`
