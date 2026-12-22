import os from 'os';
import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { getProjectsRootDir, openInExplorer, parseImagePromptsContent, syncProjectWithDisk } from '../services/fileSystemService.js';
import { parseSrt } from '../services/srtParserService.js';
import {
  assembleCustomImageSlideshow,
  getMediaDuration,
  getBinaries,
} from '../services/ffmpegService.js';
import {
  removeWatermarkFromImage,
  batchRemoveWatermarks,
  detectBatchConsensusWatermark,
  WatermarkMode,
  WatermarkAlgorithm,
  ICustomBoxPercent,
} from '../services/watermarkRemovalService.js';
import { getLamaModelStatus, downloadLamaModel } from '../services/lamaInpaintService.js';
import { VideoProject } from '../models/VideoProject.js';

const router = Router();

let cachedToolsUploadsDir: string = '';

// Helper to get or create tools directory inside projects root
async function getToolsDirectory(): Promise<string> {
  const root = await getProjectsRootDir();
  const toolsDir = path.join(root, '_quick_tools');
  if (!fs.existsSync(toolsDir)) {
    fs.mkdirSync(toolsDir, { recursive: true });
  }
  return toolsDir;
}

// Helper to get or create uploads cache folder
async function getToolsUploadsDirectory(): Promise<string> {
  if (cachedToolsUploadsDir && fs.existsSync(cachedToolsUploadsDir)) {
    return cachedToolsUploadsDir;
  }
  try {
    const toolsDir = await getToolsDirectory();
    const uploadsDir = path.join(toolsDir, 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    cachedToolsUploadsDir = uploadsDir;
    return uploadsDir;
  } catch (err) {
    const fallback = path.join(os.tmpdir(), 'ai_video_studio_tools_uploads');
    if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
    cachedToolsUploadsDir = fallback;
    return fallback;
  }
}

// Helper to get or create output directory
async function getToolsOutputDirectory(): Promise<string> {
  const toolsDir = await getToolsDirectory();
  const outputDir = path.join(toolsDir, 'output');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  return outputDir;
}

// Multer storage for tool uploads
const storage = multer.diskStorage({
  destination: async (_req, _file, cb) => {
    try {
      const dir = await getToolsUploadsDirectory();
      cb(null, dir);
    } catch (err: any) {
      cb(err, '');
    }
  },
  filename: (_req, file, cb) => {
    let originalName = file.originalname;
    try {
      originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    } catch {}

    const ext = path.extname(originalName) || '.jpg';
    const base = path.basename(originalName, ext).replace(/[^a-zA-Z0-9._\-\[\]]/g, '_');
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${base}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB max per file
});

// POST /api/tools/upload-images - Upload multiple image files
router.post('/upload-images', upload.array('images', 200), async (req: Request, res: Response) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'Chưa có file ảnh nào được chọn' });
    }

    const imageResults = files.map((file, idx) => {
      let originalName = file.originalname;
      try {
        originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      } catch {}

      return {
        id: `img_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        originalName,
        fileName: file.filename,
        filePath: file.path,
        size: file.size,
        previewUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(file.path)}`,
      };
    });

    res.json({
      success: true,
      count: imageResults.length,
      images: imageResults,
    });
  } catch (err: any) {
    console.error('Error uploading tool images:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/upload-audio - Upload an optional audio file
router.post('/upload-audio', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Chưa có file âm thanh nào được chọn' });
    }

    const durationSeconds = await getMediaDuration(file.path);

    res.json({
      success: true,
      audio: {
        originalName: file.originalname,
        fileName: file.filename,
        filePath: file.path,
        size: file.size,
        durationSeconds,
        streamUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(file.path)}`,
      },
    });
  } catch (err: any) {
    console.error('Error uploading tool audio:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/upload-brand-image - Upload a single brand/watermark image
router.post('/upload-brand-image', upload.single('brandImage'), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Chưa có file ảnh thương hiệu nào được chọn' });
    }

    let originalName = file.originalname;
    try {
      originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    } catch {}

    res.json({
      success: true,
      brandImage: {
        originalName,
        fileName: file.filename,
        filePath: file.path,
        size: file.size,
        previewUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(file.path)}`,
      },
    });
  } catch (err: any) {
    console.error('Error uploading tool brand image:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/scan-folder - Scan a local folder for images
router.post('/scan-folder', async (req: Request, res: Response) => {
  try {
    const { folderPath } = req.body;
    if (!folderPath || !fs.existsSync(folderPath)) {
      return res.status(400).json({ error: 'Đường dẫn thư mục không tồn tại trên máy tính' });
    }

    const validExts = ['.jpg', '.jpeg', '.png', '.webp', '.bmp'];
    const entries = fs.readdirSync(folderPath);

    // Natural sort: 1, 2, 10 instead of 1, 10, 2
    entries.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    const images: any[] = [];
    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const fullPath = path.join(folderPath, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && validExts.includes(path.extname(entry).toLowerCase())) {
          images.push({
            id: `scan_${idx}_${Date.now()}`,
            originalName: entry,
            fileName: entry,
            filePath: fullPath,
            size: stat.size,
            previewUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(fullPath)}`,
          });
        }
      } catch {
        // ignore unreadable files
      }
    }

    res.json({
      success: true,
      folderPath,
      count: images.length,
      images,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/tools/project-scenes/:projectId - Load scene images from a project
router.get('/project-scenes/:projectId', async (req: Request, res: Response) => {
  try {
    const projectId = String(req.params.projectId);
    const project = await VideoProject.findById(projectId);
    if (!project) return res.status(404).json({ error: 'Không tìm thấy dự án' });

    const scenesFolder = path.join(project.folderPath, 'scenes');
    if (!fs.existsSync(scenesFolder)) {
      return res.status(400).json({ error: 'Thư mục scenes của dự án chưa được khởi tạo' });
    }

    // Try reading image_prompts.txt to get duration per scene
    const promptsFilePath = path.join(project.folderPath, 'image_prompts.txt');
    let promptScenes: any[] = [];
    if (fs.existsSync(promptsFilePath)) {
      promptScenes = parseImagePromptsContent(fs.readFileSync(promptsFilePath, 'utf-8'));
    }

    const validExts = ['.jpg', '.jpeg', '.png', '.webp'];
    const entries = fs.readdirSync(scenesFolder);
    entries.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    const images: any[] = [];
    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const fullPath = path.join(scenesFolder, entry);
      const stat = fs.statSync(fullPath);
      if (stat.isFile() && validExts.includes(path.extname(entry).toLowerCase())) {
        // Find matching duration if present
        let duration = 4;
        const matched = promptScenes.find((p) => entry.includes(p.indexStr) || entry.includes(p.filename));
        if (matched && matched.estimatedDurationSeconds > 0) {
          duration = matched.estimatedDurationSeconds;
        }

        images.push({
          id: `proj_${idx}_${Date.now()}`,
          originalName: entry,
          fileName: entry,
          filePath: fullPath,
          size: stat.size,
          duration,
          previewUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(fullPath)}`,
        });
      }
    }

    // Also check if project has audio (step2_audio -> audio.mp3 -> any .mp3 in project root)
    let audioInfo: any = null;
    const configuredAudio = project.steps.step2_audio.fileName?.trim();
    let resolvedAudioPath = '';

    if (configuredAudio) {
      const candidate = path.join(project.folderPath, configuredAudio);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        resolvedAudioPath = candidate;
      }
    }

    if (!resolvedAudioPath) {
      const defaultAudio = path.join(project.folderPath, 'audio.mp3');
      if (fs.existsSync(defaultAudio) && fs.statSync(defaultAudio).isFile()) {
        resolvedAudioPath = defaultAudio;
      }
    }

    if (!resolvedAudioPath && fs.existsSync(project.folderPath)) {
      const mp3Files = fs
        .readdirSync(project.folderPath)
        .filter((entry) => entry.toLowerCase().endsWith('.mp3'))
        .map((entry) => {
          const fullPath = path.join(project.folderPath, entry);
          const stat = fs.statSync(fullPath);
          return { fullPath, mtimeMs: stat.mtimeMs, isFile: stat.isFile() };
        })
        .filter((item) => item.isFile)
        .sort((a, b) => b.mtimeMs - a.mtimeMs);

      if (mp3Files.length > 0) {
        resolvedAudioPath = mp3Files[0].fullPath;
      }
    }

    if (resolvedAudioPath) {
      const audioFilename = path.basename(resolvedAudioPath);
      const dur = await getMediaDuration(resolvedAudioPath);
      audioInfo = {
        originalName: audioFilename,
        fileName: audioFilename,
        filePath: resolvedAudioPath,
        durationSeconds: dur,
        streamUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(resolvedAudioPath)}`,
      };
    }

    // Check if project has subtitles.srt
    let subtitles: any[] = [];
    const srtPath = path.join(project.folderPath, 'subtitles.srt');
    if (fs.existsSync(srtPath)) {
      try {
        const srtRaw = fs.readFileSync(srtPath, 'utf-8');
        const parsed = parseSrt(srtRaw);
        subtitles = parsed.cues || [];
      } catch (srtErr) {
        console.warn('Cannot parse subtitles.srt:', srtErr);
      }
    }

    res.json({
      success: true,
      projectTitle: project.title,
      projectFolder: project.folderPath,
      images,
      audio: audioInfo,
      subtitles,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/render-slideshow - SSE streaming render
router.post('/render-slideshow', async (req: Request, res: Response) => {
  const {
    images, // array of { filePath: string, duration?: number }
    audioFilePath,
    watermark, // { filePath, position, scalePercent, margin, opacity }
    resolution = '1920x1080',
    fps = 30,
    outputFilename = `slideshow_${Date.now()}.mp4`,
  } = req.body;

  if (!images || !Array.isArray(images) || images.length === 0) {
    return res.status(400).json({ error: 'Danh sách ảnh không được để trống' });
  }

  // Setup SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendSSE = (data: any) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendSSE({ type: 'start', message: `Bắt đầu ghép video từ ${images.length} ảnh (${resolution} @ ${fps}fps)...` });

  try {
    const outputDir = await getToolsOutputDirectory();

    const cleanOutputFilename = outputFilename.endsWith('.mp4') ? outputFilename : `${outputFilename}.mp4`;

    const renderResult = await assembleCustomImageSlideshow({
      outputFolderPath: outputDir,
      outputFilename: cleanOutputFilename,
      items: images.map((img: any) => ({
        filePath: img.filePath,
        duration: typeof img.duration === 'number' && img.duration > 0 ? img.duration : 4,
      })),
      audioFilePath: audioFilePath && fs.existsSync(audioFilePath) ? audioFilePath : null,
      watermark:
        watermark && watermark.filePath && fs.existsSync(watermark.filePath)
          ? {
              filePath: watermark.filePath,
              position: watermark.position || 'bottom-right',
              scalePercent: Number(watermark.scalePercent) || 15,
              margin: typeof watermark.margin === 'number' ? watermark.margin : 24,
              offsetX: typeof watermark.offsetX === 'number' ? watermark.offsetX : 24,
              offsetY: typeof watermark.offsetY === 'number' ? watermark.offsetY : 30,
              opacity: typeof watermark.opacity === 'number' ? watermark.opacity : 1.0,
            }
          : null,
      resolution: resolution === '1080x1920' ? '1080x1920' : '1920x1080',
      fps: Number(fps) || 30,
      onLog: (line) => {
        sendSSE({ type: 'log', message: line });
      },
      onProgress: (percent, current, total) => {
        sendSSE({ type: 'progress', percent, current, total });
      },
    });

    if (renderResult.success && renderResult.outputPath) {
      sendSSE({
        type: 'complete',
        message: 'Ghép video hoàn tất!',
        outputPath: renderResult.outputPath,
        fileName: cleanOutputFilename,
        streamUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(renderResult.outputPath)}`,
      });
    } else {
      sendSSE({
        type: 'error',
        message: renderResult.error || 'Có lỗi xảy ra trong quá trình render video',
      });
    }
  } catch (err: any) {
    sendSSE({
      type: 'error',
      message: err.message || 'Lỗi hệ thống khi ghép video',
    });
  } finally {
    res.end();
  }
});

