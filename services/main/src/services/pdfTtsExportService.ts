import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import {
  extractChapterText,
  IPdfChapterItem,
  IPdfTextCleanOptions,
} from './pdfChapterService.js';
import { getBinaries } from './ffmpegService.js';

const TTS_BASE_URL = 'http://127.0.0.1:8000';

export interface IPdfTtsConfig {
  model: string;
  speaker?: string;
  language?: string;
  pauseDuration?: number;
  targetLufs?: number | null;
  outputFormat: 'mp3' | 'wav';
  chunkSizeWords?: number;
  exportSrt?: boolean;
}

export interface IPdfBatchExportRequest {
  filePath: string;
  chapters: IPdfChapterItem[];
  outputDir: string;
  cleanOptions: IPdfTextCleanOptions;
  ttsConfig: IPdfTtsConfig;
  skipExisting?: boolean;
  mergeIntoSingleFile?: boolean;
  mergedFileName?: string;
  editedTexts?: Record<number, string>;
}

export interface IPdfChapterExportStatus {
  chapterIndex: number;
  title: string;
  status: 'pending' | 'processing' | 'completed' | 'skipped' | 'failed' | 'cancelled';
  outputFile?: string;
  error?: string;
  ttsProgress?: number;
}

export interface IPdfBatchExportJob {
  jobId: string;
  filePath: string;
  outputDir: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  totalChapters: number;
  completedChapters: number;
  currentChapterIndex: number | null;
  currentChapterTitle: string | null;
  mergedOutputFile?: string;
  error?: string;
  chapters: IPdfChapterExportStatus[];
  createdAt: string;
  updatedAt: string;
}

const exportJobs = new Map<string, IPdfBatchExportJob>();
const cancelledJobs = new Set<string>();
const activeTtsTasks = new Map<string, string>(); // jobId -> ttsTaskId

export function sanitizeFileName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
}

export function buildChapterAudioFileName(
  chapter: Pick<IPdfChapterItem, 'index' | 'title'>,
  outputFormat: 'mp3' | 'wav'
): string {
  const padded = String(chapter.index).padStart(4, '0');
  const safeTitle = sanitizeFileName(chapter.title) || `Chuong_${chapter.index}`;
  return `${padded}_${safeTitle}.${outputFormat}`;
}

