import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execSync } from 'child_process';
import { ISceneItem } from '../types/index.js';

export interface IBinaryCheckResult {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegPath: string | null;
  ffprobePath: string | null;
}

export type VideoEncoderType = 'h264_nvenc' | 'h264_qsv' | 'h264_amf' | 'libx264';

let cachedBinaries: IBinaryCheckResult | null = null;
let cachedVideoEncoder: VideoEncoderType | null = null;
let encoderDetectPromise: Promise<VideoEncoderType> | null = null;

// Check local ./bin first, then fallback to system PATH (cached after first lookup)
export function getBinaries(): IBinaryCheckResult {
  if (cachedBinaries) {
    return cachedBinaries;
  }
  const rootBinDir = path.resolve(process.cwd(), '../../bin');
  const parentBinDir = path.resolve(process.cwd(), '../bin');
  const serverBinDir = path.resolve(process.cwd(), 'bin');

  const possibleFfmpeg = [
    path.join(rootBinDir, 'ffmpeg.exe'),
    path.join(parentBinDir, 'ffmpeg.exe'),
    path.join(serverBinDir, 'ffmpeg.exe'),
    path.join(rootBinDir, 'ffmpeg'),
    path.join(parentBinDir, 'ffmpeg'),
    path.join(serverBinDir, 'ffmpeg'),
  ];

  const possibleFfprobe = [
    path.join(rootBinDir, 'ffprobe.exe'),
    path.join(parentBinDir, 'ffprobe.exe'),
    path.join(serverBinDir, 'ffprobe.exe'),
    path.join(rootBinDir, 'ffprobe'),
    path.join(parentBinDir, 'ffprobe'),
    path.join(serverBinDir, 'ffprobe'),
  ];

  let ffmpegPath: string | null = null;
  let ffprobePath: string | null = null;

  for (const p of possibleFfmpeg) {
    if (fs.existsSync(p)) {
      ffmpegPath = p;
      break;
    }
  }

  for (const p of possibleFfprobe) {
    if (fs.existsSync(p)) {
      ffprobePath = p;
      break;
    }
  }

  // Fallback to system PATH
  if (!ffmpegPath) {
    try {
      const checkCmd = process.platform === 'win32' ? 'where ffmpeg' : 'which ffmpeg';
      const output = execSync(checkCmd, { stdio: ['pipe', 'pipe', 'ignore'], encoding: 'utf-8' });
      const firstLine = output.trim().split(/\r?\n/)[0];
      if (firstLine && fs.existsSync(firstLine)) {
        ffmpegPath = firstLine;
      } else if (firstLine) {
        ffmpegPath = 'ffmpeg';
      }
    } catch {
      ffmpegPath = null;
    }
  }

  if (!ffprobePath) {
    try {
      const checkCmd = process.platform === 'win32' ? 'where ffprobe' : 'which ffprobe';
      const output = execSync(checkCmd, { stdio: ['pipe', 'pipe', 'ignore'], encoding: 'utf-8' });
      const firstLine = output.trim().split(/\r?\n/)[0];
      if (firstLine && fs.existsSync(firstLine)) {
        ffprobePath = firstLine;
      } else if (firstLine) {
        ffprobePath = 'ffprobe';
      }
    } catch {
      ffprobePath = null;
    }
  }

  cachedBinaries = {
    ffmpegAvailable: ffmpegPath !== null,
    ffprobeAvailable: ffprobePath !== null,
    ffmpegPath,
    ffprobePath,
  };

  return cachedBinaries;
}

// Get media duration in seconds via ffprobe
export function getMediaDuration(mediaPath: string): Promise<number> {
  return new Promise((resolve) => {
    const { ffprobePath, ffprobeAvailable } = getBinaries();
    if (!ffprobeAvailable || !ffprobePath || !fs.existsSync(mediaPath)) {
      resolve(0);
      return;
    }

    const args = [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      mediaPath,
    ];

    const proc = spawn(ffprobePath, args);
    let output = '';

    proc.stdout.on('data', (data) => {
      output += data.toString();
    });

    proc.on('close', (code) => {
      if (code === 0) {
        const dur = parseFloat(output.trim());
        resolve(isNaN(dur) ? 0 : dur);
      } else {
        resolve(0);
      }
    });

    proc.on('error', () => {
      resolve(0);
    });
  });
}

