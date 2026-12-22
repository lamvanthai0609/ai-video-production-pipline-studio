import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { VideoProject } from '../models/VideoProject.js';
import { createProjectFolderStructure } from '../services/fileSystemService.js';
import {
  getTTSStatus,
  getTTSProviderConfig,
  setTTSProviderConfig,
  getActiveTTSBaseUrl,
  startTTSService,
  stopTTSService,
  getOutputsInfo,
  clearOutputs,
  getTtsLogs,
  clearTtsLogs,
} from '../services/ttsManagerService.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

// GET /api/tts/config - Lấy cấu hình nguồn TTS (local hoặc colab)
router.get('/config', (_req: Request, res: Response) => {
  const cfg = getTTSProviderConfig();
  res.json({
    ...cfg,
    activeUrl: getActiveTTSBaseUrl(),
  });
});

// POST /api/tts/config - Đổi nguồn TTS (local hoặc colab) & kiểm tra kết nối
router.post('/config', async (req: Request, res: Response) => {
  try {
    const { provider, colabUrl } = req.body || {};
    const cfg = setTTSProviderConfig({ provider, colabUrl });
    const status = await getTTSStatus();
    res.json({
      success: true,
      config: { ...cfg, activeUrl: getActiveTTSBaseUrl() },
      status,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Cấu hình TTS không hợp lệ' });
  }
});

// GET /api/tts/status - Kiểm tra trạng thái runtime & GPU của TTS
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const status = await getTTSStatus();
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi kiểm tra trạng thái TTS' });
  }
});

// POST /api/tts/start - Khởi động TTS Service (bat hoặc docker)
router.post('/start', async (req: Request, res: Response) => {
  try {
    const mode = req.body.mode === 'docker' ? 'docker' : 'bat';
    const result = await startTTSService(mode);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi khởi động TTS' });
  }
});

// POST /api/tts/stop - Dừng TTS Service và giải phóng VRAM
router.post('/stop', async (_req: Request, res: Response) => {
  try {
    const result = await stopTTSService();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi dừng TTS' });
  }
});

// GET /api/tts/logs - Lấy danh sách log tiến trình của TTS
router.get('/logs', (_req: Request, res: Response) => {
  try {
    const logs = getTtsLogs();
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi lấy log TTS' });
  }
});

// POST /api/tts/logs/clear - Xoá sạch log tiến trình TTS
router.post('/logs/clear', (_req: Request, res: Response) => {
  try {
    clearTtsLogs();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi xoá log TTS' });
  }
});

// GET /api/tts/outputs/info - Lấy thông tin dung lượng và số file trong folder outputs
router.get('/outputs/info', (_req: Request, res: Response) => {
  try {
    const info = getOutputsInfo();
    res.json(info);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi kiểm tra dung lượng outputs' });
  }
});

// POST /api/tts/outputs/clear - Xoá toàn bộ file cache trong outputs
router.post('/outputs/clear', (_req: Request, res: Response) => {
  try {
    const result = clearOutputs();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi xoá data outputs' });
  }
});

// Proxy GET /api/tts/models - Lấy danh sách voice models từ microservice
router.get('/models', async (_req: Request, res: Response) => {
  try {
    const baseUrl = getActiveTTSBaseUrl();
    const ttsRes = await fetch(`${baseUrl}/api/models`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!ttsRes.ok) {
      return res.status(ttsRes.status).json({ error: 'Không thể kết nối đến TTS Microservice' });
    }
    const data = await ttsRes.json();
    res.json(data);
  } catch (err: any) {
    res.status(503).json({ error: 'TTS Microservice đang tắt hoặc không phản hồi' });
  }
});

// Proxy GET /api/tts/models/:modelName(*)/speakers - Lấy danh sách giọng đọc của model
router.get('/models/:modelName(*)/speakers', async (req: Request, res: Response) => {
  try {
    const modelName = String(req.params.modelName || '');
    const baseUrl = getActiveTTSBaseUrl();
    const ttsRes = await fetch(`${baseUrl}/api/models/${encodeURIComponent(modelName)}/speakers`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!ttsRes.ok) {
      return res.status(ttsRes.status).json({ error: 'Không thể nạp danh sách speakers' });
    }
    const data = await ttsRes.json();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi kết nối TTS service' });
  }
});