export function checkExportedChapters(
  outputDir: string,
  chapters: Array<Pick<IPdfChapterItem, 'index' | 'title'>>,
  outputFormat: 'mp3' | 'wav' = 'mp3'
): Record<number, string> {
  const result: Record<number, string> = {};
  if (!outputDir || !fs.existsSync(outputDir)) {
    return result;
  }

  for (const ch of chapters) {
    const fileName = buildChapterAudioFileName(ch, outputFormat);
    const fullPath = path.join(outputDir, fileName);
    if (fs.existsSync(fullPath)) {
      result[ch.index] = fullPath;
    }
  }
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function synthesizeSingleTextToFile(
  jobId: string,
  text: string,
  targetAudioPath: string,
  ttsConfig: IPdfTtsConfig,
  onProgress?: (progress: number) => void
): Promise<void> {
  const form = new FormData();
  form.append('text', text);
  if (ttsConfig.model) form.append('model', ttsConfig.model);
  if (ttsConfig.speaker) form.append('speaker', ttsConfig.speaker);
  if (ttsConfig.language) form.append('language', ttsConfig.language);
  if (ttsConfig.pauseDuration !== undefined) {
    form.append('pause_duration', String(ttsConfig.pauseDuration));
  }
  form.append('enable_chunking', 'true');
  form.append('chunk_size_words', String(ttsConfig.chunkSizeWords || 80));
  form.append('output_format', ttsConfig.outputFormat);
  if (ttsConfig.targetLufs !== undefined && ttsConfig.targetLufs !== null) {
    form.append('target_lufs', String(ttsConfig.targetLufs));
  }

  const startRes = await fetch(`${TTS_BASE_URL}/api/synthesize`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  if (!startRes.ok) {
    const errData: any = await startRes.json().catch(() => ({}));
    throw new Error(errData.detail || `TTS service trả về lỗi HTTP ${startRes.status}`);
  }

  const startData = (await startRes.json()) as { task_id: string };
  const taskId = startData.task_id;
  activeTtsTasks.set(jobId, taskId);

  try {
    while (true) {
      if (cancelledJobs.has(jobId)) {
        await fetch(`${TTS_BASE_URL}/api/tasks/${taskId}/cancel`, {
          method: 'POST',
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
        throw new Error('JOB_CANCELLED');
      }

      const statusRes = await fetch(`${TTS_BASE_URL}/api/tasks/${taskId}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!statusRes.ok) {
        throw new Error(`Không kiểm tra được trạng thái TTS task ${taskId}`);
      }

      const taskData = (await statusRes.json()) as {
        status: string;
        progress?: number;
        error?: string;
      };

      if (typeof taskData.progress === 'number' && onProgress) {
        onProgress(taskData.progress);
      }

      if (taskData.status === 'completed') {
        break;
      }
      if (taskData.status === 'failed') {
        throw new Error(taskData.error || 'TTS xử lý thất bại');
      }
      if (taskData.status === 'cancelled') {
        throw new Error('JOB_CANCELLED');
      }

      await sleep(1000);
    }

    const downloadRes = await fetch(
      `${TTS_BASE_URL}/api/download/${taskId}/${ttsConfig.outputFormat}`,
      { signal: AbortSignal.timeout(30000) }
    );
    if (!downloadRes.ok) {
      throw new Error(`Không tải được file audio (${ttsConfig.outputFormat}) từ TTS service`);
    }

    const audioBuffer = Buffer.from(await downloadRes.arrayBuffer());
    fs.writeFileSync(targetAudioPath, audioBuffer);

    if (ttsConfig.exportSrt) {
      try {
        const srtRes = await fetch(`${TTS_BASE_URL}/api/download/${taskId}/srt`, {
          signal: AbortSignal.timeout(10000),
        });
        if (srtRes.ok) {
          const srtText = await srtRes.text();
          const srtPath = targetAudioPath.replace(/\.(mp3|wav)$/i, '.srt');
          fs.writeFileSync(srtPath, srtText, 'utf-8');
        }
      } catch {
        // SRT export is optional
      }
    }
  } finally {
    activeTtsTasks.delete(jobId);
  }
}

export async function mergeAudioFilesWithFfmpeg(
  inputFiles: string[],
  outputFile: string
): Promise<void> {
  const { ffmpegAvailable, ffmpegPath } = getBinaries();
  if (!ffmpegAvailable || !ffmpegPath) {
    throw new Error('Không tìm thấy ffmpeg để gộp file audio');
  }

  const listFile = `${outputFile}.concat.txt`;
  const listContent = inputFiles
    .map((f) => `file '${f.replace(/'/g, "'\\''")}'`)
    .join('\n');
  fs.writeFileSync(listFile, listContent, 'utf-8');

  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(ffmpegPath, [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listFile,
        '-c',
        'copy',
        outputFile,
      ]);

      let stderr = '';
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`ffmpeg concat thất bại (code ${code}): ${stderr.slice(-300)}`));
        }
      });

      proc.on('error', reject);
    });
  } finally {
    if (fs.existsSync(listFile)) {
      fs.unlinkSync(listFile);
    }
  }
}

