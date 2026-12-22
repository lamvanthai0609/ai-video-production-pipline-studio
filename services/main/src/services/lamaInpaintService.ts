import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import * as ort from 'onnxruntime-node';
import { CONFIG } from '../config.js';
import {
  checkImageServiceHealth,
  ensureImageServiceRunning,
  getLastImageServiceError,
} from './imageServiceManager.js';

export type LamaExecutionProvider = 'cuda' | 'dml' | 'cpu';

export interface ILamaModelStatus {
  available: boolean;
  modelPath: string;
  fileSizeMB?: number;
  loaded: boolean;
  provider: LamaExecutionProvider | null;
  deviceName?: string;
  fallbackReason?: string;
  imageServiceOnline?: boolean;
  imageServiceUrl?: string;
  error?: string;
}

interface LamaSessionState {
  session: ort.InferenceSession;
  provider: LamaExecutionProvider;
  imageInputName: string;
  maskInputName: string;
  outputName: string;
}

const MIN_VALID_MODEL_BYTES = 10 * 1024 * 1024; // 10 MB
const LAMA_SIZE = 512;
const RGB_BYTE_LENGTH = LAMA_SIZE * LAMA_SIZE * 3;
const MASK_BYTE_LENGTH = LAMA_SIZE * LAMA_SIZE;
const GPU_RETRY_COOLDOWN_MS = 60_000;

let cachedSession: LamaSessionState | null = null;
let loadingPromise: Promise<LamaSessionState> | null = null;
let lastLoadError: string | undefined;
let dmlDisabled = false;
let gpuCooldownUntil = 0;
let lastActiveProvider: LamaExecutionProvider | null = null;
let lastDeviceName: string | undefined;
let lastFallbackReason: string | undefined;
let inpaintQueue: Promise<unknown> = Promise.resolve();

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function isLamaModelAvailable(): boolean {
  try {
    const modelPath = CONFIG.LAMA_MODEL_PATH;
    if (!modelPath || !fs.existsSync(modelPath)) return false;
    const stat = fs.statSync(modelPath);
    return stat.isFile() && stat.size > MIN_VALID_MODEL_BYTES;
  } catch {
    return false;
  }
}

export async function getLamaModelStatus(): Promise<ILamaModelStatus> {
  const modelPath = CONFIG.LAMA_MODEL_PATH;
  let available = false;
  let fileSizeMB: number | undefined;

  try {
    if (modelPath && fs.existsSync(modelPath)) {
      const stat = fs.statSync(modelPath);
      if (stat.isFile()) {
        fileSizeMB = Number((stat.size / (1024 * 1024)).toFixed(1));
        available = stat.size > MIN_VALID_MODEL_BYTES;
      }
    }
  } catch (err: any) {
    lastLoadError = err?.message;
  }

  const imageHealth = await checkImageServiceHealth(600);
  const imageServiceOnline = imageHealth !== null;
  const remoteInpaint = imageHealth?.inpaint;
  const remoteDevice = remoteInpaint?.device_name || imageHealth?.gpu?.device_name || undefined;

  let loaded = cachedSession !== null;
  let provider: LamaExecutionProvider | null = lastActiveProvider ?? cachedSession?.provider ?? null;
  let deviceName: string | undefined = lastDeviceName || remoteDevice;

  if (remoteInpaint?.loaded && remoteInpaint.provider === 'cuda') {
    loaded = true;
    provider = 'cuda';
    deviceName = remoteDevice;
  } else if (lastActiveProvider === 'cuda' && imageServiceOnline && remoteInpaint && !remoteInpaint.loaded) {
    // Session was idle-unloaded to free VRAM; keep provider hint null until next run
    loaded = false;
    provider = null;
    deviceName = remoteDevice;
  } else if (cachedSession !== null && lastActiveProvider !== 'cuda') {
    loaded = true;
    provider = cachedSession.provider;
  }

  return {
    available,
    modelPath,
    fileSizeMB,
    loaded,
    provider,
    deviceName,
    fallbackReason: lastFallbackReason || (imageServiceOnline ? undefined : getLastImageServiceError()),
    imageServiceOnline,
    imageServiceUrl: CONFIG.IMAGE_SERVICE_URL,
    error: lastLoadError,
  };
}