// Execute single FFmpeg command with progress logging
function runFfmpegCommand(
  args: string[],
  onLog?: (line: string) => void
): Promise<{ success: boolean; error?: string }> {
  return new Promise((resolve) => {
    const { ffmpegPath, ffmpegAvailable } = getBinaries();
    if (!ffmpegAvailable || !ffmpegPath) {
      return resolve({ success: false, error: 'FFmpeg executable not found on server or in PATH' });
    }

    const proc = spawn(ffmpegPath, args);

    proc.stdout.on('data', (data) => {
      const line = data.toString().trim();
      if (line && onLog) onLog(line);
    });

    proc.stderr.on('data', (data) => {
      const line = data.toString().trim();
      if (line && onLog) onLog(line);
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ success: true });
      } else {
        resolve({ success: false, error: `FFmpeg process exited with code ${code}` });
      }
    });

    proc.on('error', (err) => {
      resolve({ success: false, error: err.message });
    });
  });
}

function testEncoderAvailable(ffmpegPath: string, encoder: VideoEncoderType): Promise<boolean> {
  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=128x128:d=0.04',
      '-frames:v',
      '1',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      encoder,
      '-f',
      'null',
      '-',
    ];
    const proc = spawn(ffmpegPath, args, { stdio: 'ignore' });
    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        // ignore
      }
      resolve(false);
    }, 5000);

    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

/**
 * Detect the best working H.264 hardware encoder once and cache the result.
 * Falls back safely to CPU libx264 if no GPU encoder works.
 */
export async function detectBestVideoEncoder(): Promise<VideoEncoderType> {
  if (cachedVideoEncoder) return cachedVideoEncoder;
  if (encoderDetectPromise) return encoderDetectPromise;

  encoderDetectPromise = (async () => {
    const { ffmpegAvailable, ffmpegPath } = getBinaries();
    if (!ffmpegAvailable || !ffmpegPath) {
      cachedVideoEncoder = 'libx264';
      return cachedVideoEncoder;
    }

    const candidates: VideoEncoderType[] = ['h264_nvenc', 'h264_qsv', 'h264_amf'];
    for (const enc of candidates) {
      const ok = await testEncoderAvailable(ffmpegPath, enc);
      if (ok) {
        console.log(`[FFmpeg] Hardware GPU encoder enabled: ${enc}`);
        cachedVideoEncoder = enc;
        return enc;
      }
    }

    console.log('[FFmpeg] No hardware GPU encoder available, using CPU libx264');
    cachedVideoEncoder = 'libx264';
    return cachedVideoEncoder;
  })();

  return encoderDetectPromise;
}

function getVideoEncodeArgs(encoder: VideoEncoderType, threadsPerProcess?: number): string[] {
  switch (encoder) {
    case 'h264_nvenc':
      return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '23', '-pix_fmt', 'yuv420p'];
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-preset', 'fast', '-global_quality', '23', '-pix_fmt', 'yuv420p'];
    case 'h264_amf':
      return ['-c:v', 'h264_amf', '-quality', 'speed', '-pix_fmt', 'yuv420p'];
    case 'libx264':
    default:
      return [
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        ...(threadsPerProcess && threadsPerProcess > 0 ? ['-threads', String(threadsPerProcess)] : []),
      ];
  }
}

async function runVideoEncodeWithFallback(
  prefixArgs: string[],
  suffixArgs: string[],
  encoder: VideoEncoderType,
  threadsPerProcess?: number,
  onLog?: (line: string) => void
): Promise<{ success: boolean; error?: string }> {
  const args = [...prefixArgs, ...getVideoEncodeArgs(encoder, threadsPerProcess), ...suffixArgs];
  const res = await runFfmpegCommand(args, onLog);
  if (res.success || encoder === 'libx264') {
    return res;
  }

  // Fallback to CPU libx264 if hardware encoder fails on a specific input/driver
  if (onLog) {
    onLog(`[FFmpeg] Encoder ${encoder} gặp lỗi, chuyển sang CPU libx264...`);
  }
  const fallbackArgs = [...prefixArgs, ...getVideoEncodeArgs('libx264', threadsPerProcess), ...suffixArgs];
  return runFfmpegCommand(fallbackArgs, onLog);
}

function getSegmentRenderConcurrency(encoder: VideoEncoderType): { concurrency: number; threadsPerProcess: number } {
  const cpuCount = os.cpus().length || 4;
  if (encoder !== 'libx264') {
    // Keep concurrent GPU encode sessions conservative (most consumer GPUs cap concurrent NVENC sessions)
    return { concurrency: 2, threadsPerProcess: 0 };
  }
  const concurrency = Math.max(2, Math.min(4, Math.floor(cpuCount / 2)));
  const threadsPerProcess = Math.max(1, Math.floor(cpuCount / concurrency));
  return { concurrency, threadsPerProcess };
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let nextIndex = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
}

