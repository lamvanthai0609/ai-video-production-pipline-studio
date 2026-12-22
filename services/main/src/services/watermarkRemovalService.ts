import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { removeLogoWithFfmpeg } from './ffmpegService.js';
import { inpaintRegionWithLama, isLamaModelAvailable } from './lamaInpaintService.js';

// Cap libvips memory/file cache to prevent RAM bloat and Windows file-descriptor locks during large batches
sharp.cache({ memory: 50, files: 0, items: 50 });

export type WatermarkMode = 'auto' | 'gemini-sparkle' | 'flow-ai' | 'custom';
export type WatermarkAlgorithm =
  | 'auto'
  | 'lama-inpaint'
  | 'reverse-alpha'
  | 'smart-inpaint'
  | 'ffmpeg-delogo';

export interface ICustomBoxPercent {
  x: number; // 0..100
  y: number; // 0..100
  width: number; // 0..100
  height: number; // 0..100
}

export interface IDetectedWatermarkRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
  detectedType: 'gemini-sparkle' | 'flow-ai' | 'custom';
  algorithmUsed:
    | 'exact-reverse-alpha'
    | 'lama-inpaint'
    | 'reverse-alpha'
    | 'smart-inpaint'
    | 'ffmpeg-delogo';
  detectionSource: 'batch-consensus' | 'template-ncc' | 'custom-box';
  confidence?: number;
  hasExactAlphaMap?: boolean;
  maxAlpha?: number;
}

export interface IExactAlphaMap {
  x: number;
  y: number;
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
  data: Float32Array;
  maxAlpha: number;
  sampleCount: number;
}

export interface IWatermarkRemovalOptions {
  mode: WatermarkMode;
  algorithm: WatermarkAlgorithm;
  customBox?: ICustomBoxPercent;
  paddingPx?: number;
  grainStrength?: number; // 0..1
  skipIfNotDetected?: boolean;
  lockedRegion?: IDetectedWatermarkRegion;
  contextFilePaths?: string[];
  exactAlphaMap?: IExactAlphaMap;
}

export interface IWatermarkRemovalResult {
  success: boolean;
  outputPath?: string;
  region?: IDetectedWatermarkRegion;
  skipped?: boolean;
  skipReason?: string;
  confidence?: number;
  processingMs: number;
  error?: string;
}

export interface IBatchWatermarkItemResult {
  inputPath: string;
  outputPath?: string;
  fileName: string;
  success: boolean;
  skipped?: boolean;
  skipReason?: string;
  confidence?: number;
  region?: IDetectedWatermarkRegion;
  processingMs: number;
  error?: string;
}

export interface IBatchWatermarkProgressEvent {
  phase: 'analyzing' | 'processing';
  completed: number;
  total: number;
  percent: number;
  processedCount: number;
  skippedCount: number;
  failedCount: number;
  currentFileName?: string;
  message?: string;
  lastItem?: IBatchWatermarkItemResult;
}

export interface IBatchWatermarkRemovalParams {
  filePaths: string[];
  outputMode: 'output-folder' | 'overwrite-project';
  outputDir: string;
  projectFolderPath?: string;
  createBackup?: boolean;
  options: IWatermarkRemovalOptions;
  onProgress?: (event: IBatchWatermarkProgressEvent) => void;
  signal?: AbortSignal;
}

export interface IBatchWatermarkRemovalResult {
  success: boolean;
  processedCount: number;
  skippedCount: number;
  failedCount: number;
  cancelled?: boolean;
  outputFolder: string;
  backupFolder?: string;
  consensusRegions?: IDetectedWatermarkRegion[];
  results: IBatchWatermarkItemResult[];
}

export interface IBatchDetectConsensusResult {
  success: boolean;
  detected: boolean;
  sampleCount: number;
  region?: IDetectedWatermarkRegion;
  boxPercent?: ICustomBoxPercent;
  hasExactAlphaMap?: boolean;
  maxAlpha?: number;
  message: string;
}

interface ConsensusCacheEntry {
  detected: boolean;
  sampleCount: number;
  region?: IDetectedWatermarkRegion;
  exactAlphaMap?: IExactAlphaMap | null;
  createdAt: number;
}

const CONSENSUS_CACHE_MAX = 8;
const CONSENSUS_CACHE_TTL_MS = 5 * 60 * 1000;
const consensusCache = new Map<string, ConsensusCacheEntry>();

function buildConsensusCacheKey(
  groupPaths: string[],
  dimKey: string,
  mode: WatermarkMode,
  paddingPx?: number
): string {
  const first = groupPaths[0] || '';
  const last = groupPaths[groupPaths.length - 1] || '';
  let firstMtime = 0;
  let lastMtime = 0;
  try {
    if (first && fs.existsSync(first)) firstMtime = Math.round(fs.statSync(first).mtimeMs);
    if (last && fs.existsSync(last)) lastMtime = Math.round(fs.statSync(last).mtimeMs);
  } catch {
    // Non-critical
  }
  return `${dimKey}|${mode}|${paddingPx ?? 'def'}|${groupPaths.length}|${first}:${firstMtime}|${last}:${lastMtime}`;
}

function getCachedConsensus(key: string): ConsensusCacheEntry | null {
  const entry = consensusCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CONSENSUS_CACHE_TTL_MS) {
    consensusCache.delete(key);
    return null;
  }
  // Refresh LRU order
  consensusCache.delete(key);
  consensusCache.set(key, entry);
  return entry;
}

function setCachedConsensus(key: string, entry: ConsensusCacheEntry): void {
  if (consensusCache.has(key)) consensusCache.delete(key);
  while (consensusCache.size >= CONSENSUS_CACHE_MAX) {
    const oldestKey = consensusCache.keys().next().value;
    if (oldestKey === undefined) break;
    consensusCache.delete(oldestKey);
  }
  consensusCache.set(key, entry);
}

interface RawImageBuffer {
  data: Uint8Array;
  width: number;
  height: number;
  channels: 4;
}

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function medianOfSorted(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function resolveAlgorithm(
  requested: WatermarkAlgorithm,
  _detectedType: 'gemini-sparkle' | 'flow-ai' | 'custom'
): 'lama-inpaint' | 'reverse-alpha' | 'smart-inpaint' | 'ffmpeg-delogo' {
  if (requested === 'lama-inpaint') {
    return isLamaModelAvailable() ? 'lama-inpaint' : 'smart-inpaint';
  }
  if (requested !== 'auto') return requested;
  // Prefer local LaMa ONNX (Photoshop Content-Aware quality) when model is available; fallback to smart-inpaint
  return isLamaModelAvailable() ? 'lama-inpaint' : 'smart-inpaint';
}

function getDefaultPadding(
  requestedPadding: number | undefined,
  detectedType: 'gemini-sparkle' | 'flow-ai' | 'custom'
): number {
  if (typeof requestedPadding === 'number' && !Number.isNaN(requestedPadding)) {
    return clamp(Math.round(requestedPadding), 0, 24);
  }
  return detectedType === 'flow-ai' ? 5 : 4;
}

async function getEffectiveDimensions(filePath: string): Promise<{ width: number; height: number } | null> {
  try {
    const meta = await sharp(filePath).metadata();
    if (!meta.width || !meta.height) return null;
    const rotated = meta.orientation !== undefined && meta.orientation >= 5;
    return {
      width: rotated ? meta.height : meta.width,
      height: rotated ? meta.width : meta.height,
    };
  } catch {
    return null;
  }
}

/**
 * Fast separable box blur on a single-channel Float32Array.
 */
function boxBlurSeparable(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const horiz = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= Math.min(w - 1, radius); x++) {
      sum += src[rowOff + x];
      count++;
    }
    for (let x = 0; x < w; x++) {
      horiz[rowOff + x] = sum / count;
      const addX = x + radius + 1;
      const remX = x - radius;
      if (addX < w) {
        sum += src[rowOff + addX];
        count++;
      }
      if (remX >= 0) {
        sum -= src[rowOff + remX];
        count--;
      }
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= Math.min(h - 1, radius); y++) {
      sum += horiz[y * w + x];
      count++;
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / count;
      const addY = y + radius + 1;
      const remY = y - radius;
      if (addY < h) {
        sum += horiz[addY * w + x];
        count++;
      }
      if (remY >= 0) {
        sum -= horiz[remY * w + x];
        count--;
      }
    }
  }

  return out;
}

/**
 * Compute Batch Consensus Watermark Region for a group of same-resolution images.
 * Samples up to 15 images, extracts only the bottom-right 20%x22% corner, and finds
 * pixels with consistent local contrast & gradient edges across the batch.
 */