/**
 * Download lama_fp32.onnx from HuggingFace into CONFIG.LAMA_MODEL_PATH atomically.
 */
export async function downloadLamaModel(): Promise<ILamaModelStatus> {
  const targetPath = CONFIG.LAMA_MODEL_PATH;
  const targetDir = path.dirname(targetPath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const tempPath = `${targetPath}.tmp_${Date.now()}`;
  try {
    const response = await fetch(CONFIG.LAMA_MODEL_URL, { redirect: 'follow' });
    if (!response.ok || !response.body) {
      throw new Error(`Không tải được model LaMa (HTTP ${response.status})`);
    }

    const fileStream = fs.createWriteStream(tempPath);
    const reader = response.body.getReader();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          if (!fileStream.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => fileStream.once('drain', resolve));
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        fileStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });
    }

    const stat = fs.statSync(tempPath);
    if (stat.size <= MIN_VALID_MODEL_BYTES) {
      throw new Error('File model tải về không hợp lệ hoặc bị thiếu dung lượng.');
    }

    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
    fs.renameSync(tempPath, targetPath);
    lastLoadError = undefined;
    // Reset cached session so next call loads fresh model
    cachedSession = null;
    loadingPromise = null;
    lastActiveProvider = null;
    lastDeviceName = undefined;

    return await getLamaModelStatus();
  } catch (err: any) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // Ignore cleanup error
    }
    lastLoadError = err?.message || 'Lỗi tải model LaMa';
    throw new Error(lastLoadError);
  }
}

async function getLamaSession(forceCpu: boolean = false): Promise<LamaSessionState> {
  if (cachedSession && (!forceCpu || cachedSession.provider === 'cpu')) {
    return cachedSession;
  }
  if (loadingPromise && !forceCpu) return loadingPromise;

  loadingPromise = (async () => {
    const modelPath = CONFIG.LAMA_MODEL_PATH;
    if (!isLamaModelAvailable()) {
      throw new Error(`Không tìm thấy model LaMa hợp lệ tại ${modelPath}`);
    }

    const preferDml =
      !forceCpu &&
      !dmlDisabled &&
      (process.env.LAMA_PROVIDER || '').toLowerCase() === 'dml';

    let session: ort.InferenceSession;
    let provider: LamaExecutionProvider = 'cpu';

    if (preferDml) {
      try {
        session = await ort.InferenceSession.create(modelPath, {
          executionProviders: ['dml'],
          graphOptimizationLevel: 'all',
        });
        provider = 'dml';
        console.log(`[LaMa ONNX] Loaded model on GPU (DirectML): ${modelPath}`);
      } catch (dmlErr: any) {
        dmlDisabled = true;
        console.warn(
          `[LaMa ONNX] DirectML unavailable (${dmlErr?.message || dmlErr}), falling back to CPU.`
        );
        session = await ort.InferenceSession.create(modelPath, {
          executionProviders: ['cpu'],
          graphOptimizationLevel: 'all',
        });
        provider = 'cpu';
        console.log(`[LaMa ONNX] Loaded model on CPU: ${modelPath}`);
      }
    } else {
      session = await ort.InferenceSession.create(modelPath, {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
      });
      provider = 'cpu';
      console.log(`[LaMa ONNX] Loaded model on CPU: ${modelPath}`);
    }

    const inputNames = session.inputNames;
    const outputNames = session.outputNames;

    const imageInputName =
      inputNames.find((n) => n.toLowerCase().includes('image')) || inputNames[0];
    const maskInputName =
      inputNames.find((n) => n.toLowerCase().includes('mask')) || inputNames[1];
    const outputName = outputNames[0];

    if (!imageInputName || !maskInputName || !outputName) {
      throw new Error('Cấu trúc input/output của file LaMa ONNX không hợp lệ.');
    }

    cachedSession = {
      session,
      provider,
      imageInputName,
      maskInputName,
      outputName,
    };
    lastLoadError = undefined;
    return cachedSession;
  })();

  try {
    return await loadingPromise;
  } catch (err: any) {
    lastLoadError = err?.message || 'Lỗi khởi tạo LaMa ONNX session';
    loadingPromise = null;
    throw err;
  }
}

/**
 * Build a binary mask + 2px feathered paste-back mask on the 512x512 LaMa tensor grid.
 */