// GET /api/tools/stream-file - Stream media or image with HTTP Range support
router.get('/stream-file', (req: Request, res: Response) => {
  try {
    const filePath = req.query.filePath ? String(req.query.filePath) : '';
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).send('Không tìm thấy file');
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    const ext = path.extname(filePath).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.mp4') contentType = 'video/mp4';
    else if (ext === '.mp3') contentType = 'audio/mpeg';
    else if (ext === '.wav') contentType = 'audio/wav';
    else if (ext === '.m4a') contentType = 'audio/mp4';
    else if (['.jpg', '.jpeg'].includes(ext)) contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.webp') contentType = 'image/webp';
    else if (ext === '.gif') contentType = 'image/gif';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const file = fs.createReadStream(filePath, { start, end });
      const head = {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': contentType,
      };
      res.writeHead(206, head);
      file.pipe(res);
    } else {
      const head = {
        'Content-Length': fileSize,
        'Content-Type': contentType,
      };
      res.writeHead(200, head);
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err: any) {
    res.status(500).send(err.message);
  }
});

// POST /api/tools/save-to-project - Copy rendered video to project's raw_slideshow.mp4 or final_video.mp4
router.post('/save-to-project', async (req: Request, res: Response) => {
  try {
    const { sourceVideoPath, projectId, asFinalVideo = false } = req.body;
    if (!sourceVideoPath || !fs.existsSync(sourceVideoPath)) {
      return res.status(400).json({ error: 'File video nguồn không tồn tại' });
    }

    const project = await VideoProject.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án' });
    }

    if (asFinalVideo) {
      const finalDestPath = path.join(project.folderPath, 'final_video.mp4');
      fs.copyFileSync(sourceVideoPath, finalDestPath);
      project.steps.step7_finalVideo.completed = true;
      project.steps.step7_finalVideo.fileName = 'final_video.mp4';
      project.steps.step6_assembledVideo.completed = true;
      project.steps.step6_assembledVideo.fileName = 'raw_slideshow.mp4';
      await project.save();
      const syncRes = await syncProjectWithDisk(projectId);

      return res.json({
        success: true,
        message: `Đã lưu video thành công vào Bước Video Thành Phẩm của dự án "${project.title}"!`,
        project: syncRes.project || project,
      });
    }

    const destPath = path.join(project.folderPath, 'raw_slideshow.mp4');
    fs.copyFileSync(sourceVideoPath, destPath);

    project.steps.step6_assembledVideo.completed = true;
    project.steps.step6_assembledVideo.fileName = 'raw_slideshow.mp4';
    await project.save();
    const syncRes = await syncProjectWithDisk(projectId);

    res.json({
      success: true,
      message: `Đã lưu video vào Bước 6 của dự án "${project.title}"!`,
      project: syncRes.project || project,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/open-output-folder - Open tools output folder in explorer
router.post('/open-output-folder', async (req: Request, res: Response) => {
  try {
    const { folderPath } = req.body;
    const target = folderPath && fs.existsSync(folderPath) ? folderPath : await getToolsOutputDirectory();
    const ok = await openInExplorer(target);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const SUPPORTED_WATERMARK_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp']);

function normalizeWatermarkOptions(body: any): {
  mode: WatermarkMode;
  algorithm: WatermarkAlgorithm;
  customBox?: ICustomBoxPercent;
  paddingPx?: number;
  grainStrength: number;
} {
  const validModes: WatermarkMode[] = ['auto', 'gemini-sparkle', 'flow-ai', 'custom'];
  const validAlgos: WatermarkAlgorithm[] = [
    'auto',
    'lama-inpaint',
    'reverse-alpha',
    'smart-inpaint',
    'ffmpeg-delogo',
  ];

  const mode: WatermarkMode = validModes.includes(body?.mode) ? body.mode : 'auto';
  const algorithm: WatermarkAlgorithm = validAlgos.includes(body?.algorithm) ? body.algorithm : 'auto';
  const paddingPx = typeof body?.paddingPx === 'number' && !Number.isNaN(body.paddingPx)
    ? Math.max(0, Math.min(24, Math.round(body.paddingPx)))
    : undefined;
  const grainStrength = typeof body?.grainStrength === 'number' && !Number.isNaN(body.grainStrength)
    ? Math.max(0, Math.min(1, body.grainStrength))
    : 0.75;

  let customBox: ICustomBoxPercent | undefined;
  if (body?.customBox && typeof body.customBox === 'object') {
    const { x, y, width, height } = body.customBox;
    if (
      typeof x === 'number' &&
      typeof y === 'number' &&
      typeof width === 'number' &&
      typeof height === 'number'
    ) {
      customBox = { x, y, width, height };
    }
  }

  return { mode, algorithm, customBox, paddingPx, grainStrength };
}

function cleanupOldWatermarkPreviews(previewDir: string, maxKeep: number = 20): void {
  try {
    const files = fs
      .readdirSync(previewDir)
      .map((name) => {
        const fullPath = path.join(previewDir, name);
        return { fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (let i = maxKeep; i < files.length; i++) {
      fs.unlinkSync(files[i].fullPath);
    }
  } catch {
    // Non-critical cleanup
  }
}

// POST /api/tools/remove-watermark/preview - Generate preview on a single image
router.post('/remove-watermark/preview', async (req: Request, res: Response) => {
  try {
    const { filePath, contextFilePaths } = req.body;
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return res.status(400).json({ error: 'File ảnh không tồn tại' });
    }

    const ext = path.extname(filePath).toLowerCase();
    if (!SUPPORTED_WATERMARK_EXTS.has(ext)) {
      return res.status(400).json({ error: `Định dạng ảnh chưa hỗ trợ: ${ext}` });
    }

    const outputDir = await getToolsOutputDirectory();
    const previewDir = path.join(outputDir, '_watermark_previews');
    if (!fs.existsSync(previewDir)) {
      fs.mkdirSync(previewDir, { recursive: true });
    }

    const outExt = ext === '.bmp' ? '.png' : ext;
    const outPath = path.join(
      previewDir,
      `preview_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${outExt}`
    );

    const sanitizedContext = Array.isArray(contextFilePaths)
      ? contextFilePaths
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .filter((p) => SUPPORTED_WATERMARK_EXTS.has(path.extname(p).toLowerCase()))
      : undefined;

    const options = normalizeWatermarkOptions(req.body);
    const result = await removeWatermarkFromImage(filePath, outPath, {
      ...options,
      contextFilePaths: sanitizedContext,
    });
    if (!result.success || !result.outputPath) {
      return res.status(500).json({ error: result.error || 'Không thể xử lý ảnh xem trước' });
    }

    cleanupOldWatermarkPreviews(previewDir, 20);

    res.json({
      success: true,
      previewUrl: `/api/tools/stream-file?filePath=${encodeURIComponent(result.outputPath)}`,
      outputPath: result.outputPath,
      region: result.region,
      skipped: result.skipped,
      skipReason: result.skipReason,
      confidence: result.confidence,
      processingMs: result.processingMs,
    });
  } catch (err: any) {
    console.error('Error previewing watermark removal:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/remove-watermark/detect-batch - Lock watermark region using multi-image consensus
router.post('/remove-watermark/detect-batch', async (req: Request, res: Response) => {
  try {
    const { filePaths } = req.body;
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      return res.status(400).json({ error: 'Danh sách file ảnh cần phân tích đang trống' });
    }

    const sanitizedPaths = filePaths
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .filter((p) => SUPPORTED_WATERMARK_EXTS.has(path.extname(p).toLowerCase()));

    if (sanitizedPaths.length === 0) {
      return res.status(400).json({ error: 'Không có file ảnh hợp lệ nào để phân tích' });
    }

    const options = normalizeWatermarkOptions(req.body);
    const detectRes = await detectBatchConsensusWatermark(
      sanitizedPaths,
      options.mode,
      options.algorithm,
      options.paddingPx
    );

    res.json(detectRes);
  } catch (err: any) {
    console.error('Error detecting batch watermark consensus:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/remove-watermark/batch - Remove watermark from multiple images
router.post('/remove-watermark/batch', async (req: Request, res: Response) => {
  try {
    const { filePaths, projectId, outputMode = 'output-folder', createBackup = true } = req.body;

    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      return res.status(400).json({ error: 'Danh sách file ảnh cần xử lý đang trống' });
    }

    const sanitizedPaths = filePaths
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .filter((p) => SUPPORTED_WATERMARK_EXTS.has(path.extname(p).toLowerCase()));

    if (sanitizedPaths.length === 0) {
      return res.status(400).json({ error: 'Không có file ảnh hợp lệ nào trong danh sách' });
    }

    let projectFolderPath: string | undefined;
    if (outputMode === 'overwrite-project') {
      if (!projectId || typeof projectId !== 'string') {
        return res.status(400).json({ error: 'Thiếu projectId khi chọn ghi đè ảnh dự án' });
      }
      const project = await VideoProject.findById(projectId);
      if (!project) {
        return res.status(404).json({ error: 'Không tìm thấy dự án' });
      }
      projectFolderPath = project.folderPath;
    }

    const baseOutDir = await getToolsOutputDirectory();
    const batchOutDir = path.join(baseOutDir, `cleaned_images_${Date.now()}`);
    const options = normalizeWatermarkOptions(req.body);

    const batchRes = await batchRemoveWatermarks({
      filePaths: sanitizedPaths,
      outputMode: outputMode === 'overwrite-project' ? 'overwrite-project' : 'output-folder',
      outputDir: batchOutDir,
      projectFolderPath,
      createBackup: Boolean(createBackup),
      options,
    });

    if (outputMode === 'overwrite-project' && projectId) {
      await syncProjectWithDisk(projectId);
    }

    res.json({
      success: batchRes.success,
      processedCount: batchRes.processedCount,
      skippedCount: batchRes.skippedCount,
      failedCount: batchRes.failedCount,
      outputFolder: batchRes.outputFolder,
      backupFolder: batchRes.backupFolder,
      consensusRegions: batchRes.consensusRegions,
      results: batchRes.results,
    });
  } catch (err: any) {
    console.error('Error batch removing watermarks:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/remove-watermark/batch-stream - Remove watermark from multiple images with SSE progress
router.post('/remove-watermark/batch-stream', async (req: Request, res: Response) => {
  const { filePaths, projectId, outputMode = 'output-folder', createBackup = true } = req.body;

  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    return res.status(400).json({ error: 'Danh sách file ảnh cần xử lý đang trống' });
  }

  const sanitizedPaths = filePaths
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    .filter((p) => SUPPORTED_WATERMARK_EXTS.has(path.extname(p).toLowerCase()));

  if (sanitizedPaths.length === 0) {
    return res.status(400).json({ error: 'Không có file ảnh hợp lệ nào trong danh sách' });
  }

  let projectFolderPath: string | undefined;
  try {
    if (outputMode === 'overwrite-project') {
      if (!projectId || typeof projectId !== 'string') {
        return res.status(400).json({ error: 'Thiếu projectId khi chọn ghi đè ảnh dự án' });
      }
      const project = await VideoProject.findById(projectId);
      if (!project) {
        return res.status(404).json({ error: 'Không tìm thấy dự án' });
      }
      projectFolderPath = project.folderPath;
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded && !abortController.signal.aborted) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    const baseOutDir = await getToolsOutputDirectory();
    const batchOutDir = path.join(baseOutDir, `cleaned_images_${Date.now()}`);
    const options = normalizeWatermarkOptions(req.body);

    sendEvent({
      type: 'start',
      total: sanitizedPaths.length,
      message: `Bắt đầu xử lý ${sanitizedPaths.length} ảnh...`,
    });

    const batchRes = await batchRemoveWatermarks({
      filePaths: sanitizedPaths,
      outputMode: outputMode === 'overwrite-project' ? 'overwrite-project' : 'output-folder',
      outputDir: batchOutDir,
      projectFolderPath,
      createBackup: Boolean(createBackup),
      options,
      signal: abortController.signal,
      onProgress: (evt) => {
        sendEvent({
          type: 'progress',
          ...evt,
        });
      },
    });

    if (outputMode === 'overwrite-project' && projectId && batchRes.processedCount > 0) {
      await syncProjectWithDisk(projectId);
    }

    if (!res.writableEnded) {
      sendEvent({
        type: 'complete',
        result: {
          success: batchRes.success,
          processedCount: batchRes.processedCount,
          skippedCount: batchRes.skippedCount,
          failedCount: batchRes.failedCount,
          cancelled: batchRes.cancelled,
          outputFolder: batchRes.outputFolder,
          backupFolder: batchRes.backupFolder,
          consensusRegions: batchRes.consensusRegions,
          results: batchRes.results,
        },
      });
      res.end();
    }
  } catch (err: any) {
    console.error('Error streaming batch watermark removal:', err);
    if (!res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({ type: 'error', error: err.message || 'Lỗi xử lý hàng loạt' })}\n\n`
      );
      res.end();
    }
  }
});

// GET /api/tools/remove-watermark/lama-status - Check local LaMa ONNX model availability & provider
router.get('/remove-watermark/lama-status', async (_req: Request, res: Response) => {
  try {
    res.json(await getLamaModelStatus());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/tools/remove-watermark/download-lama - Download lama_fp32.onnx to configured path
router.post('/remove-watermark/download-lama', async (_req: Request, res: Response) => {
  try {
    const status = await downloadLamaModel();
    res.json(status);
  } catch (err: any) {
    console.error('Error downloading LaMa model:', err);
    res.status(500).json({ error: err.message || 'Lỗi tải model LaMa ONNX' });
  }
});

export default router;