async function detectConsensusForSameSizeGroup(
  groupPaths: string[],
  imgW: number,
  imgH: number,
  mode: WatermarkMode,
  algorithm: WatermarkAlgorithm,
  paddingPx?: number
): Promise<{
  detected: boolean;
  sampleCount: number;
  region?: IDetectedWatermarkRegion;
  exactAlphaMap?: IExactAlphaMap | null;
}> {
  if (groupPaths.length < 3 || imgW < 64 || imgH < 64) {
    return { detected: false, sampleCount: groupPaths.length };
  }

  const maxSamples = Math.min(15, groupPaths.length);
  const sampledPaths: string[] = [];
  for (let i = 0; i < maxSamples; i++) {
    const idx = Math.min(groupPaths.length - 1, Math.floor((i * groupPaths.length) / maxSamples));
    sampledPaths.push(groupPaths[idx]);
  }

  const roiX = Math.max(0, Math.floor(imgW * 0.80));
  const roiY = Math.max(0, Math.floor(imgH * 0.78));
  const roiW = Math.max(16, imgW - roiX);
  const roiH = Math.max(16, imgH - roiY);
  const pixelCount = roiW * roiH;

  const blurRadius = clamp(Math.round(Math.min(roiW, roiH) * 0.09), 8, 14);
  const hpSamples: Float32Array[] = [];
  const meanGx = new Float32Array(pixelCount);
  const meanGy = new Float32Array(pixelCount);

  for (const filePath of sampledPaths) {
    try {
      const rawGrey = await sharp(filePath)
        .rotate()
        .extract({ left: roiX, top: roiY, width: roiW, height: roiH })
        .greyscale()
        .raw()
        .toBuffer();

      if (rawGrey.length !== pixelCount) continue;

      const lum = new Float32Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) {
        lum[i] = rawGrey[i];
      }

      const bg = boxBlurSeparable(lum, roiW, roiH, blurRadius);
      const hp = new Float32Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) {
        hp[i] = lum[i] - bg[i];
      }
      hpSamples.push(hp);

      // Sobel 3x3 gradient clamped to [-80, 80] so one extreme object cannot dominate
      for (let y = 1; y < roiH - 1; y++) {
        for (let x = 1; x < roiW - 1; x++) {
          const p = y * roiW + x;
          const gx =
            -lum[(y - 1) * roiW + (x - 1)] +
            lum[(y - 1) * roiW + (x + 1)] -
            2 * lum[y * roiW + (x - 1)] +
            2 * lum[y * roiW + (x + 1)] -
            lum[(y + 1) * roiW + (x - 1)] +
            lum[(y + 1) * roiW + (x + 1)];
          const gy =
            -lum[(y - 1) * roiW + (x - 1)] -
            2 * lum[(y - 1) * roiW + x] -
            lum[(y - 1) * roiW + (x + 1)] +
            lum[(y + 1) * roiW + (x - 1)] +
            2 * lum[(y + 1) * roiW + x] +
            lum[(y + 1) * roiW + (x + 1)];
          meanGx[p] += clamp(gx, -80, 80);
          meanGy[p] += clamp(gy, -80, 80);
        }
      }
    } catch {
      // Skip unreadable sample
    }
  }

  const N = hpSamples.length;
  if (N < 3) {
    return { detected: false, sampleCount: N };
  }

  const medianHp = new Float32Array(pixelCount);
  const scoreMap = new Float32Array(pixelCount);
  const colValues = new Array<number>(N);
  const interiorScores: number[] = [];

  for (let y = 0; y < roiH; y++) {
    for (let x = 0; x < roiW; x++) {
      const p = y * roiW + x;
      for (let k = 0; k < N; k++) {
        colValues[k] = hpSamples[k][p];
      }
      colValues.sort((a, b) => a - b);
      const med = medianOfSorted(colValues);
      medianHp[p] = med;

      const gxAvg = meanGx[p] / N;
      const gyAvg = meanGy[p] / N;
      const edgeConsensus = Math.hypot(gxAvg, gyAvg);
      const score = Math.abs(med) + 0.35 * edgeConsensus;
      scoreMap[p] = score;

      if (x >= 2 && x < roiW - 2 && y >= 2 && y < roiH - 2) {
        interiorScores.push(score);
      }
    }
  }

  interiorScores.sort((a, b) => a - b);
  const p80 = interiorScores[Math.floor(interiorScores.length * 0.80)] ?? 0;
  const thresh = Math.max(5.5, p80 + 4.5);

  // Foreground mask & 2px morphological dilation (excluding outer 2px border)
  const fgMask = new Uint8Array(pixelCount);
  for (let y = 2; y < roiH - 2; y++) {
    for (let x = 2; x < roiW - 2; x++) {
      const p = y * roiW + x;
      if (scoreMap[p] >= thresh) {
        fgMask[p] = 1;
      }
    }
  }

  const dilated = new Uint8Array(pixelCount);
  for (let y = 2; y < roiH - 2; y++) {
    for (let x = 2; x < roiW - 2; x++) {
      if (fgMask[y * roiW + x] !== 1) continue;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 1 || ny >= roiH - 1) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 1 || nx >= roiW - 1) continue;
          dilated[ny * roiW + nx] = 1;
        }
      }
    }
  }

  const visited = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);

  interface ConsensusCandidate {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    fgCount: number;
    top25Mean: number;
    weightedEnergy: number;
    aspectRatio: number;
  }

  const candidates: ConsensusCandidate[] = [];

  for (let y = 2; y < roiH - 2; y++) {
    for (let x = 2; x < roiW - 2; x++) {
      const start = y * roiW + x;
      if (dilated[start] !== 1 || visited[start] === 1) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let fgCount = 0;
      let energySum = 0;
      const fgScores: number[] = [];

      while (head < tail) {
        const pos = queue[head++];
        const py = Math.floor(pos / roiW);
        const px = pos - py * roiW;

        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        if (fgMask[pos] === 1) {
          fgCount++;
          energySum += scoreMap[pos];
          fgScores.push(scoreMap[pos]);
        }

        for (let dy = -1; dy <= 1; dy++) {
          const ny = py + dy;
          if (ny < 1 || ny >= roiH - 1) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = px + dx;
            if (nx < 1 || nx >= roiW - 1) continue;
            const nPos = ny * roiW + nx;
            if (dilated[nPos] === 1 && visited[nPos] === 0) {
              visited[nPos] = 1;
              queue[tail++] = nPos;
            }
          }
        }
      }

      const compW = maxX - minX + 1;
      const compH = maxY - minY + 1;
      const globalX = roiX + minX;
      const globalY = roiY + minY;
      const centerX = globalX + compW * 0.5;
      const centerY = globalY + compH * 0.5;
      const aspectRatio = compW / Math.max(1, compH);

      const spansFullRoi = minX <= 3 && maxX >= roiW - 4;
      if (
        fgCount < 40 ||
        compW < 14 ||
        compH < 14 ||
        compW > imgW * 0.16 ||
        compH > imgH * 0.18 ||
        aspectRatio < 0.45 ||
        aspectRatio > 2.5 ||
        spansFullRoi ||
        centerX < imgW * 0.84 ||
        centerY < imgH * 0.80
      ) {
        continue;
      }

      fgScores.sort((a, b) => b - a);
      const topCount = Math.max(1, Math.ceil(fgScores.length * 0.25));
      let topSum = 0;
      for (let i = 0; i < topCount; i++) topSum += fgScores[i];
      const top25Mean = topSum / topCount;

      if (top25Mean <= thresh * 1.25) continue;

      const cornerBoost = 1 + 0.15 * ((centerX - roiX) / roiW + (centerY - roiY) / roiH);
      candidates.push({
        minX: globalX,
        minY: globalY,
        maxX: roiX + maxX,
        maxY: roiY + maxY,
        fgCount,
        top25Mean,
        weightedEnergy: energySum * cornerBoost,
        aspectRatio,
      });
    }
  }

  candidates.sort((a, b) => b.weightedEnergy - a.weightedEnergy);
  const best = candidates[0];
  if (!best) {
    return { detected: false, sampleCount: N };
  }

  // Classify detected watermark type
  let detectedType: 'gemini-sparkle' | 'flow-ai';
  if (mode === 'gemini-sparkle' || mode === 'flow-ai') {
    detectedType = mode;
  } else {
    let minMedianHp = Infinity;
    for (let gy = best.minY; gy <= best.maxY; gy++) {
      const ly = gy - roiY;
      for (let gx = best.minX; gx <= best.maxX; gx++) {
        const lx = gx - roiX;
        const val = medianHp[ly * roiW + lx];
        if (val < minMedianHp) minMedianHp = val;
      }
    }
    detectedType = minMedianHp < -10 || best.aspectRatio >= 1.24 ? 'flow-ai' : 'gemini-sparkle';
  }

  const pad = getDefaultPadding(paddingPx, detectedType);
  const rawW = best.maxX - best.minX + 1;
  const rawH = best.maxY - best.minY + 1;
  const x = clamp(best.minX - pad, 0, Math.max(0, imgW - 4));
  const y = clamp(best.minY - pad, 0, Math.max(0, imgH - 4));
  const width = clamp(rawW + pad * 2, 4, imgW - x);
  const height = clamp(rawH + pad * 2, 4, imgH - y);
  const confidence = Number(clamp((best.top25Mean - thresh) / 28 + 0.55, 0.55, 0.99).toFixed(2));

  const region: IDetectedWatermarkRegion = {
    x,
    y,
    width,
    height,
    imageWidth: imgW,
    imageHeight: imgH,
    detectedType,
    algorithmUsed: resolveAlgorithm(algorithm, detectedType),
    detectionSource: 'batch-consensus',
    confidence,
  };

  let exactAlphaMap: IExactAlphaMap | null = null;
  if (mode !== 'flow-ai') {
    exactAlphaMap = await extractExactAlphaMapForGroup(groupPaths, imgW, imgH, region);
    if (exactAlphaMap) {
      region.x = exactAlphaMap.x;
      region.y = exactAlphaMap.y;
      region.width = exactAlphaMap.width;
      region.height = exactAlphaMap.height;
      region.detectedType = 'gemini-sparkle';
      region.hasExactAlphaMap = true;
      region.maxAlpha = Number(exactAlphaMap.maxAlpha.toFixed(3));
      region.algorithmUsed =
        algorithm === 'auto' || algorithm === 'reverse-alpha'
          ? 'exact-reverse-alpha'
          : resolveAlgorithm(algorithm, 'gemini-sparkle');
    }
  }

  return {
    detected: true,
    sampleCount: N,
    region,
    exactAlphaMap,
  };
}

/**
 * Extract an empirical pixel-exact alpha(x, y) map for semi-transparent watermarks (e.g. Gemini sparkle)
 * across uniform dark/mid scenes in the same resolution group. Returns null for opaque badges like Flow AI.
 */