function buildMask512(
  mx: number,
  my: number,
  mw: number,
  mh: number,
  detectedType: 'gemini-sparkle' | 'flow-ai' | 'custom'
): { binaryMask: Float32Array; featherMask: Float32Array } {
  const binaryMask = new Float32Array(LAMA_SIZE * LAMA_SIZE);

  // Extra 2px safety dilation for flow-ai pill so gray anti-aliased fringe is completely covered
  const dilate = detectedType === 'flow-ai' ? 2 : 0;
  const rx = mx - dilate;
  const ry = my - dilate;
  const rw = mw + dilate * 2;
  const rh = mh + dilate * 2;

  const cx = rx + (rw - 1) * 0.5;
  const cy = ry + (rh - 1) * 0.5;

  const y0 = clamp(Math.floor(ry), 0, LAMA_SIZE - 1);
  const y1 = clamp(Math.ceil(ry + rh), 0, LAMA_SIZE - 1);
  const x0 = clamp(Math.floor(rx), 0, LAMA_SIZE - 1);
  const x1 = clamp(Math.ceil(rx + rw), 0, LAMA_SIZE - 1);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let inside = false;
      if (detectedType === 'flow-ai') {
        const radius = Math.min(rw, rh) * 0.44;
        const innerW = Math.max(0, rw * 0.5 - radius);
        const innerH = Math.max(0, rh * 0.5 - radius);
        const dx = Math.max(0, Math.abs(x - cx) - innerW);
        const dy = Math.max(0, Math.abs(y - cy) - innerH);
        inside = dx * dx + dy * dy <= radius * radius;
      } else if (detectedType === 'gemini-sparkle') {
        const u = (x - cx) / Math.max(1, rw * 0.5);
        const v = (y - cy) / Math.max(1, rh * 0.5);
        inside = u * u + v * v <= 1.05;
      } else {
        const radius = Math.min(3, Math.min(rw, rh) * 0.15);
        const innerW = Math.max(0, rw * 0.5 - radius);
        const innerH = Math.max(0, rh * 0.5 - radius);
        const dx = Math.max(0, Math.abs(x - cx) - innerW);
        const dy = Math.max(0, Math.abs(y - cy) - innerH);
        inside = dx * dx + dy * dy <= radius * radius;
      }

      if (inside) {
        binaryMask[y * LAMA_SIZE + x] = 1.0;
      }
    }
  }

  // Smooth 2px feathered paste-back mask while keeping strict core at 1.0
  const featherMask = new Float32Array(LAMA_SIZE * LAMA_SIZE);
  const fy0 = clamp(y0 - 3, 0, LAMA_SIZE - 1);
  const fy1 = clamp(y1 + 3, 0, LAMA_SIZE - 1);
  const fx0 = clamp(x0 - 3, 0, LAMA_SIZE - 1);
  const fx1 = clamp(x1 + 3, 0, LAMA_SIZE - 1);

  for (let y = fy0; y <= fy1; y++) {
    for (let x = fx0; x <= fx1; x++) {
      const pos = y * LAMA_SIZE + x;
      if (binaryMask[pos] === 1.0) {
        featherMask[pos] = 1.0;
        continue;
      }
      let sum = 0;
      let count = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= LAMA_SIZE) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= LAMA_SIZE) continue;
          sum += binaryMask[ny * LAMA_SIZE + nx];
          count++;
        }
      }
      const avg = count > 0 ? sum / count : 0;
      featherMask[pos] = avg > 0.02 ? clamp(avg * 1.35, 0, 1) : 0;
    }
  }

  return { binaryMask, featherMask };
}