async function runBatchExportJob(
  jobId: string,
  req: IPdfBatchExportRequest
): Promise<void> {
  const job = exportJobs.get(jobId);
  if (!job) return;

  job.status = 'processing';
  job.updatedAt = new Date().toISOString();

  if (!fs.existsSync(req.outputDir)) {
    fs.mkdirSync(req.outputDir, { recursive: true });
  }

  const exportedFilesForMerge: string[] = [];

  try {
    for (let i = 0; i < req.chapters.length; i++) {
      const chapter = req.chapters[i];
      const chapterState = job.chapters[i];

      if (cancelledJobs.has(jobId)) {
        chapterState.status = 'cancelled';
        continue;
      }

      job.currentChapterIndex = chapter.index;
      job.currentChapterTitle = chapter.title;
      job.updatedAt = new Date().toISOString();

      const fileName = buildChapterAudioFileName(chapter, req.ttsConfig.outputFormat);
      const targetPath = path.join(req.outputDir, fileName);

      if (req.skipExisting && fs.existsSync(targetPath)) {
        chapterState.status = 'skipped';
        chapterState.outputFile = targetPath;
        job.completedChapters++;
        exportedFilesForMerge.push(targetPath);
        job.updatedAt = new Date().toISOString();
        continue;
      }

      chapterState.status = 'processing';
      chapterState.ttsProgress = 0;

      try {
        let text = req.editedTexts?.[chapter.index];
        if (text === undefined) {
          const extracted = await extractChapterText(
            req.filePath,
            chapter.startPage,
            chapter.endPage,
            req.cleanOptions,
            chapter.startLineIndex,
            chapter.endLineIndex
          );
          text = extracted.cleanedText;
        }

        if (!text || !text.trim()) {
          chapterState.status = 'skipped';
          chapterState.error = 'Chương không có nội dung văn bản';
          job.completedChapters++;
          continue;
        }

        await synthesizeSingleTextToFile(
          jobId,
          text,
          targetPath,
          req.ttsConfig,
          (progress) => {
            chapterState.ttsProgress = progress;
            job.updatedAt = new Date().toISOString();
          }
        );

        chapterState.status = 'completed';
        chapterState.ttsProgress = 100;
        chapterState.outputFile = targetPath;
        job.completedChapters++;
        exportedFilesForMerge.push(targetPath);
      } catch (err: any) {
        if (err?.message === 'JOB_CANCELLED' || cancelledJobs.has(jobId)) {
          chapterState.status = 'cancelled';
          break;
        }
        chapterState.status = 'failed';
        chapterState.error = err?.message || 'Lỗi không xác định';
      }

      job.updatedAt = new Date().toISOString();
    }

    if (cancelledJobs.has(jobId)) {
      job.status = 'cancelled';
    } else {
      if (req.mergeIntoSingleFile && exportedFilesForMerge.length > 1) {
        const baseName = sanitizeFileName(
          req.mergedFileName || `${path.basename(req.filePath, '.pdf')}_merged`
        );
        const mergedPath = path.join(
          req.outputDir,
          `${baseName}.${req.ttsConfig.outputFormat}`
        );
        await mergeAudioFilesWithFfmpeg(exportedFilesForMerge, mergedPath);
        job.mergedOutputFile = mergedPath;
      }

      const hasFailure = job.chapters.some((c) => c.status === 'failed');
      const hasSuccess = job.chapters.some(
        (c) => c.status === 'completed' || c.status === 'skipped'
      );
      job.status = hasFailure && !hasSuccess ? 'failed' : 'completed';
    }
  } catch (err: any) {
    job.status = cancelledJobs.has(jobId) ? 'cancelled' : 'failed';
    job.error = err?.message || 'Lỗi khi chạy batch export TTS';
  } finally {
    job.currentChapterIndex = null;
    job.currentChapterTitle = null;
    job.updatedAt = new Date().toISOString();
    cancelledJobs.delete(jobId);
  }
}

export function startPdfBatchExportJob(req: IPdfBatchExportRequest): IPdfBatchExportJob {
  const jobId = crypto.randomUUID();
  const now = new Date().toISOString();

  const job: IPdfBatchExportJob = {
    jobId,
    filePath: req.filePath,
    outputDir: req.outputDir,
    status: 'pending',
    totalChapters: req.chapters.length,
    completedChapters: 0,
    currentChapterIndex: null,
    currentChapterTitle: null,
    chapters: req.chapters.map((ch) => ({
      chapterIndex: ch.index,
      title: ch.title,
      status: 'pending',
    })),
    createdAt: now,
    updatedAt: now,
  };

  exportJobs.set(jobId, job);

  // Fire-and-forget background queue execution
  void runBatchExportJob(jobId, req);

  return job;
}

export function getPdfBatchExportJob(jobId: string): IPdfBatchExportJob | null {
  return exportJobs.get(jobId) || null;
}

export async function cancelPdfBatchExportJob(jobId: string): Promise<boolean> {
  const job = exportJobs.get(jobId);
  if (!job) return false;

  cancelledJobs.add(jobId);
  const ttsTaskId = activeTtsTasks.get(jobId);
  if (ttsTaskId) {
    await fetch(`${TTS_BASE_URL}/api/tasks/${ttsTaskId}/cancel`, {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  }
  return true;
}