async function extractExactAlphaMapForGroup(
  groupPaths: string[],
  imgW: number,
  imgH: number,
  region: IDetectedWatermarkRegion
): Promise<IExactAlphaMap | null> {
  const margin = 6;
  const boxX = clamp(region.x - margin, 0, Math.max(0, imgW - 8));
  const boxY = clamp(region.y - margin, 0, Math.max(0, imgH - 8));
  const boxW = clamp(region.width + margin * 2, 8, imgW - boxX);
  const boxH = clamp(region.height + margin * 2, 8, imgH - boxY);

  const ringPad = 10;
  const exX = clamp(boxX - ringPad, 0, imgW - 1);
  const exY = clamp(boxY - ringPad, 0, imgH - 1);
  const exX1 = clamp(boxX + boxW + ringPad, 1, imgW);
  const exY1 = clamp(boxY + boxH + ringPad, 1, imgH);
  const exW = exX1 - exX;
  const exH = exY1 - exY;

  const innerX0 = boxX - exX;
  const innerY0 = boxY - exY;
  const innerX1 = innerX0 + boxW;
  const innerY1 = innerY0 + boxH;

  const maxSamples = Math.min(40, groupPaths.length);
  const sampledPaths: string[] = [];
  for (let i = 0; i < maxSamples; i++) {
    const idx = Math.min(groupPaths.length - 1, Math.floor((i * groupPaths.length) / maxSamples));
    sampledPaths.push(groupPaths[idx]);
  }

  interface CleanPatch {
    buf: Buffer;
    bg: [number, number, number];
    spread: number;
    lum: number;
  }

  const allPatches: CleanPatch[] = [];
  for (const fp of sampledPaths) {
    try {
      const buf = await sharp(fp)
        .rotate()
        .extract({ left: exX, top: exY, width: exW, height: exH })
        .ensureAlpha()
        .raw()
        .toBuffer();

      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];

      for (let y = 0; y < exH; y++) {
        for (let x = 0; x < exW; x++) {
          if (x >= innerX0 && x < innerX1 && y >= innerY0 && y < innerY1) continue;
          const idx = (y * exW + x) * 4;
          rs.push(buf[idx]);
          gs.push(buf[idx + 1]);
          bs.push(buf[idx + 2]);
        }
      }

      if (rs.length < 20) continue;
      rs.sort((a, b) => a - b);
      gs.sort((a, b) => a - b);
      bs.sort((a, b) => a - b);

      const mr = medianOfSorted(rs);
      const mg = medianOfSorted(gs);
      const mb = medianOfSorted(bs);
      const spread =
        (rs[Math.floor(rs.length * 0.9)] - rs[Math.floor(rs.length * 0.1)]) +
        (gs[Math.floor(gs.length * 0.9)] - gs[Math.floor(gs.length * 0.1)]) +
        (bs[Math.floor(bs.length * 0.9)] - bs[Math.floor(bs.length * 0.1)]);
      const lum = mr * 0.299 + mg * 0.587 + mb * 0.114;

      allPatches.push({ buf, bg: [mr, mg, mb], spread, lum });
    } catch {
      // Skip unreadable file
    }
  }

  let cleanPatches = allPatches.filter((p) => p.spread < 36 && p.lum < 215);
  if (cleanPatches.length < 5) {
    cleanPatches = allPatches.filter((p) => p.spread < 75 && p.lum < 230);
  }
  if (cleanPatches.length < 4) {
    return null;
  }

  const rawAlpha = new Float32Array(boxW * boxH);
  const signedAlpha = new Float32Array(boxW * boxH);

  for (let y = 0; y < boxH; y++) {
    for (let x = 0; x < boxW; x++) {
      const ests: number[] = [];
      for (const p of cleanPatches) {
        const idx = ((y + innerY0) * exW + (x + innerX0)) * 4;
        for (let c = 0; c < 3; c++) {
          const denom = 255 - p.bg[c];
          if (denom > 40) {
            ests.push((p.buf[idx + c] - p.bg[c]) / denom);
          }
        }
      }
      if (ests.length === 0) continue;
      ests.sort((a, b) => a - b);
      const med = medianOfSorted(ests);
      signedAlpha[y * boxW + x] = med;
      rawAlpha[y * boxW + x] = clamp(med, 0, 0.88);
    }
  }

  // Core mask (>= 0.025) + 2px dilation to preserve soft sparkle tips while suppressing outer noise
  const core = new Uint8Array(boxW * boxH);
  let coreMinX = boxW;
  let coreMaxX = -1;
  let coreMinY = boxH;
  let coreMaxY = -1;

  for (let y = 0; y < boxH; y++) {
    for (let x = 0; x < boxW; x++) {
      if (rawAlpha[y * boxW + x] >= 0.025) {
        core[y * boxW + x] = 1;
        if (x < coreMinX) coreMinX = x;
        if (x > coreMaxX) coreMaxX = x;
        if (y < coreMinY) coreMinY = y;
        if (y > coreMaxY) coreMaxY = y;
      }
    }
  }

  if (coreMaxX < coreMinX || coreMaxY < coreMinY) return null;

  // Reject opaque badges with dark interior letters (e.g. Flow 'AI' pill where signedAlpha < -0.08 inside core box)
  let minSignedInsideCore = Infinity;
  for (let y = coreMinY; y <= coreMaxY; y++) {
    for (let x = coreMinX; x <= coreMaxX; x++) {
      const sa = signedAlpha[y * boxW + x];
      if (sa < minSignedInsideCore) minSignedInsideCore = sa;
    }
  }
  if (minSignedInsideCore < -0.08) {
    return null;
  }

  const dilatedCore = new Uint8Array(boxW * boxH);
  for (let y = 0; y < boxH; y++) {
    for (let x = 0; x < boxW; x++) {
      if (core[y * boxW + x] !== 1) continue;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= boxH) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= boxW) continue;
          dilatedCore[ny * boxW + nx] = 1;
        }
      }
    }
  }

  let maxAlpha = 0;
  let nonZeroCount = 0;
  let tightMinX = boxW;
  let tightMaxX = -1;
  let tightMinY = boxH;
  let tightMaxY = -1;

  for (let y = 0; y < boxH; y++) {
    for (let x = 0; x < boxW; x++) {
      const pos = y * boxW + x;
      if (dilatedCore[pos] !== 1 || rawAlpha[pos] < 0.005) {
        rawAlpha[pos] = 0;
        continue;
      }
      const a = rawAlpha[pos];
      if (a > maxAlpha) maxAlpha = a;
      nonZeroCount++;
      if (x < tightMinX) tightMinX = x;
      if (x > tightMaxX) tightMaxX = x;
      if (y < tightMinY) tightMinY = y;
      if (y > tightMaxY) tightMaxY = y;
    }
  }

  if (maxAlpha < 0.08 || maxAlpha > 0.78 || nonZeroCount < 40 || tightMaxX < tightMinX) {
    return null;
  }

  const tx0 = clamp(tightMinX - 2, 0, boxW - 1);
  const ty0 = clamp(tightMinY - 2, 0, boxH - 1);
  const tx1 = clamp(tightMaxX + 2, 0, boxW - 1);
  const ty1 = clamp(tightMaxY + 2, 0, boxH - 1);
  const finalW = tx1 - tx0 + 1;
  const finalH = ty1 - ty0 + 1;

  const tightData = new Float32Array(finalW * finalH);
  for (let y = 0; y < finalH; y++) {
    for (let x = 0; x < finalW; x++) {
      tightData[y * finalW + x] = rawAlpha[(ty0 + y) * boxW + (tx0 + x)];
    }
  }

  return {
    x: boxX + tx0,
    y: boxY + ty0,
    width: finalW,
    height: finalH,
    imageWidth: imgW,
    imageHeight: imgH,
    data: tightData,
    maxAlpha,
    sampleCount: cleanPatches.length,
  };
}

async function getOrComputeConsensusForGroup(
  groupPaths: string[],
  imgW: number,
  imgH: number,
  mode: WatermarkMode,
  algorithm: WatermarkAlgorithm,
  paddingPx?: number
): Promise<ConsensusCacheEntry> {
  const dimKey = `${imgW}x${imgH}`;
  const cacheKey = buildConsensusCacheKey(groupPaths, dimKey, mode, paddingPx);
  const cached = getCachedConsensus(cacheKey);
  if (cached) {
    if (cached.region) {
      const resolvedAlgo: IDetectedWatermarkRegion['algorithmUsed'] =
        cached.exactAlphaMap && (algorithm === 'auto' || algorithm === 'reverse-alpha')
          ? 'exact-reverse-alpha'
          : resolveAlgorithm(algorithm, cached.region.detectedType);
      return {
        ...cached,
        region: { ...cached.region, algorithmUsed: resolvedAlgo },
      };
    }
    return cached;
  }

  const res = await detectConsensusForSameSizeGroup(
    groupPaths,
    imgW,
    imgH,
    mode,
    algorithm,
    paddingPx
  );

  const entry: ConsensusCacheEntry = {
    detected: res.detected,
    sampleCount: res.sampleCount,
    region: res.region,
    exactAlphaMap: res.exactAlphaMap ?? null,
    createdAt: Date.now(),
  };
  setCachedConsensus(cacheKey, entry);
  return entry;
}

/**
 * Public API for detecting a consistent corner watermark across a batch of images.
 * Picks the largest resolution group (if mixed) and returns normalized percentage coordinates.
 */
export async function detectBatchConsensusWatermark(
  filePaths: string[],
  mode: WatermarkMode = 'auto',
  algorithm: WatermarkAlgorithm = 'auto',
  paddingPx?: number
): Promise<IBatchDetectConsensusResult> {
  const groups = new Map<string, { width: number; height: number; paths: string[] }>();

  for (const fp of filePaths) {
    if (!fs.existsSync(fp)) continue;
    const dims = await getEffectiveDimensions(fp);
    if (!dims) continue;
    const key = `${dims.width}x${dims.height}`;
    let g = groups.get(key);
    if (!g) {
      g = { width: dims.width, height: dims.height, paths: [] };
      groups.set(key, g);
    }
    g.paths.push(fp);
  }

  if (groups.size === 0) {
    return {
      success: false,
      detected: false,
      sampleCount: 0,
      message: 'Không tìm thấy ảnh hợp lệ để phân tích.',
    };
  }

  const largestGroup = Array.from(groups.values()).sort((a, b) => b.paths.length - a.paths.length)[0];

  if (largestGroup.paths.length < 3) {
    return {
      success: true,
      detected: false,
      sampleCount: largestGroup.paths.length,
      message: 'Cần ít nhất 3 ảnh cùng kích thước để tự dò đồng thuận theo lô.',
    };
  }

  const res = await getOrComputeConsensusForGroup(
    largestGroup.paths,
    largestGroup.width,
    largestGroup.height,
    mode,
    algorithm,
    paddingPx
  );

  if (!res.detected || !res.region) {
    return {
      success: true,
      detected: false,
      sampleCount: res.sampleCount,
      message: 'Không phát hiện logo cố định ở góc dưới phải trong bộ ảnh này.',
    };
  }

  const r = res.region;
  const boxPercent: ICustomBoxPercent = {
    x: Number(((r.x / r.imageWidth) * 100).toFixed(2)),
    y: Number(((r.y / r.imageHeight) * 100).toFixed(2)),
    width: Number(((r.width / r.imageWidth) * 100).toFixed(2)),
    height: Number(((r.height / r.imageHeight) * 100).toFixed(2)),
  };

  const alphaInfo = r.hasExactAlphaMap && typeof r.maxAlpha === 'number'
    ? ` — đã trích xuất bản đồ Alpha chuẩn pixel (α max = ${Math.round(r.maxAlpha * 100)}%)`
    : '';

  return {
    success: true,
    detected: true,
    sampleCount: res.sampleCount,
    region: r,
    boxPercent,
    hasExactAlphaMap: r.hasExactAlphaMap,
    maxAlpha: r.maxAlpha,
    message: `Đã khóa vị trí logo (${r.detectedType}) từ ${res.sampleCount} ảnh mẫu (${r.imageWidth}×${r.imageHeight})${alphaInfo}.`,
  };
}

interface NccTemplate {
  w: number;
  h: number;
  weights: Float32Array;
  innerMask: Uint8Array;
  outerMask: Uint8Array;
  norm: number;
}

function buildSparkleTemplate(size: number): NccTemplate {
  const pad = Math.max(3, Math.round(size * 0.20));
  const w = size + pad * 2;
  const h = size + pad * 2;
  const weights = new Float32Array(w * h);
  const innerMask = new Uint8Array(w * h);
  const outerMask = new Uint8Array(w * h);

  const cx = (w - 1) * 0.5;
  const cy = (h - 1) * 0.5;
  const rx = size * 0.48;
  const ry = size * 0.48;

  let sum = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const u = Math.abs(x - cx) / Math.max(1, rx);
      const v = Math.abs(y - cy) / Math.max(1, ry);
      const dist = Math.pow(Math.pow(u, 0.60) + Math.pow(v, 0.60), 1 / 0.60);
      if (dist <= 0.96) {
        weights[idx] = 1.0;
        innerMask[idx] = 1;
      } else if (dist >= 1.15) {
        weights[idx] = -0.8;
        outerMask[idx] = 1;
      }
      sum += weights[idx];
    }
  }

  const mean = sum / (w * h);
  let normSq = 0;
  for (let i = 0; i < w * h; i++) {
    weights[i] -= mean;
    normSq += weights[i] * weights[i];
  }

  return { w, h, weights, innerMask, outerMask, norm: Math.sqrt(normSq) };
}