async function runOnGpuService(
  rgb512: Uint8Array,
  binaryMask: Float32Array
): Promise<{ outRgb512: Uint8Array; deviceName?: string } | null> {
  if (CONFIG.LAMA_PROVIDER === 'cpu') {
    return null;
  }
  if (Date.now() < gpuCooldownUntil) {
    return null;
  }

  const { health, reason } = await ensureImageServiceRunning();
  if (!health) {
    lastFallbackReason = reason || `Không kết nối được services/image (${CONFIG.IMAGE_SERVICE_URL})`;
    gpuCooldownUntil = Date.now() + GPU_RETRY_COOLDOWN_MS;
    console.warn(`[LaMa] GPU service unavailable (${lastFallbackReason}), falling back to CPU.`);
    return null;
  }

  const payload = Buffer.allocUnsafe(RGB_BYTE_LENGTH + MASK_BYTE_LENGTH);
  payload.set(rgb512, 0);
  for (let i = 0; i < MASK_BYTE_LENGTH; i++) {
    payload[RGB_BYTE_LENGTH + i] = binaryMask[i] > 0.5 ? 255 : 0;
  }

  const baseUrl = CONFIG.IMAGE_SERVICE_URL.replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/inpaint/lama`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Model-Path': CONFIG.LAMA_MODEL_PATH,
      },
      body: payload,
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { detail?: string };
        if (errJson?.detail) detail = errJson.detail;
      } catch {
        // Ignore parse error
      }
      throw new Error(detail);
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength !== RGB_BYTE_LENGTH) {
      throw new Error(
        `Kích thước phản hồi không hợp lệ (${arrayBuf.byteLength} bytes, cần ${RGB_BYTE_LENGTH})`
      );
    }

    const deviceName =
      res.headers.get('x-lama-device') || health.gpu?.device_name || 'NVIDIA CUDA GPU';
    lastActiveProvider = 'cuda';
    lastDeviceName = deviceName;
    lastFallbackReason = undefined;
    gpuCooldownUntil = 0;

    return {
      outRgb512: new Uint8Array(arrayBuf),
      deviceName,
    };
  } catch (err: any) {
    lastFallbackReason = err?.message || 'Lỗi khi chạy LaMa GPU trên services/image';
    gpuCooldownUntil = Date.now() + GPU_RETRY_COOLDOWN_MS;
    console.warn(`[LaMa] GPU inference failed (${lastFallbackReason}), falling back to CPU.`);
    return null;
  }
}

async function runOnCpuNode(
  rgb512: Uint8Array,
  binaryMask: Float32Array
): Promise<{ outRgb512: Uint8Array; provider: LamaExecutionProvider }> {
  const state = await getLamaSession(true);
  const planeSize = LAMA_SIZE * LAMA_SIZE;
  const imageTensorData = new Float32Array(3 * planeSize);
  for (let i = 0; i < planeSize; i++) {
    const src = i * 3;
    imageTensorData[i] = rgb512[src] / 255.0;
    imageTensorData[planeSize + i] = rgb512[src + 1] / 255.0;
    imageTensorData[planeSize * 2 + i] = rgb512[src + 2] / 255.0;
  }

  const imageTensor = new ort.Tensor('float32', imageTensorData, [1, 3, LAMA_SIZE, LAMA_SIZE]);
  const maskTensor = new ort.Tensor('float32', binaryMask, [1, 1, LAMA_SIZE, LAMA_SIZE]);

  const outputs = await state.session.run({
    [state.imageInputName]: imageTensor,
    [state.maskInputName]: maskTensor,
  });

  const outputTensor = outputs[state.outputName];
  if (!outputTensor || !outputTensor.data) {
    throw new Error('Model LaMa không trả về dữ liệu đầu ra.');
  }

  const outData = outputTensor.data as Float32Array;

  // Auto-detect output scale ([0..1] vs [0..255])
  let maxSample = 0;
  for (let i = 0; i < outData.length; i += 97) {
    if (outData[i] > maxSample) maxSample = outData[i];
  }
  const outScale = maxSample <= 1.5 ? 255.0 : 1.0;

  const outRgb512 = new Uint8Array(planeSize * 3);
  for (let i = 0; i < planeSize; i++) {
    outRgb512[i * 3] = Math.round(clamp(outData[i] * outScale, 0, 255));
    outRgb512[i * 3 + 1] = Math.round(clamp(outData[planeSize + i] * outScale, 0, 255));
    outRgb512[i * 3 + 2] = Math.round(clamp(outData[planeSize * 2 + i] * outScale, 0, 255));
  }

  lastActiveProvider = state.provider;
  lastDeviceName = 'CPU';
  return { outRgb512, provider: state.provider };
}

/**
 * Reset GPU cooldown so a subsequent request retries CUDA immediately.
 */
export function resetLamaGpuCooldown(): void {
  gpuCooldownUntil = 0;
}

/**
 * Run local LaMa ONNX inpainting on a single target region inside an RGBA raw buffer.
 * Prefers dedicated GPU CUDA microservice (services/image) and falls back cleanly to Node.js CPU.
 * Uses a 1:1 512x512 context crop whenever possible to preserve full pixel sharpness,
 * and pastes back only the feathered mask region so untouched pixels remain identical.
 */
export async function inpaintRegionWithLama(
  img: { data: Uint8Array; width: number; height: number; channels: 4 },
  region: {
    x: number;
    y: number;
    width: number;
    height: number;
    detectedType: 'gemini-sparkle' | 'flow-ai' | 'custom';
  }
): Promise<{ provider: LamaExecutionProvider }> {
  const run = async (): Promise<{ provider: LamaExecutionProvider }> => {
    const { data, width: imgW, height: imgH } = img;

    const regCx = region.x + region.width * 0.5;
    const regCy = region.y + region.height * 0.5;

    let cropX = 0;
    let cropY = 0;
    let cropW = 0;
    let cropH = 0;
    let needsResize = false;
    let padRight = 0;
    let padBottom = 0;

    if (imgW >= LAMA_SIZE && imgH >= LAMA_SIZE && region.width <= 340 && region.height <= 340) {
      // Exact 1:1 512x512 context crop (zero resize blur)
      cropW = LAMA_SIZE;
      cropH = LAMA_SIZE;
      cropX = clamp(Math.round(regCx - LAMA_SIZE * 0.5), 0, imgW - LAMA_SIZE);
      cropY = clamp(Math.round(regCy - LAMA_SIZE * 0.5), 0, imgH - LAMA_SIZE);
    } else if (region.width > 340 || region.height > 340) {
      // Oversized mask: capture wider context and resize to 512x512
      const targetSize = Math.min(
        Math.min(imgW, imgH),
        Math.max(LAMA_SIZE, Math.round(Math.max(region.width, region.height) * 1.8))
      );
      cropW = targetSize;
      cropH = targetSize;
      cropX = clamp(Math.round(regCx - targetSize * 0.5), 0, imgW - targetSize);
      cropY = clamp(Math.round(regCy - targetSize * 0.5), 0, imgH - targetSize);
      needsResize = cropW !== LAMA_SIZE || cropH !== LAMA_SIZE;
    } else {
      // Source image smaller than 512px on at least one dimension: edge-pad to 512x512 without distortion
      cropW = Math.min(imgW, LAMA_SIZE);
      cropH = Math.min(imgH, LAMA_SIZE);
      cropX = clamp(Math.round(regCx - cropW * 0.5), 0, imgW - cropW);
      cropY = clamp(Math.round(regCy - cropH * 0.5), 0, imgH - cropH);
      padRight = LAMA_SIZE - cropW;
      padBottom = LAMA_SIZE - cropH;
    }

    // Extract crop RGB into 512x512 Uint8Array
    let rgb512: Uint8Array;
    if (needsResize) {
      const rawCrop = new Uint8Array(cropW * cropH * 3);
      for (let y = 0; y < cropH; y++) {
        const gy = cropY + y;
        for (let x = 0; x < cropW; x++) {
          const gx = cropX + x;
          const srcIdx = (gy * imgW + gx) * 4;
          const dstIdx = (y * cropW + x) * 3;
          rawCrop[dstIdx] = data[srcIdx];
          rawCrop[dstIdx + 1] = data[srcIdx + 1];
          rawCrop[dstIdx + 2] = data[srcIdx + 2];
        }
      }
      const resized = await sharp(Buffer.from(rawCrop), {
        raw: { width: cropW, height: cropH, channels: 3 },
      })
        .resize(LAMA_SIZE, LAMA_SIZE, { fit: 'fill' })
        .raw()
        .toBuffer();
      rgb512 = new Uint8Array(resized);
    } else {
      rgb512 = new Uint8Array(LAMA_SIZE * LAMA_SIZE * 3);
      for (let y = 0; y < LAMA_SIZE; y++) {
        const sy = Math.min(cropH - 1, y);
        const gy = cropY + sy;
        for (let x = 0; x < LAMA_SIZE; x++) {
          const sx = Math.min(cropW - 1, x);
          const gx = cropX + sx;
          const srcIdx = (gy * imgW + gx) * 4;
          const dstIdx = (y * LAMA_SIZE + x) * 3;
          rgb512[dstIdx] = data[srcIdx];
          rgb512[dstIdx + 1] = data[srcIdx + 1];
          rgb512[dstIdx + 2] = data[srcIdx + 2];
        }
      }
    }

    // Map region into 512x512 coordinates
    const scaleX = needsResize ? LAMA_SIZE / cropW : 1;
    const scaleY = needsResize ? LAMA_SIZE / cropH : 1;
    const mx = (region.x - cropX) * scaleX;
    const my = (region.y - cropY) * scaleY;
    const mw = region.width * scaleX;
    const mh = region.height * scaleY;

    const { binaryMask, featherMask } = buildMask512(mx, my, mw, mh, region.detectedType);

    let outRgb512: Uint8Array;
    let activeProvider: LamaExecutionProvider;

    const gpuResult = await runOnGpuService(rgb512, binaryMask);
    if (gpuResult) {
      outRgb512 = gpuResult.outRgb512;
      activeProvider = 'cuda';
    } else {
      const cpuResult = await runOnCpuNode(rgb512, binaryMask);
      outRgb512 = cpuResult.outRgb512;
      activeProvider = cpuResult.provider;
    }

    const planeSize = LAMA_SIZE * LAMA_SIZE;
    if (needsResize) {
      const outAlpha512 = new Uint8Array(planeSize);
      for (let i = 0; i < planeSize; i++) {
        outAlpha512[i] = Math.round(clamp(featherMask[i] * 255, 0, 255));
      }

      const resizedRgb = await sharp(Buffer.from(outRgb512), {
        raw: { width: LAMA_SIZE, height: LAMA_SIZE, channels: 3 },
      })
        .resize(cropW, cropH, { fit: 'fill' })
        .raw()
        .toBuffer();

      const resizedAlpha = await sharp(Buffer.from(outAlpha512), {
        raw: { width: LAMA_SIZE, height: LAMA_SIZE, channels: 1 },
      })
        .resize(cropW, cropH, { fit: 'fill' })
        .raw()
        .toBuffer();

      for (let y = 0; y < cropH; y++) {
        const gy = cropY + y;
        for (let x = 0; x < cropW; x++) {
          const a = resizedAlpha[y * cropW + x] / 255.0;
          if (a <= 0) continue;
          const gx = cropX + x;
          const srcIdx = (y * cropW + x) * 3;
          const dstIdx = (gy * imgW + gx) * 4;
          data[dstIdx] = Math.round(clamp(data[dstIdx] * (1 - a) + resizedRgb[srcIdx] * a, 0, 255));
          data[dstIdx + 1] = Math.round(
            clamp(data[dstIdx + 1] * (1 - a) + resizedRgb[srcIdx + 1] * a, 0, 255)
          );
          data[dstIdx + 2] = Math.round(
            clamp(data[dstIdx + 2] * (1 - a) + resizedRgb[srcIdx + 2] * a, 0, 255)
          );
        }
      }
    } else {
      const validW = padRight > 0 ? cropW : LAMA_SIZE;
      const validH = padBottom > 0 ? cropH : LAMA_SIZE;
      for (let y = 0; y < validH; y++) {
        const gy = cropY + y;
        for (let x = 0; x < validW; x++) {
          const pos = y * LAMA_SIZE + x;
          const a = featherMask[pos];
          if (a <= 0) continue;
          const gx = cropX + x;
          const srcIdx = pos * 3;
          const dstIdx = (gy * imgW + gx) * 4;
          data[dstIdx] = Math.round(clamp(data[dstIdx] * (1 - a) + outRgb512[srcIdx] * a, 0, 255));
          data[dstIdx + 1] = Math.round(
            clamp(data[dstIdx + 1] * (1 - a) + outRgb512[srcIdx + 1] * a, 0, 255)
          );
          data[dstIdx + 2] = Math.round(
            clamp(data[dstIdx + 2] * (1 - a) + outRgb512[srcIdx + 2] * a, 0, 255)
          );
        }
      }
    }

    return { provider: activeProvider };
  };

  const task = inpaintQueue.then(run, run);
  inpaintQueue = task.catch(() => undefined);
  return task;
}