// Proxy POST /api/tts/synthesize - Gửi văn bản hoặc file để đọc
router.post('/synthesize', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const form = new FormData();
    if (req.file) {
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'text/plain' });
      form.append('file', blob, req.file.originalname || 'script.txt');
    } else if (req.body.text) {
      form.append('text', req.body.text);
    } else {
      return res.status(400).json({ error: 'Vui lòng cung cấp nội dung kịch bản hoặc upload file .txt' });
    }

    if (req.body.model) form.append('model', req.body.model);
    if (req.body.speaker) form.append('speaker', req.body.speaker);
    if (req.body.language) form.append('language', req.body.language);
    if (req.body.pause_duration) form.append('pause_duration', String(req.body.pause_duration));
    if (req.body.enable_chunking !== undefined) form.append('enable_chunking', String(req.body.enable_chunking));
    if (req.body.chunk_size_words) form.append('chunk_size_words', String(req.body.chunk_size_words));
    if (req.body.output_format) form.append('output_format', String(req.body.output_format));
    if (
      req.body.target_lufs !== undefined &&
      req.body.target_lufs !== null &&
      req.body.target_lufs !== ''
    ) {
      const parsedLufs = Number(req.body.target_lufs);
      if (!Number.isFinite(parsedLufs) || parsedLufs < -30 || parsedLufs > -5) {
        return res
          .status(400)
          .json({ error: 'Giá trị Loudness (target_lufs) phải nằm trong khoảng -30 đến -5 LUFS' });
      }
      form.append('target_lufs', String(parsedLufs));
    }

    const ttsRes = await fetch(`${getActiveTTSBaseUrl()}/api/synthesize`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(25000),
    });

    if (!ttsRes.ok) {
      const errData: any = await ttsRes.json().catch(() => ({}));
      return res.status(ttsRes.status).json({ error: errData.detail || 'Lỗi khi gửi yêu cầu tổng hợp âm thanh' });
    }

    const data = await ttsRes.json();
    res.json(data);
  } catch (err: any) {
    console.error('[TTS Synthesize Error]:', err);
    res.status(500).json({ error: err.message || 'Lỗi khi gọi TTS Microservice' });
  }
});