function buildFlowPillTemplate(pillH: number): NccTemplate {
  const pillW = Math.round(pillH * 1.42);
  const pad = Math.max(4, Math.round(pillH * 0.24));
  const w = pillW + pad * 2;
  const h = pillH + pad * 2;
  const weights = new Float32Array(w * h);
  const innerMask = new Uint8Array(w * h);
  const outerMask = new Uint8Array(w * h);

  const cx = (w - 1) * 0.5;
  const cy = (h - 1) * 0.5;
  const radius = pillH * 0.46;
  const innerHalfW = Math.max(0, pillW * 0.5 - radius);
  const innerHalfH = Math.max(0, pillH * 0.5 - radius);

  let sum = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const dx = Math.max(0, Math.abs(x - cx) - innerHalfW);
      const dy = Math.max(0, Math.abs(y - cy) - innerHalfH);
      const d = Math.hypot(dx, dy);
      if (d <= radius) {
        innerMask[idx] = 1;
        const nu = Math.abs(x - cx) / Math.max(1, pillW * 0.5);
        const nv = Math.abs(y - cy) / Math.max(1, pillH * 0.5);
        // Slightly dip center text zone to model dark 'AI' letters inside lighter pill
        weights[idx] = nu <= 0.45 && nv <= 0.42 ? 0.15 : 1.0;
      } else if (d >= radius + 2.0) {
        outerMask[idx] = 1;
        weights[idx] = -1.0;
      }
      sum += weights[idx];
    }
  }

  const mean = sum / (w * h);
  let normSq = 0;
  for (let i = 0; i < w * h; i++) {
    weights[i] -= mean;
    normSq += weights[i] * weights[i];
  }

  return { w, h, weights, innerMask, outerMask, norm: Math.sqrt(normSq) };
}

function evalTemplateAt(
  lum: Float32Array,
  roiW: number,
  tpl: NccTemplate,
  ox: number,
  oy: number,
  step: number
): number {
  let count = 0;
  let imgSum = 0;
  for (let ty = 0; ty < tpl.h; ty += step) {
    const rowOff = (oy + ty) * roiW + ox;
    for (let tx = 0; tx < tpl.w; tx += step) {
      imgSum += lum[rowOff + tx];
      count++;
    }
  }
  const imgMean = imgSum / Math.max(1, count);

  let dot = 0;
  let imgVar = 0;
  let tplVar = 0;
  for (let ty = 0; ty < tpl.h; ty += step) {
    const rowOff = (oy + ty) * roiW + ox;
    const tOff = ty * tpl.w;
    for (let tx = 0; tx < tpl.w; tx += step) {
      const iv = lum[rowOff + tx] - imgMean;
      const tv = tpl.weights[tOff + tx];
      dot += iv * tv;
      imgVar += iv * iv;
      if (step > 1) tplVar += tv * tv;
    }
  }

  const tNorm = step === 1 ? tpl.norm : Math.sqrt(tplVar);
  const denom = Math.sqrt(imgVar) * tNorm;
  if (denom < 1e-6) return 0;
  return dot / denom;
}

/**
 * Narrow-ROI Template Matching (NCC) for single-image fallback when batch consensus is unavailable.
 * Returns null if confidence thresholds are not met (prevents erasing real scene objects).
 */
function detectSingleImageWatermarkNCC(
  img: RawImageBuffer,
  options: IWatermarkRemovalOptions
): IDetectedWatermarkRegion | null {
  const { width: imgW, height: imgH, data } = img;
  const roiX = Math.max(0, Math.floor(imgW * 0.83));
  const roiY = Math.max(0, Math.floor(imgH * 0.80));
  const roiW = Math.max(16, imgW - 2 - roiX);
  const roiH = Math.max(16, imgH - 2 - roiY);

  const lum = new Float32Array(roiW * roiH);
  for (let ry = 0; ry < roiH; ry++) {
    const gy = roiY + ry;
    for (let rx = 0; rx < roiW; rx++) {
      const idx = (gy * imgW + (roiX + rx)) * 4;
      lum[ry * roiW + rx] = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
    }
  }

  const minDim = Math.min(imgW, imgH);
  const scaleFactors = [0.045, 0.060, 0.078, 0.098];

  interface NccHit {
    type: 'gemini-sparkle' | 'flow-ai';
    x: number;
    y: number;
    width: number;
    height: number;
    ncc: number;
  }

  let bestSparkle: NccHit | null = null;
  let bestFlow: NccHit | null = null;

  if (options.mode === 'auto' || options.mode === 'gemini-sparkle') {
    for (const sf of scaleFactors) {
      const size = clamp(Math.round(minDim * sf), 24, 110);
      const tpl = buildSparkleTemplate(size);
      if (tpl.w >= roiW - 2 || tpl.h >= roiH - 2) continue;

      let coarseScore = -1;
      let coarseX = 0;
      let coarseY = 0;
      const coarseStep = tpl.w > 48 ? 2 : 1;

      for (let oy = 0; oy <= roiH - tpl.h; oy += 3) {
        for (let ox = 0; ox <= roiW - tpl.w; ox += 3) {
          const score = evalTemplateAt(lum, roiW, tpl, ox, oy, coarseStep);
          if (score > coarseScore) {
            coarseScore = score;
            coarseX = ox;
            coarseY = oy;
          }
        }
      }

      if (coarseScore < 0.30) continue;

      let fineScore = -1;
      let fineX = coarseX;
      let fineY = coarseY;
      for (let oy = Math.max(0, coarseY - 3); oy <= Math.min(roiH - tpl.h, coarseY + 3); oy++) {
        for (let ox = Math.max(0, coarseX - 3); ox <= Math.min(roiW - tpl.w, coarseX + 3); ox++) {
          const score = evalTemplateAt(lum, roiW, tpl, ox, oy, 1);
          if (score > fineScore) {
            fineScore = score;
            fineX = ox;
            fineY = oy;
          }
        }
      }

      if (fineScore < 0.45) continue;

      // Verify positive brightness lift and no dark interior strokes
      const starLums: number[] = [];
      const ringLums: number[] = [];
      for (let ty = 0; ty < tpl.h; ty++) {
        const rowOff = (fineY + ty) * roiW + fineX;
        const tOff = ty * tpl.w;
        for (let tx = 0; tx < tpl.w; tx++) {
          const val = lum[rowOff + tx];
          if (tpl.innerMask[tOff + tx] === 1) starLums.push(val);
          else if (tpl.outerMask[tOff + tx] === 1) ringLums.push(val);
        }
      }
      starLums.sort((a, b) => a - b);
      ringLums.sort((a, b) => a - b);
      const starMean = starLums.reduce((a, b) => a + b, 0) / Math.max(1, starLums.length);
      const ringMean = ringLums.reduce((a, b) => a + b, 0) / Math.max(1, ringLums.length);
      const starP10 = starLums[Math.floor(starLums.length * 0.10)] ?? starMean;

      if (starMean - ringMean < 5 || starP10 < ringMean - 18) continue;

      const pad = Math.max(3, Math.round(size * 0.20));
      if (!bestSparkle || fineScore > bestSparkle.ncc) {
        bestSparkle = {
          type: 'gemini-sparkle',
          x: roiX + fineX + pad,
          y: roiY + fineY + pad,
          width: size,
          height: size,
          ncc: fineScore,
        };
      }
    }
  }

  if (options.mode === 'auto' || options.mode === 'flow-ai') {
    const flowScales = [0.040, 0.045, 0.055, 0.068];
    for (const sf of flowScales) {
      const pillH = clamp(Math.round(minDim * sf), 22, 90);
      const tpl = buildFlowPillTemplate(pillH);
      if (tpl.w >= roiW - 2 || tpl.h >= roiH - 2) continue;

      let coarseScore = -1;
      let coarseX = 0;
      let coarseY = 0;
      const coarseStep = tpl.w > 54 ? 2 : 1;

      for (let oy = 0; oy <= roiH - tpl.h; oy += 3) {
        for (let ox = 0; ox <= roiW - tpl.w; ox += 3) {
          const rawScore = evalTemplateAt(lum, roiW, tpl, ox, oy, coarseStep);
          // On pure white backgrounds, Flow gray pill appears darker than surround -> check abs only when checking uniformity later
          const score = Math.abs(rawScore);
          if (score > coarseScore) {
            coarseScore = score;
            coarseX = ox;
            coarseY = oy;
          }
        }
      }

      if (coarseScore < 0.28) continue;

      let fineScore = -1;
      let fineSigned = 0;
      let fineX = coarseX;
      let fineY = coarseY;
      for (let oy = Math.max(0, coarseY - 3); oy <= Math.min(roiH - tpl.h, coarseY + 3); oy++) {
        for (let ox = Math.max(0, coarseX - 3); ox <= Math.min(roiW - tpl.w, coarseX + 3); ox++) {
          const signed = evalTemplateAt(lum, roiW, tpl, ox, oy, 1);
          const score = Math.abs(signed);
          if (score > fineScore) {
            fineScore = score;
            fineSigned = signed;
            fineX = ox;
            fineY = oy;
          }
        }
      }

      if (fineScore < 0.45) continue;

      // Validate outer surround uniformity & pill body contrast
      const outerLums: number[] = [];
      const pillLums: number[] = [];
      for (let ty = 0; ty < tpl.h; ty++) {
        const rowOff = (fineY + ty) * roiW + fineX;
        const tOff = ty * tpl.w;
        for (let tx = 0; tx < tpl.w; tx++) {
          const val = lum[rowOff + tx];
          if (tpl.innerMask[tOff + tx] === 1) pillLums.push(val);
          else if (tpl.outerMask[tOff + tx] === 1) outerLums.push(val);
        }
      }
      outerLums.sort((a, b) => a - b);
      pillLums.sort((a, b) => a - b);
      const outerMedian = medianOfSorted(outerLums);
      const outerP15 = outerLums[Math.floor(outerLums.length * 0.15)] ?? outerMedian;
      const outerP85 = outerLums[Math.floor(outerLums.length * 0.85)] ?? outerMedian;
      const pillP15 = pillLums[Math.floor(pillLums.length * 0.15)] ?? 0;
      const pillP75 = pillLums[Math.floor(pillLums.length * 0.75)] ?? 0;
      const pillP85 = pillLums[Math.floor(pillLums.length * 0.85)] ?? 0;

      // Reject scene corners & plain dark text on light background (where pill body matches outer surround)
      if (outerP85 - outerP15 > 42) continue;
      if (fineSigned < 0 && outerMedian < 215) continue;
      if (Math.abs(pillP75 - outerMedian) < 16) continue;
      if (pillP85 - pillP15 < 22) continue;

      // Tight Pill Bounds Refinement: enclose the ENTIRE pill body + AI letters without stretching onto adjacent scene objects
      const pillPad = Math.max(4, Math.round(pillH * 0.24));
      const basePillW = Math.round(pillH * 1.42);
      const expX0 = clamp(fineX + pillPad - 6, 0, roiW - 1);
      const expY0 = clamp(fineY + pillPad - 4, 0, roiH - 1);
      const expX1 = clamp(fineX + pillPad + basePillW + 6, 0, roiW - 1);
      const expY1 = clamp(fineY + pillPad + pillH + 4, 0, roiH - 1);

      let minPx = expX1;
      let maxPx = expX0;
      let minPy = expY1;
      let maxPy = expY0;
      let foundBody = false;

      for (let ry = expY0; ry <= expY1; ry++) {
        for (let rx = expX0; rx <= expX1; rx++) {
          const diff = Math.abs(lum[ry * roiW + rx] - outerMedian);
          if (diff >= 16) {
            foundBody = true;
            if (rx < minPx) minPx = rx;
            if (rx > maxPx) maxPx = rx;
            if (ry < minPy) minPy = ry;
            if (ry > maxPy) maxPy = ry;
          }
        }
      }

      const finalX = foundBody ? roiX + minPx : roiX + fineX + pillPad;
      const finalY = foundBody ? roiY + minPy : roiY + fineY + pillPad;
      const finalW = foundBody
        ? clamp(maxPx - minPx + 1, basePillW, basePillW + 10)
        : basePillW;
      const finalH = foundBody
        ? clamp(maxPy - minPy + 1, pillH, pillH + 10)
        : pillH;

      if (!bestFlow || fineScore > bestFlow.ncc) {
        bestFlow = {
          type: 'flow-ai',
          x: finalX,
          y: finalY,
          width: finalW,
          height: finalH,
          ncc: fineScore,
        };
      }
    }
  }

  let winner: NccHit | null = null;
  if (options.mode === 'gemini-sparkle') {
    winner = bestSparkle;
  } else if (options.mode === 'flow-ai') {
    winner = bestFlow;
  } else {
    if (bestSparkle && bestFlow) {
      winner = bestFlow.ncc >= bestSparkle.ncc ? bestFlow : bestSparkle;
    } else {
      winner = bestFlow || bestSparkle;
    }
  }

  if (!winner) return null;

  const pad = getDefaultPadding(options.paddingPx, winner.type);
  const x = clamp(winner.x - pad, 0, Math.max(0, imgW - 4));
  const y = clamp(winner.y - pad, 0, Math.max(0, imgH - 4));
  const width = clamp(winner.width + pad * 2, 4, imgW - x);
  const height = clamp(winner.height + pad * 2, 4, imgH - y);

  return {
    x,
    y,
    width,
    height,
    imageWidth: imgW,
    imageHeight: imgH,
    detectedType: winner.type,
    algorithmUsed: resolveAlgorithm(options.algorithm, winner.type),
    detectionSource: 'template-ncc',
    confidence: Number(clamp(winner.ncc, 0, 0.99).toFixed(2)),
  };
}

