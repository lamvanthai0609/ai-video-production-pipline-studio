import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { VideoProject } from '../models/VideoProject.js';
import { AppSettings } from '../models/AppSettings.js';
import { PromptTemplate } from '../models/PromptTemplate.js';
import { ChatSession } from '../models/ChatSession.js';
import {
  syncProjectWithDisk,
  auditScenesFolder,
  createProjectFolderStructure,
  parseImagePromptsContent,
} from '../services/fileSystemService.js';
import { parseSrt } from '../services/srtParserService.js';
import { generateContentWithGemini, sendChatMessage } from '../services/geminiService.js';
import { generateImagePromptsInBatches } from '../services/imagePromptBatchService.js';
import { assembleSlideshowVideo, muxAudioAndVideo, getMediaDuration } from '../services/ffmpegService.js';
import { ImageGeneratorService } from '../services/imageGeneratorService.js';
import { resolveFlowProfile } from '../config.js';

const router = Router();

// Configure Multer storage to stream directly to project folder
const storage = multer.diskStorage({
  destination: async (req, _file, cb) => {
    try {
      const id = String(req.params.id);
      const project = await VideoProject.findById(id);
      if (!project) return cb(new Error('Project not found'), '');
      createProjectFolderStructure(project.folderPath);

      // Check if uploading to scenes folder
      if (req.path.includes('upload-scenes')) {
        const scenesDir = path.join(project.folderPath, 'scenes');
        if (!fs.existsSync(scenesDir)) fs.mkdirSync(scenesDir, { recursive: true });
        return cb(null, scenesDir);
      }

      cb(null, project.folderPath);
    } catch (err: any) {
      cb(err, '');
    }
  },
  filename: (req, file, cb) => {
    if (req.path.includes('upload-audio')) {
      const ext = path.extname(file.originalname).toLowerCase();
      // Keep .mp3 or original extension
      const safeName = ext === '.mp4' ? 'audio.mp4' : 'audio.mp3';
      cb(null, safeName);
    } else if (req.path.includes('upload-srt')) {
      cb(null, 'subtitles.srt');
    } else if (req.path.includes('upload-final-video')) {
      cb(null, 'final_video.mp4');
    } else if (req.path.includes('upload-thumbnail')) {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `thumbnail${ext}`);
    } else {
      // Scene images: preserve original filename (e.g. 001_[0000]-name.jpg)
      cb(null, file.originalname);
    }
  },
});

const upload = multer({ storage });