export interface IRenderSlideshowOptions {
  projectFolderPath: string;
  scenes: ISceneItem[];
  totalMediaDuration?: number; // from audio or srt
  allowMissingPlaceholders: boolean;
  onLog?: (line: string) => void;
}

// Assemble raw_slideshow.mp4 from scenes
export async function assembleSlideshowVideo(
  options: IRenderSlideshowOptions
): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  const { projectFolderPath, scenes, totalMediaDuration = 0, allowMissingPlaceholders, onLog } = options;

  const log = (msg: string) => {
    if (onLog) onLog(msg);
    console.log(`[FFmpeg Render] ${msg}`);
  };

  if (!scenes || scenes.length === 0) {
    return { success: false, error: 'Không tìm thấy danh sách phân cảnh nào để render' };
  }

  const missingScenes = scenes.filter((s) => !s.isPresent);
  if (missingScenes.length > 0 && !allowMissingPlaceholders) {
    return {
      success: false,
      error: `Còn thiếu ${missingScenes.length} ảnh phân cảnh. Vui lòng bật chế độ "Vẫn ghép video (Chèn khung hình đen)" để tiếp tục.`,
    };
  }

  const { ffmpegAvailable } = getBinaries();
  if (!ffmpegAvailable) {
    return { success: false, error: 'Không tìm thấy FFmpeg trên hệ thống!' };
  }

  // Create temporary directory for clips
  const tempDir = path.join(projectFolderPath, '.temp_render');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const encoder = await detectBestVideoEncoder();
  const { concurrency, threadsPerProcess } = getSegmentRenderConcurrency(encoder);
  log(`Bắt đầu quy trình ghép video cho ${scenes.length} phân cảnh (1920x1080 @ 30fps, encoder=${encoder}, luồng song song=${concurrency})...`);

  const segmentFiles: string[] = new Array(scenes.length);

  try {
    // Process scenes in bounded parallel worker pool while preserving segment order
    await runWithConcurrency(scenes, concurrency, async (current, i) => {
      let duration = 5; // default 5 seconds

      if (i < scenes.length - 1) {
        const next = scenes[i + 1];
        duration = next.startSeconds - current.startSeconds;
      } else {
        // Last scene
        if (totalMediaDuration > current.startSeconds) {
          duration = totalMediaDuration - current.startSeconds;
        } else {
          duration = 5;
        }
      }

      if (duration <= 0.1) duration = 1; // safety minimum

      const segmentFilename = `seg_${String(i).padStart(4, '0')}.mp4`;
      const segmentPath = path.join(tempDir, segmentFilename);

      if (current.isPresent && current.filePath && fs.existsSync(current.filePath)) {
        log(`[${i + 1}/${scenes.length}] Render phân cảnh ${current.index} (${duration.toFixed(1)}s): Ảnh ${path.basename(current.filePath)}`);

        const prefixArgs = [
          '-y',
          '-loop',
          '1',
          '-t',
          duration.toFixed(3),
          '-i',
          current.filePath,
          '-vf',
          'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p',
        ];
        const suffixArgs = ['-r', '30', segmentPath];

        const res = await runVideoEncodeWithFallback(prefixArgs, suffixArgs, encoder, threadsPerProcess);
        if (!res.success) {
          throw new Error(`Lỗi render segment ${current.index}: ${res.error}`);
        }
      } else {
        // Missing scene - generate black video placeholder
        log(`[${i + 1}/${scenes.length}] Render phân cảnh ${current.index} (${duration.toFixed(1)}s): [KHUNG HÌNH ĐEN] (Thiếu ảnh)`);

        const prefixArgs = [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=black:s=1920x1080:r=30:d=${duration.toFixed(3)}`,
          '-vf',
          'format=yuv420p',
        ];
        const suffixArgs = ['-r', '30', segmentPath];

        const res = await runVideoEncodeWithFallback(prefixArgs, suffixArgs, encoder, threadsPerProcess);
        if (!res.success) {
          throw new Error(`Lỗi render black segment ${current.index}: ${res.error}`);
        }
      }

      segmentFiles[i] = segmentFilename;
    });

    // Write concat file
    log(`Đang nối ${segmentFiles.length} phân cảnh thành video raw_slideshow.mp4...`);
    const concatListPath = path.join(tempDir, 'concat_list.txt');
    const concatContent = segmentFiles.map((f) => `file '${f}'`).join('\n');
    fs.writeFileSync(concatListPath, concatContent, 'utf-8');

    const finalRawPath = path.join(projectFolderPath, 'raw_slideshow.mp4');

    const concatArgs = [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-c',
      'copy',
      finalRawPath,
    ];

    const concatRes = await runFfmpegCommand(concatArgs, log);
    if (!concatRes.success) {
      throw new Error(`Lỗi nối video concat: ${concatRes.error}`);
    }

    log(`Ghép video thô thành công: ${finalRawPath}`);

    // Cleanup temp directory
    try {
      const files = fs.readdirSync(tempDir);
      for (const file of files) {
        fs.unlinkSync(path.join(tempDir, file));
      }
      fs.rmdirSync(tempDir);
    } catch (cleanErr) {
      console.warn('Temp cleanup warning:', cleanErr);
    }

    return {
      success: true,
      outputPath: finalRawPath,
    };
  } catch (err: any) {
    log(`Thất bại: ${err.message}`);
    return {
      success: false,
      error: err.message,
    };
  }
}

// Quick mux raw video + audio into final_video.mp4
export async function muxAudioAndVideo(
  projectFolderPath: string,
  rawVideoFilename: string = 'raw_slideshow.mp4',
  audioFilename: string,
  onLog?: (line: string) => void
): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  const log = (msg: string) => {
    if (onLog) onLog(msg);
    console.log(`[FFmpeg Mux] ${msg}`);
  };

  const rawVideoPath = path.join(projectFolderPath, rawVideoFilename);
  const audioPath = path.join(projectFolderPath, audioFilename);
  const finalVideoPath = path.join(projectFolderPath, 'final_video.mp4');

  if (!fs.existsSync(rawVideoPath)) {
    return { success: false, error: `Không tìm thấy file video thô: ${rawVideoFilename}` };
  }
  if (!fs.existsSync(audioPath)) {
    return { success: false, error: `Không tìm thấy file audio: ${audioFilename}` };
  }

  log(`Bắt đầu ghép Audio (${audioFilename}) vào Video thô (${rawVideoFilename})...`);

  // Fast mux: copy video stream, encode/copy audio stream
  const args = [
    '-y',
    '-i',
    rawVideoPath,
    '-i',
    audioPath,
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-shortest',
    finalVideoPath,
  ];

  const res = await runFfmpegCommand(args, log);
  if (res.success) {
    log(`Ghép thành công! File xuất: ${finalVideoPath}`);
    return { success: true, outputPath: finalVideoPath };
  } else {
    log(`Ghép audio thất bại: ${res.error}`);
    return { success: false, error: res.error };
  }
}

export interface ICustomSlideshowItem {
  filePath: string;
  duration: number; // in seconds
}

export interface ICustomWatermarkOptions {
  filePath: string;
  position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  scalePercent?: number; // 5 to 40, default 15 (% of video height)
  margin?: number;
  offsetX?: number; // in pixels, default 24
  offsetY?: number; // in pixels, default 30
  opacity?: number; // 0.1 to 1.0, default 1.0
}

export interface ICustomSlideshowOptions {
  outputFolderPath: string;
  outputFilename?: string; // e.g. "slideshow_output.mp4"
  items: ICustomSlideshowItem[];
  audioFilePath?: string | null;
  watermark?: ICustomWatermarkOptions | null;
  resolution?: '1920x1080' | '1080x1920';
  fps?: number; // default 30
  onLog?: (line: string) => void;
  onProgress?: (percent: number, current: number, total: number) => void;
}

// Assemble custom raw slideshow video from any arbitrary list of images
export async function assembleCustomImageSlideshow(
  options: ICustomSlideshowOptions
): Promise<{ success: boolean; outputPath?: string; fileName?: string; error?: string }> {
  const {
    outputFolderPath,
    outputFilename = `slideshow_${Date.now()}.mp4`,
    items,
    audioFilePath,
    watermark,
    resolution = '1920x1080',
    fps = 30,
    onLog,
    onProgress,
  } = options;

  const log = (msg: string) => {
    if (onLog) onLog(msg);
    console.log(`[Custom Slideshow] ${msg}`);
  };

  if (!items || items.length === 0) {
    return { success: false, error: 'Chưa có ảnh nào trong danh sách ghép video' };
  }

  const { ffmpegAvailable } = getBinaries();
  if (!ffmpegAvailable) {
    return { success: false, error: 'Không tìm thấy FFmpeg trên hệ thống!' };
  }

  if (!fs.existsSync(outputFolderPath)) {
    fs.mkdirSync(outputFolderPath, { recursive: true });
  }

  const tempDir = path.join(outputFolderPath, `.temp_slideshow_${Date.now()}`);
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const [wStr, hStr] = resolution.split('x');
  const width = parseInt(wStr, 10) || 1920;
  const height = parseInt(hStr, 10) || 1080;

  const encoder = await detectBestVideoEncoder();
  const { concurrency, threadsPerProcess } = getSegmentRenderConcurrency(encoder);
  log(`Khởi động render video ${resolution} @ ${fps}fps cho ${items.length} ảnh (encoder=${encoder}, luồng song song=${concurrency})...`);

  const segmentFiles: string[] = new Array(items.length);
  let completedSegments = 0;

  try {
    await runWithConcurrency(items, concurrency, async (item, i) => {
      const duration = item.duration > 0.1 ? item.duration : 4;
      const segName = `seg_${String(i).padStart(5, '0')}.mp4`;
      const segPath = path.join(tempDir, segName);

      if (!fs.existsSync(item.filePath)) {
        throw new Error(`Không tìm thấy file ảnh: ${item.filePath}`);
      }

      log(`[${i + 1}/${items.length}] Render phân đoạn: ${path.basename(item.filePath)} (${duration.toFixed(1)}s)`);

      const prefixArgs = [
        '-y',
        '-loop',
        '1',
        '-t',
        duration.toFixed(3),
        '-i',
        item.filePath,
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p`,
      ];
      const suffixArgs = ['-r', String(fps), segPath];

      const res = await runVideoEncodeWithFallback(prefixArgs, suffixArgs, encoder, threadsPerProcess);
      if (!res.success) {
        throw new Error(`Lỗi render ảnh ${path.basename(item.filePath)}: ${res.error}`);
      }

      segmentFiles[i] = segName;
      completedSegments += 1;
      if (onProgress) {
        onProgress(Math.round((completedSegments / items.length) * 85), completedSegments, items.length);
      }
    });

    log(`Đang ghép nối ${segmentFiles.length} phân cảnh thành video...`);
    const concatListPath = path.join(tempDir, 'concat_list.txt');
    const concatContent = segmentFiles.map((f) => `file '${f}'`).join('\n');
    fs.writeFileSync(concatListPath, concatContent, 'utf-8');

    const finalOutputPath = path.join(outputFolderPath, outputFilename);
    const hasAudio = Boolean(audioFilePath && fs.existsSync(audioFilePath));
    const hasWatermark = Boolean(watermark?.filePath && fs.existsSync(watermark.filePath));

    // If we need to process watermark or audio after concat, concat to temporary file
    const needsPostProcessing = hasAudio || hasWatermark;
    const concatOutputPath = needsPostProcessing ? path.join(tempDir, 'concat_video.mp4') : finalOutputPath;

    const concatArgs = [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-c',
      'copy',
      concatOutputPath,
    ];

    const concatRes = await runFfmpegCommand(concatArgs, log);
    if (!concatRes.success) {
      throw new Error(`Lỗi ghép nối video: ${concatRes.error}`);
    }

    if (needsPostProcessing) {
      if (hasWatermark) {
        log(`Đang chèn ảnh thương hiệu (${path.basename(watermark!.filePath)}) vào chân video${hasAudio ? ' và hòa trộn âm thanh' : ''}...`);

        const scalePercent = watermark!.scalePercent && watermark!.scalePercent > 0 ? watermark!.scalePercent : 15;
        let targetHeight = Math.round((height * scalePercent) / 100);
        if (targetHeight % 2 !== 0) targetHeight += 1;
        const offsetX =
          typeof watermark!.offsetX === 'number'
            ? watermark!.offsetX
            : typeof watermark!.margin === 'number'
            ? watermark!.margin
            : 24;
        const offsetY =
          typeof watermark!.offsetY === 'number'
            ? watermark!.offsetY
            : typeof watermark!.margin === 'number'
            ? watermark!.margin
            : 30;
        const opacity =
          typeof watermark!.opacity === 'number' && watermark!.opacity > 0 && watermark!.opacity <= 1
            ? watermark!.opacity
            : 1.0;

        let overlayCoords = `x=main_w-overlay_w-${offsetX}:y=main_h-overlay_h-${offsetY}`;
        if (watermark!.position === 'bottom-left') {
          overlayCoords = `x=${offsetX}:y=main_h-overlay_h-${offsetY}`;
        } else if (watermark!.position === 'top-right') {
          overlayCoords = `x=main_w-overlay_w-${offsetX}:y=${offsetY}`;
        } else if (watermark!.position === 'top-left') {
          overlayCoords = `x=${offsetX}:y=${offsetY}`;
        }

        let wmFilter = `[1:v]scale=-1:${targetHeight}:force_original_aspect_ratio=decrease,format=rgba`;
        if (opacity < 1.0) {
          wmFilter += `,colorchannelmixer=aa=${opacity.toFixed(2)}`;
        }
        wmFilter += `[wm];[0:v][wm]overlay=${overlayCoords}:format=auto[outv]`;

        const prefixArgs = [
          '-y',
          '-i',
          concatOutputPath,
          '-i',
          watermark!.filePath,
        ];

        let suffixArgs: string[] = [];
        if (hasAudio) {
          prefixArgs.push('-i', audioFilePath!);
          prefixArgs.push('-filter_complex', wmFilter, '-map', '[outv]', '-map', '2:a');
          suffixArgs = ['-c:a', 'aac', '-b:a', '192k', '-shortest', finalOutputPath];
        } else {
          prefixArgs.push('-filter_complex', wmFilter, '-map', '[outv]');
          suffixArgs = [finalOutputPath];
        }

        const postRes = await runVideoEncodeWithFallback(prefixArgs, suffixArgs, encoder, undefined, log);
        if (!postRes.success) {
          throw new Error(`Lỗi chèn ảnh thương hiệu vào video: ${postRes.error}`);
        }
      } else if (hasAudio) {
        log(`Đang hòa trộn file âm thanh ${path.basename(audioFilePath!)} vào video...`);
        const muxArgs = [
          '-y',
          '-i',
          concatOutputPath,
          '-i',
          audioFilePath!,
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-shortest',
          finalOutputPath,
        ];
        const muxRes = await runFfmpegCommand(muxArgs, log);
        if (!muxRes.success) {
          throw new Error(`Lỗi ghép âm thanh: ${muxRes.error}`);
        }
      }
    }

    if (onProgress) {
      onProgress(100, items.length, items.length);
    }
    log(`Ghép video hoàn tất thành công: ${outputFilename}`);

    // Clean up temporary files
    try {
      const files = fs.readdirSync(tempDir);
      for (const f of files) {
        fs.unlinkSync(path.join(tempDir, f));
      }
      fs.rmdirSync(tempDir);
    } catch (cleanErr) {
      console.warn('Temp cleanup warning:', cleanErr);
    }

    return {
      success: true,
      outputPath: finalOutputPath,
      fileName: outputFilename,
    };
  } catch (err: any) {
    log(`Render thất bại: ${err.message}`);
    return {
      success: false,
      error: err.message,
    };
  }
}