/**
 * Verify whether a watermark is actually visible inside a locked consensus box.
 * Prevents altering pure-white or flat corners where the watermark is invisible.
 */
function hasWatermarkPresence(img: RawImageBuffer, region: IDetectedWatermarkRegion): { present: boolean; reason?: string } {
  const { data, width: imgW, height: imgH } = img;
  const pad = 4;
  const px0 = clamp(region.x - pad, 0, imgW - 1);
  const py0 = clamp(region.y - pad, 0, imgH - 1);
  const px1 = clamp(region.x + region.width - 1 + pad, 0, imgW - 1);
  const py1 = clamp(region.y + region.height - 1 + pad, 0, imgH - 1);

  const ringR: number[] = [];
  const ringG: number[] = [];
  const ringB: number[] = [];
  const ringLum: number[] = [];

  for (let gy = py0; gy <= py1; gy++) {
    for (let gx = px0; gx <= px1; gx++) {
      const inBox =
        gx >= region.x &&
        gx < region.x + region.width &&
        gy >= region.y &&
        gy < region.y + region.height;
      if (inBox) continue;
      const idx = (gy * imgW + gx) * 4;
      ringR.push(data[idx]);
      ringG.push(data[idx + 1]);
      ringB.push(data[idx + 2]);
      ringLum.push(data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114);
    }
  }

  if (ringLum.length === 0) return { present: true };

  ringR.sort((a, b) => a - b);
  ringG.sort((a, b) => a - b);
  ringB.sort((a, b) => a - b);
  const medR = medianOfSorted(ringR);
  const medG = medianOfSorted(ringG);
  const medB = medianOfSorted(ringB);
  const meanRingLum = ringLum.reduce((a, b) => a + b, 0) / ringLum.length;

  const absDiffs: number[] = [];
  for (let gy = region.y; gy < region.y + region.height; gy++) {
    for (let gx = region.x; gx < region.x + region.width; gx++) {
      const idx = (gy * imgW + gx) * 4;
      const d = Math.max(
        Math.abs(data[idx] - medR),
        Math.abs(data[idx + 1] - medG),
        Math.abs(data[idx + 2] - medB)
      );
      absDiffs.push(d);
    }
  }

  absDiffs.sort((a, b) => a - b);
  const p90 = absDiffs[Math.floor(absDiffs.length * 0.90)] ?? 0;
  const p95 = absDiffs[Math.floor(absDiffs.length * 0.95)] ?? 0;

  if (meanRingLum > 244 && p90 < 5.5) {
    return {
      present: false,
      reason: 'Góc dưới phải là nền trắng thuần / logo không hiện rõ — giữ nguyên ảnh gốc',
    };
  }
  if (p95 < 4.0) {
    return {
      present: false,
      reason: 'Vùng góc đồng nhất không có dấu hiệu logo — giữ nguyên ảnh gốc',
    };
  }

  return { present: true };
}

/**
 * Alpha-map-verified presence check: confirms the pixel brightness pattern inside the
 * locked region actually matches the semi-transparent watermark profile (not an unrelated scene line or Flow image).
 */
function hasExactAlphaWatermarkPresence(
  img: RawImageBuffer,
  alphaMap: IExactAlphaMap
): { present: boolean; reason?: string } {
  const { data, width: imgW, height: imgH } = img;
  const { x: mapX, y: mapY, width: mapW, height: mapH, data: aData, maxAlpha } = alphaMap;

  const pad = 3;
  const px0 = clamp(mapX - pad, 0, imgW - 1);
  const py0 = clamp(mapY - pad, 0, imgH - 1);
  const px1 = clamp(mapX + mapW - 1 + pad, 0, imgW - 1);
  const py1 = clamp(mapY + mapH - 1 + pad, 0, imgH - 1);

  const coreLums: number[] = [];
  const outerLums: number[] = [];

  for (let gy = py0; gy <= py1; gy++) {
    for (let gx = px0; gx <= px1; gx++) {
      const idx = (gy * imgW + gx) * 4;
      const lum = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;

      const lx = gx - mapX;
      const ly = gy - mapY;
      if (lx >= 0 && lx < mapW && ly >= 0 && ly < mapH) {
        const a = aData[ly * mapW + lx];
        if (a >= 0.14) {
          coreLums.push(lum);
        } else if (a === 0) {
          outerLums.push(lum);
        }
      } else {
        outerLums.push(lum);
      }
    }
  }

  if (coreLums.length < 20 || outerLums.length < 20) {
    return { present: true };
  }

  const sortedCore = [...coreLums].sort((a, b) => a - b);
  const sortedOuter = [...outerLums].sort((a, b) => a - b);
  const coreMed = medianOfSorted(sortedCore);
  const outerMed = medianOfSorted(sortedOuter);

  if (outerMed > 245) {
    return {
      present: false,
      reason: 'Góc dưới phải là nền trắng thuần / logo không hiện rõ — giữ nguyên ảnh gốc',
    };
  }

  const expectedLift = maxAlpha * (255 - outerMed) * 0.65;
  const lift = coreMed - outerMed;
  const brightThreshold = outerMed + Math.max(4, expectedLift * 0.28);

  let coreBright = 0;
  for (const v of coreLums) {
    if (v >= brightThreshold) coreBright++;
  }
  let outerBright = 0;
  for (const v of outerLums) {
    if (v >= brightThreshold) outerBright++;
  }

  const coreBrightFrac = coreBright / coreLums.length;
  const outerBrightFrac = outerBright / outerLums.length;

  if (lift >= Math.max(4, expectedLift * 0.25) && coreBrightFrac - outerBrightFrac >= 0.35) {
    return { present: true };
  }

  return {
    present: false,
    reason: 'Không khớp mẫu logo Gemini tại vị trí chính — giữ nguyên hoặc thử nhận diện loại khác',
  };
}

function buildCustomBoxRegion(
  imgW: number,
  imgH: number,
  options: IWatermarkRemovalOptions
): IDetectedWatermarkRegion {
  const customBox = options.customBox!;
  const paddingPx = getDefaultPadding(options.paddingPx ?? 0, 'custom');
  const bx = clamp(Math.round((customBox.x / 100) * imgW), 0, Math.max(0, imgW - 4));
  const by = clamp(Math.round((customBox.y / 100) * imgH), 0, Math.max(0, imgH - 4));
  const bw = clamp(Math.round((customBox.width / 100) * imgW), 4, imgW - bx);
  const bh = clamp(Math.round((customBox.height / 100) * imgH), 4, imgH - by);

  const x = clamp(bx - paddingPx, 0, Math.max(0, imgW - 4));
  const y = clamp(by - paddingPx, 0, Math.max(0, imgH - 4));
  const width = clamp(bw + paddingPx * 2, 4, imgW - x);
  const height = clamp(bh + paddingPx * 2, 4, imgH - y);

  return {
    x,
    y,
    width,
    height,
    imageWidth: imgW,
    imageHeight: imgH,
    detectedType: 'custom',
    algorithmUsed: resolveAlgorithm(options.algorithm, 'custom'),
    detectionSource: 'custom-box',
    confidence: 1,
  };
}

/**
 * Evaluate parametric 4-point Gemini sparkle shape distance at normalized offset (dx, dy).
 */
function sparkleAlphaShape(dx: number, dy: number, rx: number, ry: number): number {
  const u = Math.abs(dx) / Math.max(1, rx);
  const v = Math.abs(dy) / Math.max(1, ry);
  if (u > 1.12 || v > 1.12) return 0;
  const dist = Math.pow(Math.pow(u, 0.60) + Math.pow(v, 0.60), 1 / 0.60);
  if (dist <= 0.84) return 1.0;
  if (dist >= 1.08) return 0.0;
  const t = (1.08 - dist) / (1.08 - 0.84);
  return t * t * (3 - 2 * t);
}

/**
 * Algorithm A: Reverse Alpha Blending for semi-transparent Gemini 4-point sparkle watermark.
 */