// POST /api/pipeline/:id/upload-audio - Step 2
router.post('/:id/upload-audio', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'No audio file uploaded' });

    const syncRes = await syncProjectWithDisk(id);
    res.json({
      success: true,
      fileName: req.file.filename,
      project: syncRes.project,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pipeline/:id/upload-srt - Step 3
router.post('/:id/upload-srt', upload.single('srt'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'No SRT file uploaded' });

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    // Parse SRT
    const srtPath = path.join(project.folderPath, req.file.filename);
    const content = fs.readFileSync(srtPath, 'utf-8');
    const parseResult = parseSrt(content);

    const syncRes = await syncProjectWithDisk(id);
    res.json({
      success: true,
      fileName: req.file.filename,
      cueCount: parseResult.cueCount,
      duration: parseResult.totalDurationSeconds,
      project: syncRes.project,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pipeline/:id/srt-info - Step 3 Subtitle Information
router.get('/:id/srt-info', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const srtPath = path.join(project.folderPath, 'subtitles.srt');
    if (!fs.existsSync(srtPath)) {
      return res.status(404).json({ error: 'subtitles.srt does not exist' });
    }

    const content = fs.readFileSync(srtPath, 'utf-8');
    const result = parseSrt(content);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Helper to extract clean prompt lines matching [STT]_[MMSS]-...jpg: ...
function extractPromptsFromText(text: string): string {
  if (!text) return '';
  const lines = text.split(/\r?\n/);
  const promptLines: string[] = [];
  const regex = /^\s*(\d{3})_\[?(\d{4})\]?-([^\s:]+\.(?:jpg|jpeg|png|webp))(?::|\s+-|\s+)?(.*)$/i;

  for (const line of lines) {
    const match = line.match(regex);
    if (match) {
      const index = match[1];
      const timestamp = match[2];
      const filename = match[3];
      const prompt = match[4].trim();
      promptLines.push(`${index}_[${timestamp}]-${filename}: ${prompt}`);
    }
  }
  return promptLines.join('\n');
}

// Helper to parse batch status and completion message
interface BatchStatus {
  currentBatch: number;
  totalBatches: number;
  timestampsInfo: string;
  isFinished: boolean;
  rawMessage?: string;
}

function parseBatchStatus(text: string): BatchStatus {
  const result: BatchStatus = {
    currentBatch: 0,
    totalBatches: 0,
    timestampsInfo: '',
    isFinished: false,
    rawMessage: text,
  };

  if (!text) return result;

  // Match: Batch 1 of 13 — timestamps 00:00 to 00:50
  // Or: Batch 1 / 13
  const batchMatch = text.match(/Batch\s*(\d+)\s*(?:of|\/)\s*(\d+)(?:\s*[—\-–:]\s*(?:timestamps?\s*)?([^\n\r]+))?/i);
  if (batchMatch) {
    result.currentBatch = parseInt(batchMatch[1], 10);
    result.totalBatches = parseInt(batchMatch[2], 10);
    if (batchMatch[3]) {
      result.timestampsInfo = batchMatch[3].trim();
    }
  }

  // Detect completion trigger
  const completionKeywords = [
    'all image prompts are now delivered',
    'one for every timestamp in your script',
    'combine all the prompts into one single downloadable text file',
    'đã tạo xong toàn bộ',
    'đã hoàn tất toàn bộ',
  ];

  const lower = text.toLowerCase();
  const foundKeyword = completionKeywords.some((kw) => lower.includes(kw));

  if (foundKeyword || (result.totalBatches > 0 && result.currentBatch >= result.totalBatches)) {
    result.isFinished = true;
  }

  return result;
}

// GET /api/pipeline/:id/image-prompts-session - Check existing image prompt session
router.get('/:id/image-prompts-session', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const session = await ChatSession.findOne({ projectId: id, type: 'IMAGE_PROMPT' }).sort({ updatedAt: -1 });

    if (!session) {
      return res.json({ exists: false });
    }

    const allPromptsList: string[] = [];
    let lastModelMessage = '';
    for (const msg of session.messages) {
      if (msg.role === 'model') {
        lastModelMessage = msg.content;
        const p = extractPromptsFromText(msg.content);
        if (p) allPromptsList.push(p);
      }
    }

    const accumulatedPrompts = allPromptsList.join('\n');
    const batchInfo = parseBatchStatus(lastModelMessage);
    if (session.status === 'APPROVED') {
      batchInfo.isFinished = true;
    }
    const scenes = parseImagePromptsContent(accumulatedPrompts);

    res.json({
      exists: true,
      sessionId: session._id,
      content: accumulatedPrompts,
      modelMessage: lastModelMessage,
      batchInfo,
      totalScenes: scenes.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function loadImagePromptGenerationContext(projectId: string, promptTemplateId?: string) {
  const project = await VideoProject.findById(projectId);
  if (!project) {
    const err = new Error('Project not found');
    (err as any).statusCode = 404;
    throw err;
  }

  const srtPath = path.join(project.folderPath, 'subtitles.srt');
  if (!fs.existsSync(srtPath)) {
    const err = new Error('File subtitles.srt chưa tồn tại. Vui lòng tải file SRT ở Bước 3 trước!');
    (err as any).statusCode = 400;
    throw err;
  }

  const srtContent = fs.readFileSync(srtPath, 'utf-8');
  const scriptPath = path.join(project.folderPath, 'script.txt');
  const scriptContent = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf-8') : '';

  let template = null;
  if (promptTemplateId) {
    template = await PromptTemplate.findById(promptTemplateId);
  }
  if (!template) {
    template = await PromptTemplate.findOne({ category: 'IMAGE_PROMPT' });
  }

  return { project, srtContent, scriptContent, template };
}

// POST /api/pipeline/:id/generate-image-prompts - Step 4 Auto-Batch Generation (Structured JSON)
router.post('/:id/generate-image-prompts', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { promptTemplateId, customPrompt, modelName, batchSize } = req.body;

    const { project, srtContent, scriptContent, template } = await loadImagePromptGenerationContext(
      id,
      promptTemplateId
    );

    await ChatSession.deleteMany({ projectId: project._id, type: 'IMAGE_PROMPT' });

    const promptsFilePath = path.join(project.folderPath, 'image_prompts.txt');
    let lastTimestampsInfo = '';

    const result = await generateImagePromptsInBatches({
      srtContent,
      scriptContent,
      projectTitle: project.title,
      templateContent: template?.content,
      customPrompt,
      modelName: modelName || 'gemini-3.5-flash',
      batchSize: typeof batchSize === 'number' ? batchSize : 20,
      onBatchComplete: async (progress) => {
        lastTimestampsInfo = progress.timestampsInfo;
        fs.writeFileSync(promptsFilePath, progress.accumulatedContent, 'utf-8');
        const scenes = parseImagePromptsContent(progress.accumulatedContent);
        project.steps.step4_imagePrompts.completed = progress.currentBatch >= progress.totalBatches;
        project.steps.step4_imagePrompts.fileName = 'image_prompts.txt';
        project.steps.step4_imagePrompts.totalExpectedScenes = scenes.length;
        await project.save();
      },
    });

    const batchSummaryFooter = `Batch ${result.totalBatches} of ${result.totalBatches} — timestamps ${lastTimestampsInfo}\nAll image prompts are now delivered.`;
    const session = await ChatSession.create({
      projectId: project._id,
      topicTitle: project.title,
      promptTemplateId: template?._id || undefined,
      modelUsed: modelName || 'gemini-3.5-flash',
      type: 'IMAGE_PROMPT',
      messages: [
        { role: 'user', content: `Auto-batch SRT (${result.cueCount} cues, ${result.totalBatches} batches)`, timestamp: new Date() },
        { role: 'model', content: `${result.content}\n\n${batchSummaryFooter}`, timestamp: new Date() },
      ],
      status: 'APPROVED',
    });

    const syncRes = await syncProjectWithDisk(id);

    res.json({
      success: true,
      sessionId: session._id,
      content: result.content,
      modelMessage: batchSummaryFooter,
      batchInfo: {
        currentBatch: result.totalBatches,
        totalBatches: result.totalBatches,
        timestampsInfo: lastTimestampsInfo,
        isFinished: true,
      },
      totalScenes: result.totalScenes,
      project: syncRes.project,
    });
  } catch (err: any) {
    console.error('Generate image prompts error:', err);
    const statusCode = err?.statusCode || 500;
    res.status(statusCode).json({ error: err.message || 'Lỗi khi tạo prompt ảnh từ SRT với Gemini' });
  }
});

// POST /api/pipeline/:id/generate-image-prompts-stream - Step 4 Auto-Batch SSE Stream
router.post('/:id/generate-image-prompts-stream', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { promptTemplateId, customPrompt, modelName, batchSize } = req.body || {};

  try {
    const { project, srtContent, scriptContent, template } = await loadImagePromptGenerationContext(
      id,
      promptTemplateId
    );

    const parsed = parseSrt(srtContent);
    if (parsed.cues.length === 0) {
      return res.status(400).json({ error: 'File subtitles.srt không có cue hợp lệ nào để tạo prompt.' });
    }

    const effectiveBatchSize = Math.max(1, Math.min(50, Math.floor(Number(batchSize)) || 20));
    const estimatedBatches = Math.ceil(parsed.cues.length / effectiveBatchSize);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    const sendSSE = (data: Record<string, unknown>) => {
      if (!aborted) {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      await ChatSession.deleteMany({ projectId: project._id, type: 'IMAGE_PROMPT' });

      sendSSE({
        type: 'start',
        totalBatches: estimatedBatches,
        cueCount: parsed.cues.length,
        message: `Đang khởi chạy tạo ${parsed.cues.length} prompt qua ${estimatedBatches} batch...`,
      });

      const promptsFilePath = path.join(project.folderPath, 'image_prompts.txt');
      let lastTimestampsInfo = '';

      const result = await generateImagePromptsInBatches({
        srtContent,
        scriptContent,
        projectTitle: project.title,
        templateContent: template?.content,
        customPrompt,
        modelName: modelName || 'gemini-3.5-flash',
        batchSize: effectiveBatchSize,
        onBatchComplete: async (progress) => {
          lastTimestampsInfo = progress.timestampsInfo;
          fs.writeFileSync(promptsFilePath, progress.accumulatedContent, 'utf-8');
          const scenes = parseImagePromptsContent(progress.accumulatedContent);
          project.steps.step4_imagePrompts.completed = progress.currentBatch >= progress.totalBatches;
          project.steps.step4_imagePrompts.fileName = 'image_prompts.txt';
          project.steps.step4_imagePrompts.totalExpectedScenes = scenes.length;
          await project.save();

          sendSSE({
            type: 'progress',
            currentBatch: progress.currentBatch,
            totalBatches: progress.totalBatches,
            timestampsInfo: progress.timestampsInfo,
            content: progress.accumulatedContent,
            totalScenes: progress.totalScenes,
            message: `Đã xong Batch ${progress.currentBatch}/${progress.totalBatches} (${progress.totalScenes} phân cảnh)`,
          });
        },
      });

      const batchSummaryFooter = `Batch ${result.totalBatches} of ${result.totalBatches} — timestamps ${lastTimestampsInfo}\nAll image prompts are now delivered.`;
      const session = await ChatSession.create({
        projectId: project._id,
        topicTitle: project.title,
        promptTemplateId: template?._id || undefined,
        modelUsed: modelName || 'gemini-3.5-flash',
        type: 'IMAGE_PROMPT',
        messages: [
          { role: 'user', content: `Auto-batch SRT (${result.cueCount} cues, ${result.totalBatches} batches)`, timestamp: new Date() },
          { role: 'model', content: `${result.content}\n\n${batchSummaryFooter}`, timestamp: new Date() },
        ],
        status: 'APPROVED',
      });

      const syncRes = await syncProjectWithDisk(id);

      sendSSE({
        type: 'done',
        sessionId: session._id,
        content: result.content,
        batchInfo: {
          currentBatch: result.totalBatches,
          totalBatches: result.totalBatches,
          timestampsInfo: lastTimestampsInfo,
          isFinished: true,
        },
        totalScenes: result.totalScenes,
        project: syncRes.project,
        message: `Hoàn tất toàn bộ ${result.totalBatches}/${result.totalBatches} batch (${result.totalScenes} phân cảnh)!`,
      });
    } catch (streamErr: any) {
      console.error('Generate image prompts stream error:', streamErr);
      sendSSE({
        type: 'error',
        error: streamErr?.message || 'Lỗi khi tạo prompt ảnh từ SRT với Gemini',
      });
    } finally {
      res.end();
    }
  } catch (err: any) {
    const statusCode = err?.statusCode || 500;
    res.status(statusCode).json({ error: err.message || 'Lỗi khi khởi tạo stream tạo prompt ảnh' });
  }
});

// POST /api/pipeline/:id/continue-image-prompts - Step 4 Continuation Next Batch ("next")
router.post('/:id/continue-image-prompts', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { continuationInstruction, message, modelName } = req.body;

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const session = await ChatSession.findOne({ projectId: project._id, type: 'IMAGE_PROMPT' }).sort({ updatedAt: -1 });

    const userMessage = (message || continuationInstruction || 'next').trim();

    if (!session || session.messages.length === 0) {
      return res.status(400).json({
        error: 'Chưa có phiên chat tạo prompt ảnh. Vui lòng bấm Bắt Đầu Render Batch 1 trước!',
      });
    }

    const history = session.messages.map((m) => ({
      role: m.role as 'user' | 'model',
      content: m.content,
    }));

    // Call Gemini with full conversation history
    const modelReply = await sendChatMessage(history, userMessage, modelName || session.modelUsed);

    session.messages.push({
      role: 'user',
      content: userMessage,
      timestamp: new Date(),
    });
    session.messages.push({
      role: 'model',
      content: modelReply,
      timestamp: new Date(),
    });
    await session.save();

    // Extract all prompts from all model messages in session
    const allPromptsList: string[] = [];
    for (const msg of session.messages) {
      if (msg.role === 'model') {
        const p = extractPromptsFromText(msg.content);
        if (p) allPromptsList.push(p);
      }
    }
    const accumulatedPrompts = allPromptsList.join('\n');

    const batchInfo = parseBatchStatus(modelReply);

    // Save accumulated prompts to image_prompts.txt
    const promptsFilePath = path.join(project.folderPath, 'image_prompts.txt');
    fs.writeFileSync(promptsFilePath, accumulatedPrompts, 'utf-8');

    const scenes = parseImagePromptsContent(accumulatedPrompts);
    project.steps.step4_imagePrompts.completed = batchInfo.isFinished;
    project.steps.step4_imagePrompts.totalExpectedScenes = scenes.length;
    await project.save();

    const syncRes = await syncProjectWithDisk(id);

    res.json({
      success: true,
      sessionId: session._id,
      content: accumulatedPrompts,
      newAddition: extractPromptsFromText(modelReply),
      modelMessage: modelReply,
      batchInfo,
      totalScenes: scenes.length,
      project: syncRes.project,
    });
  } catch (err: any) {
    console.error('Continue image prompts error:', err);
    res.status(500).json({ error: err.message || 'Lỗi khi tiếp tục render batch tiếp theo' });
  }
});

// GET /api/pipeline/:id/audit-scenes - Step 5 Smart Scene Auditor
router.get('/:id/audit-scenes', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const audit = auditScenesFolder(project.folderPath);

    // Update project state
    project.steps.step5_scenesFolder.presentCount = audit.presentCount;
    project.steps.step5_scenesFolder.missingIndices = audit.missingScenes.map((s) => s.index);
    project.steps.step5_scenesFolder.completed = audit.totalExpected > 0 && audit.missingCount === 0;
    await project.save();

    res.json(audit);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pipeline/:id/upload-scenes - Step 5 Drop multiple images to scenes/
router.post('/:id/upload-scenes', upload.array('scenes', 500), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const syncRes = await syncProjectWithDisk(id);
    const audit = auditScenesFolder(syncRes.project!.folderPath);
    res.json({
      success: true,
      uploadedCount: req.files ? (req.files as Express.Multer.File[]).length : 0,
      audit,
      project: syncRes.project,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const getRandomBotAvoidanceDelayMs = (): number => {
  return 10_000 + Math.floor(Math.random() * 5_001);
};

const abortableSleep = async (ms: number, isAborted: () => boolean): Promise<void> => {
  const stepMs = 250;
  let elapsed = 0;
  while (elapsed < ms && !isAborted()) {
    const chunk = Math.min(stepMs, ms - elapsed);
    await new Promise((resolve) => setTimeout(resolve, chunk));
    elapsed += chunk;
  }
};

// POST /api/pipeline/:id/generate-scenes - Step 5 Auto-generate missing scenes via Google Flow (SSE)
router.post('/:id/generate-scenes', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { sceneIndices, flowUrl, modelName, flowProfileId } = (req.body || {}) as {
    sceneIndices?: string[];
    flowUrl?: string;
    modelName?: string;
    flowProfileId?: string;
  };
  const selectedProfile = resolveFlowProfile(flowProfileId);

  try {
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const audit = auditScenesFolder(project.folderPath);
    if (audit.totalExpected === 0) {
      return res.status(400).json({ error: 'Không tìm thấy danh sách phân cảnh nào trong image_prompts.txt' });
    }

    const targets = Array.isArray(sceneIndices) && sceneIndices.length > 0
      ? audit.scenes.filter((s) => sceneIndices.includes(s.index))
      : audit.missingScenes;

    if (targets.length === 0) {
      return res.status(400).json({ error: 'Không có phân cảnh nào cần tạo ảnh.' });
    }

    const settings = await AppSettings.findOne();
    const resolvedFlowUrl = flowUrl || settings?.flowUrl || 'https://flow.google.com/';
    const resolvedModelName = modelName || settings?.flowModelName || undefined;

    const scenesDir = path.join(project.folderPath, 'scenes');
    if (!fs.existsSync(scenesDir)) {
      fs.mkdirSync(scenesDir, { recursive: true });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    const sendSSE = (data: Record<string, unknown>) => {
      if (!aborted) {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      }
    };

    const generator = new ImageGeneratorService({
      provider: 'google_flow',
      enabled: true,
    });

    sendSSE({
      type: 'start',
      total: targets.length,
      profileId: selectedProfile.id,
      message: `Bắt đầu tự động tạo ${targets.length} ảnh qua Google Flow (${selectedProfile.label} - cổng ${selectedProfile.port})...`,
    });

    let completedCount = 0;
    let failedCount = 0;
    let stoppedForAuth = false;
    let currentFlowProjectId = project.flowProjectId || '';
    let currentFlowProjectUrl = project.flowProjectUrl || '';

    for (let i = 0; i < targets.length; i++) {
      if (aborted) break;
      const scene = targets[i];
      const safeName = scene.expectedFilename.replace(/\.[^.]+$/, '.png');
      const outputPath = path.join(scenesDir, safeName);

      sendSSE({
        type: 'progress',
        current: i + 1,
        total: targets.length,
        sceneIndex: scene.index,
        filename: safeName,
        message: `Đang tạo cảnh #${scene.index} (${i + 1}/${targets.length})...`,
      });

      const result = await generator.generateImage({
        prompt: scene.prompt,
        outputPath,
        flowUrl: resolvedFlowUrl,
        flowProjectId: currentFlowProjectId || undefined,
        flowProjectUrl: currentFlowProjectUrl || undefined,
        modelName: resolvedModelName,
        flowServiceUrl: selectedProfile.url,
      });

      if (
        result.flowProjectId &&
        (result.flowProjectId !== currentFlowProjectId ||
          (result.flowProjectUrl && result.flowProjectUrl !== currentFlowProjectUrl))
      ) {
        currentFlowProjectId = result.flowProjectId;
        currentFlowProjectUrl = result.flowProjectUrl || currentFlowProjectUrl;
        project.flowProjectId = currentFlowProjectId;
        project.flowProjectUrl = currentFlowProjectUrl;
        await project.save();
      }

      if (result.success) {
        completedCount++;
        sendSSE({
          type: 'scene_done',
          current: i + 1,
          total: targets.length,
          sceneIndex: scene.index,
          filename: safeName,
          completedCount,
          flowProjectId: currentFlowProjectId || undefined,
        });

        if (i < targets.length - 1 && !aborted) {
          const delayMs = getRandomBotAvoidanceDelayMs();
          const delaySec = Math.round(delayMs / 1000);
          sendSSE({
            type: 'progress',
            current: i + 1,
            total: targets.length,
            sceneIndex: scene.index,
            filename: safeName,
            message: `Đã xong cảnh #${scene.index}. Chờ ${delaySec}s trước khi tạo cảnh tiếp theo để tránh báo bot...`,
          });
          await abortableSleep(delayMs, () => aborted);
        }
      } else if (result.needAuth) {
        stoppedForAuth = true;
        sendSSE({
          type: 'need_auth',
          sceneIndex: scene.index,
          error: result.error || 'Google Flow yêu cầu đăng nhập hoặc xác minh CAPTCHA.',
        });
        break;
      } else {
        failedCount++;
        sendSSE({
          type: 'scene_error',
          current: i + 1,
          total: targets.length,
          sceneIndex: scene.index,
          error: result.error || 'Tạo ảnh thất bại.',
        });
      }
    }

    const updatedAudit = auditScenesFolder(project.folderPath);
    project.steps.step5_scenesFolder.presentCount = updatedAudit.presentCount;
    project.steps.step5_scenesFolder.missingIndices = updatedAudit.missingScenes.map((s) => s.index);
    project.steps.step5_scenesFolder.completed =
      updatedAudit.totalExpected > 0 && updatedAudit.missingCount === 0;
    await project.save();

    sendSSE({
      type: 'complete',
      completedCount,
      failedCount,
      stoppedForAuth,
      flowProjectId: currentFlowProjectId || undefined,
      audit: updatedAudit,
    });
    res.end();
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
      res.end();
    }
  }
});

// POST /api/pipeline/:id/render-slideshow - Step 6 FFmpeg with SSE streaming
router.post('/:id/render-slideshow', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { allowMissingPlaceholders = false } = req.body;

  try {
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const audit = auditScenesFolder(project.folderPath);
    if (audit.totalExpected === 0) {
      return res.status(400).json({ error: 'Không tìm thấy danh sách phân cảnh nào trong image_prompts.txt' });
    }

    if (audit.missingCount > 0 && !allowMissingPlaceholders) {
      return res.status(400).json({
        error: `Còn thiếu ${audit.missingCount} ảnh. Bật tùy chọn "Vẫn ghép video (Chèn khung hình đen)" để render.`,
        missingCount: audit.missingCount,
      });
    }

    // Determine total media duration from audio or srt
    let mediaDuration = 0;
    const audioPath = path.join(project.folderPath, project.steps.step2_audio.fileName || 'audio.mp3');
    if (fs.existsSync(audioPath)) {
      mediaDuration = await getMediaDuration(audioPath);
    }
    if (mediaDuration <= 0) {
      const srtPath = path.join(project.folderPath, 'subtitles.srt');
      if (fs.existsSync(srtPath)) {
        const srtResult = parseSrt(fs.readFileSync(srtPath, 'utf-8'));
        mediaDuration = srtResult.totalDurationSeconds;
      }
    }

    // Setup SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendSSE = (data: any) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendSSE({ type: 'start', message: 'Bắt đầu quá trình render video ghép ảnh...' });

    const renderResult = await assembleSlideshowVideo({
      projectFolderPath: project.folderPath,
      scenes: audit.scenes,
      totalMediaDuration: mediaDuration,
      allowMissingPlaceholders: !!allowMissingPlaceholders,
      onLog: (line) => {
        sendSSE({ type: 'log', message: line });
      },
    });

    if (renderResult.success) {
      project.steps.step6_assembledVideo.completed = true;
      project.steps.step6_assembledVideo.hasBlackPlaceholders = audit.missingCount > 0;
      project.steps.step6_assembledVideo.fileName = 'raw_slideshow.mp4';
      await project.save();

      sendSSE({
        type: 'complete',
        success: true,
        fileName: 'raw_slideshow.mp4',
        hasBlackPlaceholders: audit.missingCount > 0,
      });
    } else {
      sendSSE({ type: 'error', error: renderResult.error });
    }

    res.end();
  } catch (err: any) {
    console.error('Render slideshow error:', err);
    res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
    res.end();
  }
});

// POST /api/pipeline/:id/upload-final-video - Step 7 Upload CapCut/Final
router.post('/:id/upload-final-video', upload.single('finalVideo'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'No video uploaded' });

    const syncRes = await syncProjectWithDisk(id);
    res.json({
      success: true,
      fileName: req.file.filename,
      project: syncRes.project,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pipeline/:id/mux-final-video - Step 7 Bonus Fast Mux Audio + Raw
router.post('/:id/mux-final-video', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const audioName = project.steps.step2_audio.fileName || 'audio.mp3';
    const rawVideoName = project.steps.step6_assembledVideo.fileName || 'raw_slideshow.mp4';

    const logs: string[] = [];
    const muxResult = await muxAudioAndVideo(project.folderPath, rawVideoName, audioName, (l) => logs.push(l));

    if (!muxResult.success) {
      return res.status(500).json({ error: muxResult.error, logs });
    }

    project.steps.step7_finalVideo.completed = true;
    project.steps.step7_finalVideo.fileName = 'final_video.mp4';
    await project.save();

    const syncRes = await syncProjectWithDisk(id);
    res.json({
      success: true,
      fileName: 'final_video.mp4',
      project: syncRes.project,
      logs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/pipeline/:id/video-info - Step 8 Update Video Info (title, description, tags)
router.put('/:id/video-info', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { videoTitle = '', videoDescription = '', tags = '' } = req.body;
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const existing = project.steps.step8_videoInfo || {
      completed: false,
      verifiedByUser: false,
      videoTitle: '',
      videoDescription: '',
      tags: '',
      thumbnailFileName: '',
    };

    const hasContent = Boolean(
      String(videoTitle).trim() ||
        String(videoDescription).trim() ||
        String(tags).trim() ||
        existing.thumbnailFileName
    );

    const isFullInfo = Boolean(
      String(videoTitle).trim() &&
        String(videoDescription).trim() &&
        String(tags).trim() &&
        existing.thumbnailFileName
    );

    project.steps.step8_videoInfo = {
      ...existing,
      videoTitle: String(videoTitle),
      videoDescription: String(videoDescription),
      tags: String(tags),
      completed: hasContent,
      verifiedByUser: isFullInfo ? true : existing.verifiedByUser,
    };
    await project.save();
    await project.populate('projectTypeId');

    res.json({ success: true, project });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pipeline/:id/upload-thumbnail - Step 8 Upload Thumbnail
router.post('/:id/upload-thumbnail', upload.single('thumbnail'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'No thumbnail image uploaded' });

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const existing = project.steps.step8_videoInfo || {
      completed: false,
      verifiedByUser: false,
      videoTitle: '',
      videoDescription: '',
      tags: '',
      thumbnailFileName: '',
    };

    project.steps.step8_videoInfo = {
      ...existing,
      thumbnailFileName: req.file.filename,
      completed: true,
    };
    await project.save();
    await project.populate('projectTypeId');

    res.json({
      success: true,
      fileName: req.file.filename,
      project,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