// Proxy GET /api/tts/tasks/:taskId - Lấy tiến trình xử lý
router.get('/tasks/:taskId', async (req: Request, res: Response) => {
  try {
    const ttsRes = await fetch(`${getActiveTTSBaseUrl()}/api/tasks/${req.params.taskId}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!ttsRes.ok) {
      return res.status(ttsRes.status).json({ error: 'Không tìm thấy thông tin task' });
    }
    const data = await ttsRes.json();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi kiểm tra tiến trình TTS' });
  }
});

// Proxy POST /api/tts/tasks/:taskId/cancel - Hủy tác vụ
router.post('/tasks/:taskId/cancel', async (req: Request, res: Response) => {
  try {
    const ttsRes = await fetch(`${getActiveTTSBaseUrl()}/api/tasks/${req.params.taskId}/cancel`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
    });
    const data = await ttsRes.json();
    res.status(ttsRes.status).json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi hủy tác vụ TTS' });
  }
});

// GET /api/tts/stream/:taskId/mp3 - Stream file âm thanh MP3 nghe thử trực tiếp
router.get('/stream/:taskId/mp3', async (req: Request, res: Response) => {
  try {
    const baseUrl = getActiveTTSBaseUrl();
    const ttsRes = await fetch(`${baseUrl}/api/download/${req.params.taskId}/mp3`);
    if (!ttsRes.ok) {
      // Fallback thử tải wav nếu chưa có mp3
      const wavRes = await fetch(`${baseUrl}/api/download/${req.params.taskId}/wav`);
      if (wavRes.ok) {
        res.setHeader('Content-Type', 'audio/wav');
        const buffer = Buffer.from(await wavRes.arrayBuffer());
        return res.send(buffer);
      }
      return res.status(ttsRes.status).send('Không thể tải file âm thanh MP3');
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    const buffer = Buffer.from(await ttsRes.arrayBuffer());
    res.send(buffer);
  } catch (err: any) {
    res.status(500).send('Lỗi khi stream audio MP3');
  }
});

// GET /api/tts/stream/:taskId/wav - Stream file âm thanh nghe thử trực tiếp
router.get('/stream/:taskId/wav', async (req: Request, res: Response) => {
  try {
    const ttsRes = await fetch(`${getActiveTTSBaseUrl()}/api/download/${req.params.taskId}/wav`);
    if (!ttsRes.ok) {
      return res.status(ttsRes.status).send('Không thể tải file âm thanh');
    }
    res.setHeader('Content-Type', 'audio/wav');
    const buffer = Buffer.from(await ttsRes.arrayBuffer());
    res.send(buffer);
  } catch (err: any) {
    res.status(500).send('Lỗi khi stream audio');
  }
});

// GET /api/tts/stream/:taskId/srt - Tải nội dung file phụ đề SRT
router.get('/stream/:taskId/srt', async (req: Request, res: Response) => {
  try {
    const ttsRes = await fetch(`${getActiveTTSBaseUrl()}/api/download/${req.params.taskId}/srt`);
    if (!ttsRes.ok) {
      return res.status(ttsRes.status).send('Không thể tải file phụ đề');
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    const text = await ttsRes.text();
    res.send(text);
  } catch (err: any) {
    res.status(500).send('Lỗi khi tải file SRT');
  }
});

// POST /api/tts/projects/:projectId/apply-output - Lưu kết quả âm thanh & SRT vào dự án
router.post('/projects/:projectId/apply-output', async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const { taskId } = req.body;
    if (!taskId) {
      return res.status(400).json({ error: 'Thiếu taskId' });
    }

    const project = await VideoProject.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án' });
    }

    createProjectFolderStructure(project.folderPath);

    // 1. Fetch & save Audio (ưu tiên MP3 nhẹ, lưu cả WAV nếu có)
    let audioFileName = 'audio.mp3';
    let audioSaved = false;

    const baseUrl = getActiveTTSBaseUrl();
    const mp3Res = await fetch(`${baseUrl}/api/download/${taskId}/mp3`);
    if (mp3Res.ok) {
      const mp3Buffer = Buffer.from(await mp3Res.arrayBuffer());
      fs.writeFileSync(path.join(project.folderPath, 'audio.mp3'), mp3Buffer);
      audioSaved = true;
    }

    const wavRes = await fetch(`${baseUrl}/api/download/${taskId}/wav`);
    if (wavRes.ok) {
      const wavBuffer = Buffer.from(await wavRes.arrayBuffer());
      fs.writeFileSync(path.join(project.folderPath, 'audio.wav'), wavBuffer);
      audioSaved = true;
      if (!mp3Res.ok) {
        audioFileName = 'audio.wav';
      }
    }

    if (!audioSaved) {
      return res.status(400).json({ error: 'Không thể lấy file âm thanh (MP3/WAV) từ TTS service' });
    }

    // 2. Fetch & save SRT subtitle
    const srtRes = await fetch(`${baseUrl}/api/download/${taskId}/srt`);
    if (!srtRes.ok) {
      return res.status(400).json({ error: 'Không thể lấy file phụ đề từ TTS service' });
    }
    const srtText = await srtRes.text();
    const srtFileName = 'subtitles.srt';
    const srtFilePath = path.join(project.folderPath, srtFileName);
    fs.writeFileSync(srtFilePath, srtText, 'utf-8');

    // 3. Cập nhật bước 2 và bước 3 trong MongoDB
    project.steps.step2_audio.completed = true;
    project.steps.step2_audio.verifiedByUser = true;
    project.steps.step2_audio.fileName = audioFileName;

    project.steps.step3_srt.completed = true;
    project.steps.step3_srt.verifiedByUser = true;
    project.steps.step3_srt.fileName = srtFileName;

    await project.save();

    res.json({
      success: true,
      message: 'Đã lưu file âm thanh (audio.wav) và phụ đề (subtitles.srt) vào dự án thành công!',
      project,
    });
  } catch (err: any) {
    console.error('[TTS Apply Output Error]:', err);
    res.status(500).json({ error: err.message || 'Lỗi khi lưu kết quả TTS vào dự án' });
  }
});

export default router;