function applyReverseAlphaSparkle(img: RawImageBuffer, region: IDetectedWatermarkRegion): void {
  const { data, width: imgW, height: imgH } = img;

  const pad = 10;
  const pX0 = clamp(region.x - pad, 0, imgW - 1);
  const pY0 = clamp(region.y - pad, 0, imgH - 1);
  const pX1 = clamp(region.x + region.width - 1 + pad, 0, imgW - 1);
  const pY1 = clamp(region.y + region.height - 1 + pad, 0, imgH - 1);

  const ringR: number[] = [];
  const ringG: number[] = [];
  const ringB: number[] = [];
  for (let gy = pY0; gy <= pY1; gy++) {
    for (let gx = pX0; gx <= pX1; gx++) {
      const inInner =
        gx >= region.x &&
        gx < region.x + region.width &&
        gy >= region.y &&
        gy < region.y + region.height;
      if (inInner) continue;
      const idx = (gy * imgW + gx) * 4;
      ringR.push(data[idx]);
      ringG.push(data[idx + 1]);
      ringB.push(data[idx + 2]);
    }
  }
  ringR.sort((a, b) => a - b);
  ringG.sort((a, b) => a - b);
  ringB.sort((a, b) => a - b);
  const bgR = medianOfSorted(ringR);
  const bgG = medianOfSorted(ringG);
  const bgB = medianOfSorted(ringB);
  const bgLum = bgR * 0.299 + bgG * 0.587 + bgB * 0.114;

  const baseCx = region.x + (region.width - 1) * 0.5;
  const baseCy = region.y + (region.height - 1) * 0.5;
  const baseRx = Math.max(6, region.width * 0.44);
  const baseRy = Math.max(6, region.height * 0.44);

  let centerLumSum = 0;
  let centerCount = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const gx = clamp(Math.round(baseCx + dx), 0, imgW - 1);
      const gy = clamp(Math.round(baseCy + dy), 0, imgH - 1);
      const idx = (gy * imgW + gx) * 4;
      centerLumSum += data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
      centerCount++;
    }
  }
  const centerLum = centerLumSum / Math.max(1, centerCount);
  const denom = Math.max(15, 255 - bgLum);
  const estAlpha = clamp((centerLum - bgLum) / denom, 0.10, 0.65);

  const evaluateFit = (cx: number, cy: number, rx: number, ry: number, alphaPeak: number): number => {
    let err = 0;
    let count = 0;
    for (let gy = region.y; gy < region.y + region.height; gy += 2) {
      for (let gx = region.x; gx < region.x + region.width; gx += 2) {
        const shape = sparkleAlphaShape(gx - cx, gy - cy, rx, ry);
        const alpha = clamp(shape * alphaPeak, 0, 0.72);
        const idx = (gy * imgW + gx) * 4;
        const inv = 1 / (1 - alpha);
        const rr = clamp((data[idx] - alpha * 255) * inv, 0, 255);
        const rg = clamp((data[idx + 1] - alpha * 255) * inv, 0, 255);
        const rb = clamp((data[idx + 2] - alpha * 255) * inv, 0, 255);
        const dr = rr - bgR;
        const dg = rg - bgG;
        const db = rb - bgB;
        err += dr * dr + dg * dg + db * db;
        count++;
      }
    }
    return err / Math.max(1, count);
  };

  let bestParams = {
    cx: baseCx,
    cy: baseCy,
    rx: baseRx,
    ry: baseRy,
    alphaPeak: estAlpha,
    err: Infinity,
  };

  const scales = [0.65, 0.75, 0.85, 0.95, 1.05];
  const alphaCandidates = [
    clamp(estAlpha - 0.08, 0.08, 0.68),
    estAlpha,
    clamp(estAlpha + 0.08, 0.08, 0.68),
  ];

  for (const sc of scales) {
    const rx = baseRx * sc;
    const ry = baseRy * sc;
    for (let ox = -4; ox <= 4; ox += 2) {
      for (let oy = -4; oy <= 4; oy += 2) {
        for (const ap of alphaCandidates) {
          const err = evaluateFit(baseCx + ox, baseCy + oy, rx, ry, ap);
          if (err < bestParams.err) {
            bestParams = { cx: baseCx + ox, cy: baseCy + oy, rx, ry, alphaPeak: ap, err };
          }
        }
      }
    }
  }

  const fineCx0 = bestParams.cx;
  const fineCy0 = bestParams.cy;
  const fineRx0 = bestParams.rx;
  const fineRy0 = bestParams.ry;
  const fineAp0 = bestParams.alphaPeak;

  for (let ox = -2; ox <= 2; ox++) {
    for (let oy = -2; oy <= 2; oy++) {
      for (let da = -0.05; da <= 0.051; da += 0.025) {
        const ap = clamp(fineAp0 + da, 0.08, 0.68);
        const err = evaluateFit(fineCx0 + ox, fineCy0 + oy, fineRx0, fineRy0, ap);
        if (err < bestParams.err) {
          bestParams = { cx: fineCx0 + ox, cy: fineCy0 + oy, rx: fineRx0, ry: fineRy0, alphaPeak: ap, err };
        }
      }
    }
  }

  for (let gy = region.y; gy < region.y + region.height; gy++) {
    for (let gx = region.x; gx < region.x + region.width; gx++) {
      const shape = sparkleAlphaShape(gx - bestParams.cx, gy - bestParams.cy, bestParams.rx, bestParams.ry);
      if (shape <= 0.01) continue;

      const alpha = clamp(shape * bestParams.alphaPeak, 0, 0.72);
      const idx = (gy * imgW + gx) * 4;
      const inv = 1 / (1 - alpha);

      const nr = clamp((data[idx] - alpha * 255) * inv, 0, 255);
      const ng = clamp((data[idx + 1] - alpha * 255) * inv, 0, 255);
      const nb = clamp((data[idx + 2] - alpha * 255) * inv, 0, 255);

      const blend = shape < 0.15 ? shape / 0.15 : 1.0;
      data[idx] = Math.round(data[idx] * (1 - blend) + nr * blend);
      data[idx + 1] = Math.round(data[idx + 1] * (1 - blend) + ng * blend);
      data[idx + 2] = Math.round(data[idx + 2] * (1 - blend) + nb * blend);
    }
  }
}

/**
 * Algorithm A2: Exact Multi-Image Alpha Map Reverse Blending + Edge-Preserving 1px Bilateral De-ringing.
 * Restores underlying black line art and textures 100% intact while eliminating WebP/JPEG edge hairlines.
 */
function applyExactAlphaMap(img: RawImageBuffer, alphaMap: IExactAlphaMap): void {
  const { data, width: imgW, height: imgH } = img;
  const { x: mapX, y: mapY, width: mapW, height: mapH, data: aData } = alphaMap;

  // Pass 1: Exact inverse linear blending per pixel
  for (let ly = 0; ly < mapH; ly++) {
    const gy = mapY + ly;
    if (gy < 0 || gy >= imgH) continue;
    for (let lx = 0; lx < mapW; lx++) {
      const gx = mapX + lx;
      if (gx < 0 || gx >= imgW) continue;
      const a = aData[ly * mapW + lx];
      if (a <= 0) continue;

      const idx = (gy * imgW + gx) * 4;
      const inv = 1 / (1 - a);
      data[idx] = Math.round(clamp((data[idx] - a * 255) * inv, 0, 255));
      data[idx + 1] = Math.round(clamp((data[idx + 1] - a * 255) * inv, 0, 255));
      data[idx + 2] = Math.round(clamp((data[idx + 2] - a * 255) * inv, 0, 255));
    }
  }

  // Pass 2: Edge-preserving 3x3 bilateral filter on boundary pixels (0 < a < 0.18 or steep alpha transition)
  const pad = 2;
  const px0 = clamp(mapX - pad, 0, imgW - 1);
  const py0 = clamp(mapY - pad, 0, imgH - 1);
  const px1 = clamp(mapX + mapW - 1 + pad, 0, imgW - 1);
  const py1 = clamp(mapY + mapH - 1 + pad, 0, imgH - 1);
  const pw = px1 - px0 + 1;
  const ph = py1 - py0 + 1;

  const snapR = new Float32Array(pw * ph);
  const snapG = new Float32Array(pw * ph);
  const snapB = new Float32Array(pw * ph);

  for (let py = 0; py < ph; py++) {
    const gy = py0 + py;
    for (let px = 0; px < pw; px++) {
      const gx = px0 + px;
      const srcIdx = (gy * imgW + gx) * 4;
      const p = py * pw + px;
      snapR[p] = data[srcIdx];
      snapG[p] = data[srcIdx + 1];
      snapB[p] = data[srcIdx + 2];
    }
  }

  const twoSigmaSq = 2 * 14 * 14;
  for (let ly = 0; ly < mapH; ly++) {
    const gy = mapY + ly;
    if (gy <= 0 || gy >= imgH - 1) continue;
    for (let lx = 0; lx < mapW; lx++) {
      const gx = mapX + lx;
      if (gx <= 0 || gx >= imgW - 1) continue;
      const a = aData[ly * mapW + lx];

      let isBoundary = a > 0 && a < 0.18;
      if (!isBoundary && a > 0) {
        const aL = lx > 0 ? aData[ly * mapW + (lx - 1)] : 0;
        const aR = lx < mapW - 1 ? aData[ly * mapW + (lx + 1)] : 0;
        const aU = ly > 0 ? aData[(ly - 1) * mapW + lx] : 0;
        const aD = ly < mapH - 1 ? aData[(ly + 1) * mapW + lx] : 0;
        if (
          Math.abs(a - aL) > 0.08 ||
          Math.abs(a - aR) > 0.08 ||
          Math.abs(a - aU) > 0.08 ||
          Math.abs(a - aD) > 0.08
        ) {
          isBoundary = true;
        }
      }
      if (!isBoundary) continue;

      const cPx = gx - px0;
      const cPy = gy - py0;
      const cPos = cPy * pw + cPx;
      const cr = snapR[cPos];
      const cg = snapG[cPos];
      const cb = snapB[cPos];

      let wSum = 0;
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nPos = (cPy + dy) * pw + (cPx + dx);
          const dr = snapR[nPos] - cr;
          const dg = snapG[nPos] - cg;
          const db = snapB[nPos] - cb;
          const distSq = dr * dr + dg * dg + db * db;
          const w = Math.exp(-distSq / twoSigmaSq);
          wSum += w;
          rAcc += snapR[nPos] * w;
          gAcc += snapG[nPos] * w;
          bAcc += snapB[nPos] * w;
        }
      }

      if (wSum > 0) {
        const dstIdx = (gy * imgW + gx) * 4;
        data[dstIdx] = Math.round(clamp(rAcc / wSum, 0, 255));
        data[dstIdx + 1] = Math.round(clamp(gAcc / wSum, 0, 255));
        data[dstIdx + 2] = Math.round(clamp(bAcc / wSum, 0, 255));
      }
    }
  }
}

/**
 * Algorithm B: Smart Harmonic Inpainting (8-direction IDW initialization + Gauss-Seidel SOR)
 * paired with local high-frequency grain/texture matching from adjacent clean pixels.
 */
