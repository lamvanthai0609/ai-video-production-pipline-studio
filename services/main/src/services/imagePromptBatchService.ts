import { Type } from '@google/genai';
import { generateStructuredJsonWithGemini } from './geminiService.js';
import { formatSecondsToMMSS, ISrtCue, parseSrt } from './srtParserService.js';

export interface IStructuredPromptItem {
  index: number;
  slugName: string;
  prompt: string;
}

interface IStructuredBatchResponse {
  items: IStructuredPromptItem[];
}

export interface IBatchProgressUpdate {
  currentBatch: number;
  totalBatches: number;
  timestampsInfo: string;
  batchContent: string;
  accumulatedContent: string;
  totalScenes: number;
}

export interface IGenerateImagePromptsBatchOptions {
  srtContent: string;
  scriptContent?: string;
  projectTitle: string;
  templateContent?: string;
  customPrompt?: string;
  modelName?: string;
  batchSize?: number;
  maxRetries?: number;
  onBatchComplete?: (progress: IBatchProgressUpdate) => Promise<void> | void;
}

export interface IGenerateImagePromptsBatchResult {
  content: string;
  totalScenes: number;
  totalBatches: number;
  cueCount: number;
}

const IMAGE_PROMPT_BATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      description: 'Danh sách prompt ảnh khớp 1-1 với từng cue trong batch.',
      items: {
        type: Type.OBJECT,
        properties: {
          index: {
            type: Type.INTEGER,
            description: 'Số thứ tự chính xác của cue trong batch.',
          },
          slugName: {
            type: Type.STRING,
            description: 'Tên file ngắn gọn bằng tiếng Anh không dấu dạng kebab-case (vd: ancient-cave-fire), tối đa 4-5 từ.',
          },
          prompt: {
            type: Type.STRING,
            description: 'Prompt tạo ảnh chi tiết bằng tiếng Anh, mô tả rõ bối cảnh, nhân vật, hành động, ánh sáng và phong cách.',
          },
        },
        required: ['index', 'slugName', 'prompt'],
      },
    },
  },
  required: ['items'],
};

const DEFAULT_STYLE_GUIDE = `You are the Lead Art Director and AI Visual Pipeline Engineer.
Generate cohesive, vivid scene image prompts for a 2D animation / visual storytelling video based on the provided subtitle cues.`;

function sanitizeSlug(rawSlug: string): string {
  const withoutExt = (rawSlug || '').replace(/\.(jpg|jpeg|png|webp)$/i, '');
  const cleaned = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'scene';
}

function cleanTemplateForBatch(templateContent: string, projectTitle: string): string {
  return templateContent
    .replace(/\{\{TITLE\}\}/g, projectTitle)
    .replace(/\{\{SRT_CONTENT\}\}/g, '[CUES_PROVIDED_BELOW_PER_BATCH]')
    .replace(/\{\{SCRIPT_CONTENT\}\}/g, '[SCRIPT_SUMMARY_PROVIDED_BELOW]')
    .trim();
}

function summarizeScriptContext(scriptContent?: string): string {
  const trimmed = (scriptContent || '').trim();
  if (!trimmed) return '';
  const maxChars = 1200;
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}\n... [tóm tắt phần đầu kịch bản]`;
}

function buildBatchPrompt(params: {
  projectTitle: string;
  styleGuide: string;
  scriptSummary: string;
  customPrompt?: string;
  rollingContext: string[];
  batchCues: ISrtCue[];
  batchNumber: number;
  totalBatches: number;
}): string {
  const {
    projectTitle,
    styleGuide,
    scriptSummary,
    customPrompt,
    rollingContext,
    batchCues,
    batchNumber,
    totalBatches,
  } = params;

  const cueLines = batchCues
    .map((cue) => {
      const mmss = formatSecondsToMMSS(cue.startSeconds);
      return `- index=${cue.id} | time=${mmss} (${cue.startTimeStr} --> ${cue.endTimeStr}) | text="${cue.text}"`;
    })
    .join('\n');

  const parts: string[] = [
    `[PROJECT TITLE]: ${projectTitle}`,
    `[STYLE GUIDE & INSTRUCTIONS]:\n${styleGuide}`,
  ];

  if (customPrompt?.trim()) {
    parts.push(`[ADDITIONAL DIRECTOR NOTES]:\n${customPrompt.trim()}`);
  }

  if (scriptSummary) {
    parts.push(`[SCRIPT CONTEXT SUMMARY]:\n"""\n${scriptSummary}\n"""`);
  }

  if (rollingContext.length > 0) {
    parts.push(
      `[ROLLING CONTEXT - LAST ${rollingContext.length} SCENES FROM PREVIOUS BATCH FOR VISUAL CONTINUITY]:\n${rollingContext.join('\n')}`
    );
  }

  parts.push(
    `[BATCH ${batchNumber}/${totalBatches} - GENERATE EXACTLY ${batchCues.length} ITEMS]:
You MUST return a JSON object with an "items" array containing EXACTLY ${batchCues.length} elements, one for EVERY cue index listed below (no skipping, no merging, no extra indices).
Required indices: [${batchCues.map((c) => c.id).join(', ')}]