export interface IDelogoBox {
  x: number;
  y: number;
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
}

/**
 * Remove a rectangular watermark region from an image or video using FFmpeg's delogo filter.
 * Clamps coordinates strictly inside [1, dim - 2] so FFmpeg delogo never fails on border pixels.
 */
export async function removeLogoWithFfmpeg(
  inputPath: string,
  outputPath: string,
  box: IDelogoBox
): Promise<{ success: boolean; error?: string }> {
  if (!fs.existsSync(inputPath)) {
    return { success: false, error: `Input file not found: ${inputPath}` };
  }

  const maxW = Math.max(4, Math.floor(box.imageWidth));
  const maxH = Math.max(4, Math.floor(box.imageHeight));

  const clampedX = Math.max(1, Math.min(maxW - 3, Math.round(box.x)));
  const clampedY = Math.max(1, Math.min(maxH - 3, Math.round(box.y)));
  const clampedW = Math.max(2, Math.min(maxW - 1 - clampedX, Math.round(box.width)));
  const clampedH = Math.max(2, Math.min(maxH - 1 - clampedY, Math.round(box.height)));

  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const ext = path.extname(outputPath).toLowerCase();
  const codecArgs: string[] = [];
  if (ext === '.jpg' || ext === '.jpeg') {
    codecArgs.push('-q:v', '2');
  } else if (ext === '.webp') {
    codecArgs.push('-q:v', '92');
  }

  const args = [
    '-y',
    '-i',
    inputPath,
    '-vf',
    `delogo=x=${clampedX}:y=${clampedY}:w=${clampedW}:h=${clampedH}`,
    ...codecArgs,
    outputPath,
  ];

  return runFfmpegCommand(args);
}