function applySmartInpaint(
  img: RawImageBuffer,
  region: IDetectedWatermarkRegion,
  grainStrength: number
): void {
  const { data, width: imgW, height: imgH } = img;
  const effectiveGrain = clamp(grainStrength, 0, 1);

  const patchPad = 18;
  const px0 = clamp(region.x - patchPad, 0, imgW - 1);
  const py0 = clamp(region.y - patchPad, 0, imgH - 1);
  const px1 = clamp(region.x + region.width - 1 + patchPad, 0, imgW - 1);
  const py1 = clamp(region.y + region.height - 1 + patchPad, 0, imgH - 1);

  const pw = px1 - px0 + 1;
  const ph = py1 - py0 + 1;

  const mask = new Uint8Array(pw * ph);
  const rxLocal = region.x - px0;
  const ryLocal = region.y - py0;
  const rw = region.width;
  const rh = region.height;
  const cx = rxLocal + (rw - 1) * 0.5;
  const cy = ryLocal + (rh - 1) * 0.5;

  for (let ly = ryLocal; ly < ryLocal + rh; ly++) {
    for (let lx = rxLocal; lx < rxLocal + rw; lx++) {
      let inside = false;
      if (region.detectedType === 'flow-ai') {
        const radius = Math.min(rw, rh) * 0.42;
        const innerW = Math.max(0, rw * 0.5 - radius);
        const innerH = Math.max(0, rh * 0.5 - radius);
        const dx = Math.max(0, Math.abs(lx - cx) - innerW);
        const dy = Math.max(0, Math.abs(ly - cy) - innerH);
        inside = dx * dx + dy * dy <= radius * radius;
      } else if (region.detectedType === 'gemini-sparkle') {
        const u = (lx - cx) / Math.max(1, rw * 0.5);
        const v = (ly - cy) / Math.max(1, rh * 0.5);
        inside = u * u + v * v <= 1.05;
      } else {
        const radius = Math.min(3, Math.min(rw, rh) * 0.15);
        const innerW = Math.max(0, rw * 0.5 - radius);
        const innerH = Math.max(0, rh * 0.5 - radius);
        const dx = Math.max(0, Math.abs(lx - cx) - innerW);
        const dy = Math.max(0, Math.abs(ly - cy) - innerH);
        inside = dx * dx + dy * dy <= radius * radius;
      }

      if (inside) {
        mask[ly * pw + lx] = 1;
      }
    }
  }

  const rBuf = new Float32Array(pw * ph);
  const gBuf = new Float32Array(pw * ph);
  const bBuf = new Float32Array(pw * ph);

  for (let ly = 0; ly < ph; ly++) {
    const gy = py0 + ly;
    for (let lx = 0; lx < pw; lx++) {
      const gx = px0 + lx;
      const srcIdx = (gy * imgW + gx) * 4;
      const dstIdx = ly * pw + lx;
      rBuf[dstIdx] = data[srcIdx];
      gBuf[dstIdx] = data[srcIdx + 1];
      bBuf[dstIdx] = data[srcIdx + 2];
    }
  }

  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];

  const maskedIndices: number[] = [];
  for (let ly = 0; ly < ph; ly++) {
    for (let lx = 0; lx < pw; lx++) {
      const pos = ly * pw + lx;
      if (mask[pos] !== 1) continue;
      maskedIndices.push(pos);

      let wSum = 0;
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;

      for (const [dx, dy] of dirs) {
        let sx = lx + dx;
        let sy = ly + dy;
        let steps = 1;
        while (sx >= 0 && sx < pw && sy >= 0 && sy < ph) {
          const sPos = sy * pw + sx;
          if (mask[sPos] === 0) {
            const distSq = (dx * dx + dy * dy) * steps * steps;
            const weight = 1 / Math.max(1, distSq);
            wSum += weight;
            rAcc += rBuf[sPos] * weight;
            gAcc += gBuf[sPos] * weight;
            bAcc += bBuf[sPos] * weight;
            break;
          }
          sx += dx;
          sy += dy;
          steps++;
        }
      }

      if (wSum > 0) {
        rBuf[pos] = rAcc / wSum;
        gBuf[pos] = gAcc / wSum;
        bBuf[pos] = bAcc / wSum;
      }
    }
  }

  const omega = 1.72;
  const iterations = 150;
  for (let iter = 0; iter < iterations; iter++) {
    for (let k = 0; k < maskedIndices.length; k++) {
      const pos = maskedIndices[k];
      const ly = Math.floor(pos / pw);
      const lx = pos - ly * pw;

      const left = lx > 0 ? pos - 1 : pos;
      const right = lx < pw - 1 ? pos + 1 : pos;
      const up = ly > 0 ? pos - pw : pos;
      const down = ly < ph - 1 ? pos + pw : pos;

      const avgR = 0.25 * (rBuf[left] + rBuf[right] + rBuf[up] + rBuf[down]);
      const avgG = 0.25 * (gBuf[left] + gBuf[right] + gBuf[up] + gBuf[down]);
      const avgB = 0.25 * (bBuf[left] + bBuf[right] + bBuf[up] + bBuf[down]);

      rBuf[pos] = rBuf[pos] + omega * (avgR - rBuf[pos]);
      gBuf[pos] = gBuf[pos] + omega * (avgG - gBuf[pos]);
      bBuf[pos] = bBuf[pos] + omega * (avgB - bBuf[pos]);
    }
  }

  const resR = new Float32Array(pw * ph);
  const resG = new Float32Array(pw * ph);
  const resB = new Float32Array(pw * ph);

  if (effectiveGrain > 0) {
    for (let ly = 1; ly < ph - 1; ly++) {
      for (let lx = 1; lx < pw - 1; lx++) {
        const pos = ly * pw + lx;
        if (mask[pos] === 1) continue;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nPos = (ly + dy) * pw + (lx + dx);
            if (mask[nPos] === 0) {
              sumR += rBuf[nPos];
              sumG += gBuf[nPos];
              sumB += bBuf[nPos];
              cnt++;
            }
          }
        }
        if (cnt >= 5) {
          resR[pos] = rBuf[pos] - sumR / cnt;
          resG[pos] = gBuf[pos] - sumG / cnt;
          resB[pos] = bBuf[pos] - sumB / cnt;
        }
      }
    }
  }

  const cleanLeftOffset = Math.max(4, rw + 4);
  for (let ly = 0; ly < ph; ly++) {
    const gy = py0 + ly;
    for (let lx = 0; lx < pw; lx++) {
      const pos = ly * pw + lx;
      if (mask[pos] !== 1) continue;

      let grainR = 0;
      let grainG = 0;
      let grainB = 0;

      if (effectiveGrain > 0) {
        const srcLx = lx - cleanLeftOffset;
        let grainPos = -1;
        if (srcLx >= 1 && srcLx < pw - 1 && mask[ly * pw + srcLx] === 0) {
          grainPos = ly * pw + srcLx;
        } else {
          const srcLy = ly - Math.max(4, rh + 4);
          if (srcLy >= 1 && srcLy < ph - 1 && mask[srcLy * pw + lx] === 0) {
            grainPos = srcLy * pw + lx;
          }
        }

        if (grainPos !== -1) {
          grainR = clamp(resR[grainPos] * effectiveGrain, -18, 18);
          grainG = clamp(resG[grainPos] * effectiveGrain, -18, 18);
          grainB = clamp(resB[grainPos] * effectiveGrain, -18, 18);
        }
      }

      const gx = px0 + lx;
      const dstIdx = (gy * imgW + gx) * 4;
      data[dstIdx] = Math.round(clamp(rBuf[pos] + grainR, 0, 255));
      data[dstIdx + 1] = Math.round(clamp(gBuf[pos] + grainG, 0, 255));
      data[dstIdx + 2] = Math.round(clamp(bBuf[pos] + grainB, 0, 255));
    }
  }
}