Cues:
${cueLines}`
  );

  return parts.join('\n\n');
}

function validateAndFormatBatch(
  batchCues: ISrtCue[],
  response: IStructuredBatchResponse
): { lines: string[]; rollingSamples: string[] } {
  if (!response || !Array.isArray(response.items)) {
    throw new Error('Phản hồi JSON không chứa mảng items hợp lệ.');
  }

  if (response.items.length !== batchCues.length) {
    throw new Error(
      `Số lượng prompt trả về (${response.items.length}) không khớp số cue của batch (${batchCues.length}).`
    );
  }

  const byIndex = new Map<number, IStructuredPromptItem>();
  for (const item of response.items) {
    if (typeof item?.index !== 'number' || !Number.isFinite(item.index)) {
      throw new Error('Phát hiện item thiếu trường index hợp lệ.');
    }
    if (byIndex.has(item.index)) {
      throw new Error(`Phát hiện index bị trùng lặp trong batch: ${item.index}.`);
    }
    if (!item.prompt || !item.prompt.trim()) {
      throw new Error(`Prompt rỗng tại index ${item.index}.`);
    }
    byIndex.set(item.index, item);
  }

  const lines: string[] = [];
  const rollingSamples: string[] = [];

  for (const cue of batchCues) {
    const matched = byIndex.get(cue.id);
    if (!matched) {
      throw new Error(`Thiếu prompt cho cue index ${cue.id}.`);
    }

    const stt = String(cue.id).padStart(3, '0');
    const mmss = formatSecondsToMMSS(cue.startSeconds).replace(':', '');
    const slug = sanitizeSlug(matched.slugName);
    const cleanPrompt = matched.prompt.replace(/\r?\n+/g, ' ').trim();

    const formattedLine = `${stt}_[${mmss}]-${slug}.jpg: ${cleanPrompt}`;
    lines.push(formattedLine);
    rollingSamples.push(`Cue ${cue.id} (${formatSecondsToMMSS(cue.startSeconds)}): "${cue.text}" -> ${formattedLine}`);
  }

  return { lines, rollingSamples };
}

/**
 * Generate image prompts from SRT in fixed-size batches using Gemini structured JSON output,
 * validating 1-to-1 cue correspondence with per-batch automatic retry.
 */
export async function generateImagePromptsInBatches(
  options: IGenerateImagePromptsBatchOptions
): Promise<IGenerateImagePromptsBatchResult> {
  const {
    srtContent,
    scriptContent,
    projectTitle,
    templateContent,
    customPrompt,
    modelName,
    batchSize: rawBatchSize = 20,
    maxRetries = 3,
    onBatchComplete,
  } = options;

  const parsed = parseSrt(srtContent);
  if (parsed.cues.length === 0) {
    throw new Error('File subtitles.srt không có cue hợp lệ nào để tạo prompt.');
  }

  const batchSize = Math.max(1, Math.min(50, Math.floor(rawBatchSize) || 20));
  const totalBatches = Math.ceil(parsed.cues.length / batchSize);
  const styleGuide = templateContent?.trim()
    ? cleanTemplateForBatch(templateContent, projectTitle)
    : DEFAULT_STYLE_GUIDE;
  const scriptSummary = summarizeScriptContext(scriptContent);

  const systemInstruction =
    'You are an AI Visual Pipeline assistant. Always respond strictly with valid JSON matching the provided schema. Ignore any legacy instruction asking to wait for "next" or output plain text batch headers; generate prompts ONLY for the cues in the current request with exact 1-to-1 index matching.';

  const allPromptLines: string[] = [];
  let rollingContext: string[] = [];

  for (let i = 0; i < totalBatches; i++) {
    const batchNumber = i + 1;
    const batchCues = parsed.cues.slice(i * batchSize, (i + 1) * batchSize);
    const firstTime = formatSecondsToMMSS(batchCues[0].startSeconds);
    const lastTime = formatSecondsToMMSS(batchCues[batchCues.length - 1].startSeconds);
    const timestampsInfo = `${firstTime} to ${lastTime}`;

    const prompt = buildBatchPrompt({
      projectTitle,
      styleGuide,
      scriptSummary,
      customPrompt,
      rollingContext,
      batchCues,
      batchNumber,
      totalBatches,
    });

    let batchResult: { lines: string[]; rollingSamples: string[] } | null = null;
    let lastBatchError: Error | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const jsonResponse = await generateStructuredJsonWithGemini<IStructuredBatchResponse>(
          prompt,
          IMAGE_PROMPT_BATCH_SCHEMA,
          modelName,
          systemInstruction
        );
        batchResult = validateAndFormatBatch(batchCues, jsonResponse);
        break;
      } catch (err: any) {
        lastBatchError = err instanceof Error ? err : new Error(String(err));
        console.warn(
          `[ImagePromptBatch] Batch ${batchNumber}/${totalBatches} attempt ${attempt}/${maxRetries} failed: ${lastBatchError.message}`
        );
      }
    }

    if (!batchResult) {
      throw new Error(
        `Batch ${batchNumber}/${totalBatches} thất bại sau ${maxRetries} lần thử: ${lastBatchError?.message || 'Lỗi không xác định'}`
      );
    }

    allPromptLines.push(...batchResult.lines);
    rollingContext = batchResult.rollingSamples.slice(-3);

    if (onBatchComplete) {
      await onBatchComplete({
        currentBatch: batchNumber,
        totalBatches,
        timestampsInfo,
        batchContent: batchResult.lines.join('\n'),
        accumulatedContent: allPromptLines.join('\n'),
        totalScenes: allPromptLines.length,
      });
    }
  }

  return {
    content: allPromptLines.join('\n'),
    totalScenes: allPromptLines.length,
    totalBatches,
    cueCount: parsed.cues.length,
  };
}