async function encodeImageByExtension(
  raw: RawImageBuffer,
  outputPath: string,
  originalExt: string
): Promise<void> {
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  let pipeline = sharp(Buffer.from(raw.data), {
    raw: {
      width: raw.width,
      height: raw.height,
      channels: 4,
    },
  });

  if (originalExt === '.png') {
    pipeline = pipeline.png({ compressionLevel: 6 });
  } else if (originalExt === '.webp') {
    pipeline = pipeline.webp({ quality: 95 });
  } else {
    pipeline = pipeline.flatten({ background: '#000000' }).jpeg({ quality: 95, mozjpeg: false });
  }

  const outBuf = await pipeline.toBuffer();
  const tempPath = `${outputPath}.tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(tempPath, outBuf);
  if (fs.existsSync(outputPath)) {
    fs.unlinkSync(outputPath);
  }
  fs.renameSync(tempPath, outputPath);
}

function copyIfDifferentPath(inputPath: string, outputPath: string): void {
  if (path.resolve(inputPath) === path.resolve(outputPath)) return;
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.copyFileSync(inputPath, outputPath);
}

/**
 * Remove Google Gemini or Google Flow watermark from a single image file.
 * Supports locked batch-consensus regions, single-image NCC template matching,
 * and automatic skipping when no corner watermark is visible.
 */
export async function removeWatermarkFromImage(
  inputPath: string,
  outputPath: string,
  options: IWatermarkRemovalOptions
): Promise<IWatermarkRemovalResult> {
  const startedAt = Date.now();
  try {
    if (!fs.existsSync(inputPath)) {
      return {
        success: false,
        processingMs: Date.now() - startedAt,
        error: `Không tìm thấy file ảnh: ${inputPath}`,
      };
    }

    const inputBuffer = await fs.promises.readFile(inputPath);
    const { data, info } = await sharp(inputBuffer)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const raw: RawImageBuffer = {
      data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      width: info.width,
      height: info.height,
      channels: 4,
    };

    const skipIfNotDetected = options.skipIfNotDetected !== false;
    let region: IDetectedWatermarkRegion | null = null;
    let exactAlphaMap: IExactAlphaMap | undefined = options.exactAlphaMap;

    if (options.mode === 'custom' && options.customBox) {
      region = buildCustomBoxRegion(raw.width, raw.height, options);
    } else {
      let locked = options.lockedRegion;

      // Resolve consensus + exact alpha map from batch context when previewing a single image from a batch
      if (
        !locked &&
        options.contextFilePaths &&
        options.contextFilePaths.length >= 3
      ) {
        const sameSizePaths: string[] = [];
        for (const cp of options.contextFilePaths) {
          if (!fs.existsSync(cp)) continue;
          const dims = await getEffectiveDimensions(cp);
          if (dims && dims.width === raw.width && dims.height === raw.height) {
            sameSizePaths.push(cp);
          }
        }
        if (sameSizePaths.length >= 3) {
          const consensus = await getOrComputeConsensusForGroup(
            sameSizePaths,
            raw.width,
            raw.height,
            options.mode,
            options.algorithm,
            options.paddingPx
          );
          if (consensus.detected && consensus.region) {
            locked = consensus.region;
            exactAlphaMap = consensus.exactAlphaMap ?? undefined;
          }
        }
      }

      if (
        locked &&
        locked.imageWidth === raw.width &&
        locked.imageHeight === raw.height
      ) {
        const resolvedAlgo: IDetectedWatermarkRegion['algorithmUsed'] =
          exactAlphaMap && (options.algorithm === 'auto' || options.algorithm === 'reverse-alpha')
            ? 'exact-reverse-alpha'
            : resolveAlgorithm(options.algorithm, locked.detectedType);

        region = {
          ...locked,
          algorithmUsed: resolvedAlgo,
        };

        if (skipIfNotDetected) {
          const presence =
            exactAlphaMap && region.algorithmUsed === 'exact-reverse-alpha'
              ? hasExactAlphaWatermarkPresence(raw, exactAlphaMap)
              : hasWatermarkPresence(raw, region);

          if (!presence.present) {
            // In auto mode, check if this image carries the secondary watermark type (e.g. Flow AI inside a Gemini-majority batch)
            if (options.mode === 'auto') {
              const secondaryMode: WatermarkMode =
                locked.detectedType === 'gemini-sparkle' ? 'flow-ai' : 'gemini-sparkle';
              const secondaryRegion = detectSingleImageWatermarkNCC(raw, {
                ...options,
                mode: secondaryMode,
              });

              if (secondaryRegion) {
                region = secondaryRegion;
                exactAlphaMap = undefined;
              } else {
                copyIfDifferentPath(inputPath, outputPath);
                return {
                  success: true,
                  outputPath,
                  region,
                  skipped: true,
                  skipReason: presence.reason,
                  confidence: region.confidence,
                  processingMs: Date.now() - startedAt,
                };
              }
            } else {
              copyIfDifferentPath(inputPath, outputPath);
              return {
                success: true,
                outputPath,
                region,
                skipped: true,
                skipReason: presence.reason,
                confidence: region.confidence,
                processingMs: Date.now() - startedAt,
              };
            }
          }
        }
      } else {
        region = detectSingleImageWatermarkNCC(raw, options);
        if (!region) {
          copyIfDifferentPath(inputPath, outputPath);
          return {
            success: true,
            outputPath,
            skipped: true,
            skipReason: 'Không phát hiện logo tại góc dưới phải — giữ nguyên ảnh gốc',
            confidence: 0,
            processingMs: Date.now() - startedAt,
          };
        }
      }
    }

    if (region.algorithmUsed === 'ffmpeg-delogo') {
      const tempOut = `${outputPath}.tmp_${Date.now()}${path.extname(outputPath) || '.jpg'}`;
      const ffmpegRes = await removeLogoWithFfmpeg(inputPath, tempOut, {
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
        imageWidth: region.imageWidth,
        imageHeight: region.imageHeight,
      });

      if (!ffmpegRes.success || !fs.existsSync(tempOut)) {
        return {
          success: false,
          region,
          processingMs: Date.now() - startedAt,
          error: ffmpegRes.error || 'FFmpeg delogo failed',
        };
      }

      const outDir = path.dirname(outputPath);
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      fs.renameSync(tempOut, outputPath);

      return {
        success: true,
        outputPath,
        region,
        skipped: false,
        confidence: region.confidence,
        processingMs: Date.now() - startedAt,
      };
    }

    if (region.algorithmUsed === 'exact-reverse-alpha' && exactAlphaMap) {
      applyExactAlphaMap(raw, exactAlphaMap);
    } else if (region.algorithmUsed === 'lama-inpaint') {
      try {
        await inpaintRegionWithLama(raw, region);
      } catch (lamaErr: any) {
        console.warn(
          '[LaMa ONNX] Inpaint failed, falling back to smart-inpaint:',
          lamaErr?.message || lamaErr
        );
        region.algorithmUsed = 'smart-inpaint';
        applySmartInpaint(raw, region, options.grainStrength ?? 0.75);
      }
    } else if (region.algorithmUsed === 'reverse-alpha') {
      applyReverseAlphaSparkle(raw, region);
    } else {
      applySmartInpaint(raw, region, options.grainStrength ?? 0.75);
    }

    const ext = path.extname(outputPath || inputPath).toLowerCase();
    await encodeImageByExtension(raw, outputPath, ext);

    return {
      success: true,
      outputPath,
      region,
      skipped: false,
      confidence: region.confidence,
      processingMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    return {
      success: false,
      processingMs: Date.now() - startedAt,
      error: err?.message || 'Lỗi xử lý xóa logo',
    };
  }
}

function isPathInsideDir(targetPath: string, parentDir: string): boolean {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedParent = path.resolve(parentDir);
  const rel = path.relative(resolvedParent, resolvedTarget);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Batch-process multiple image files using automatic per-resolution Batch Consensus Detection
 * (when >= 3 images share the same resolution) and safe presence-checked removal.
 */
export async function batchRemoveWatermarks(
  params: IBatchWatermarkRemovalParams
): Promise<IBatchWatermarkRemovalResult> {
  const {
    filePaths,
    outputMode,
    outputDir,
    projectFolderPath,
    createBackup = true,
    options,
    onProgress,
    signal,
  } = params;

  const total = filePaths.length;
  const results: IBatchWatermarkItemResult[] = [];
  let completedCount = 0;
  let processedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  let resolvedOutputFolder = outputDir;
  let backupFolder: string | undefined;

  if (outputMode === 'overwrite-project') {
    if (!projectFolderPath) {
      throw new Error('Thiếu đường dẫn thư mục dự án để ghi đè ảnh.');
    }
    const scenesDir = path.join(projectFolderPath, 'scenes');
    resolvedOutputFolder = scenesDir;
    if (createBackup) {
      backupFolder = path.join(projectFolderPath, 'scenes_backup');
      if (!fs.existsSync(backupFolder)) {
        fs.mkdirSync(backupFolder, { recursive: true });
      }
    }
  } else {
    if (!fs.existsSync(resolvedOutputFolder)) {
      fs.mkdirSync(resolvedOutputFolder, { recursive: true });
    }
  }

  // Precompute resolution groups & Batch Consensus regions when mode !== 'custom'
  const fileDimKeys = new Map<string, string>();
  const consensusByDimKey = new Map<string, { region: IDetectedWatermarkRegion; exactAlphaMap?: IExactAlphaMap | null }>();
  const consensusRegions: IDetectedWatermarkRegion[] = [];

  if (options.mode !== 'custom' && !options.lockedRegion) {
    onProgress?.({
      phase: 'analyzing',
      completed: 0,
      total,
      percent: 0,
      processedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      message: `Đang phân tích vị trí logo chung (${total} ảnh)...`,
    });

    const groups = new Map<string, { width: number; height: number; paths: string[] }>();
    for (const fp of filePaths) {
      if (signal?.aborted) break;
      if (!fs.existsSync(fp)) continue;
      const dims = await getEffectiveDimensions(fp);
      if (!dims) continue;
      const key = `${dims.width}x${dims.height}`;
      fileDimKeys.set(fp, key);
      let g = groups.get(key);
      if (!g) {
        g = { width: dims.width, height: dims.height, paths: [] };
        groups.set(key, g);
      }
      g.paths.push(fp);
    }

    for (const [key, g] of groups.entries()) {
      if (signal?.aborted) break;
      if (g.paths.length >= 3) {
        const consensus = await getOrComputeConsensusForGroup(
          g.paths,
          g.width,
          g.height,
          options.mode,
          options.algorithm,
          options.paddingPx
        );
        if (consensus.detected && consensus.region) {
          consensusByDimKey.set(key, {
            region: consensus.region,
            exactAlphaMap: consensus.exactAlphaMap,
          });
          consensusRegions.push(consensus.region);
        }
      }
    }
  }

  const orderedResults: Array<IBatchWatermarkItemResult | undefined> = new Array(total);
  const BATCH_CONCURRENCY = 3;
  let nextIdx = 0;

  const emitItemProgress = (fileName: string, lastItem: IBatchWatermarkItemResult) => {
    completedCount++;
    onProgress?.({
      phase: 'processing',
      completed: completedCount,
      total,
      percent: total > 0 ? Math.min(100, Math.round((completedCount / total) * 100)) : 100,
      processedCount,
      skippedCount,
      failedCount,
      currentFileName: fileName,
      lastItem,
    });
  };

  if (!signal?.aborted) {
    onProgress?.({
      phase: 'processing',
      completed: 0,
      total,
      percent: 0,
      processedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      message: `Bắt đầu xóa logo (${total} ảnh)...`,
    });
  }

  const processOne = async (idx: number): Promise<void> => {
    const inputPath = filePaths[idx];
    const fileName = path.basename(inputPath);
    if (!fs.existsSync(inputPath)) {
      failedCount++;
      const item: IBatchWatermarkItemResult = {
        inputPath,
        fileName,
        success: false,
        processingMs: 0,
        error: 'File không tồn tại',
      };
      orderedResults[idx] = item;
      emitItemProgress(fileName, item);
      return;
    }

    if (outputMode === 'overwrite-project' && projectFolderPath) {
      const scenesDir = path.join(projectFolderPath, 'scenes');
      if (!isPathInsideDir(inputPath, scenesDir)) {
        failedCount++;
        const item: IBatchWatermarkItemResult = {
          inputPath,
          fileName,
          success: false,
          processingMs: 0,
          error: 'Đường dẫn ảnh nằm ngoài thư mục scenes/ của dự án.',
        };
        orderedResults[idx] = item;
        emitItemProgress(fileName, item);
        return;
      }

      if (createBackup && backupFolder) {
        const backupPath = path.join(backupFolder, fileName);
        if (!fs.existsSync(backupPath)) {
          await fs.promises.copyFile(inputPath, backupPath);
        }
      }
    }

    const targetOutputPath =
      outputMode === 'overwrite-project' ? inputPath : path.join(resolvedOutputFolder, fileName);

    const dimKey = fileDimKeys.get(inputPath);
    const groupConsensus = dimKey ? consensusByDimKey.get(dimKey) : undefined;
    const lockedRegion = options.lockedRegion || groupConsensus?.region;
    const exactAlphaMap = options.exactAlphaMap || groupConsensus?.exactAlphaMap || undefined;

    const itemRes = await removeWatermarkFromImage(inputPath, targetOutputPath, {
      ...options,
      lockedRegion,
      exactAlphaMap,
    });

    let item: IBatchWatermarkItemResult;
    if (itemRes.success) {
      if (itemRes.skipped) {
        skippedCount++;
      } else {
        processedCount++;
      }
      item = {
        inputPath,
        outputPath: itemRes.outputPath,
        fileName,
        success: true,
        skipped: itemRes.skipped,
        skipReason: itemRes.skipReason,
        confidence: itemRes.confidence,
        region: itemRes.region,
        processingMs: itemRes.processingMs,
      };
    } else {
      failedCount++;
      item = {
        inputPath,
        fileName,
        success: false,
        region: itemRes.region,
        processingMs: itemRes.processingMs,
        error: itemRes.error,
      };
    }
    orderedResults[idx] = item;
    emitItemProgress(fileName, item);
  };

  if (!signal?.aborted) {
    const workerCount = Math.max(1, Math.min(BATCH_CONCURRENCY, total));
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (true) {
          if (signal?.aborted) break;
          const idx = nextIdx++;
          if (idx >= total) break;
          await processOne(idx);
        }
      })
    );
  }

  for (const item of orderedResults) {
    if (item) {
      results.push(item);
    }
  }

  return {
    success: failedCount === 0 && (processedCount > 0 || skippedCount > 0),
    processedCount,
    skippedCount,
    failedCount,
    cancelled: Boolean(signal?.aborted),
    outputFolder: resolvedOutputFolder,
    backupFolder,
    consensusRegions: consensusRegions.length > 0 ? consensusRegions : undefined,
    results,
  };
}
