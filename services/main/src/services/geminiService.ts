import { GoogleGenAI } from '@google/genai';
import { AppSettings } from '../models/AppSettings.js';
import { CONFIG } from '../config.js';

// Fallback models in priority order: prioritizing ultra-fast, highly-available models
const FALLBACK_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
];

const DEFAULT_SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
];

const API_CALL_TIMEOUT_MS = 90000; // 90 seconds timeout protection

// Helper to enforce request timeout and prevent hung connections
function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = API_CALL_TIMEOUT_MS,
  errorMsg = 'Gemini API call timed out'
): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(errorMsg);
      (err as any).name = 'TimeoutError';
      (err as any).status = 408;
      reject(err);
    }, timeoutMs);
  });

  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    timeoutPromise,
  ]);
}

// Retrieve active Gemini API Key
export async function getActiveGeminiApiKey(): Promise<string> {
  try {
    const settings = await AppSettings.findOne();
    if (settings && settings.geminiApiKey && settings.geminiApiKey.trim()) {
      return settings.geminiApiKey.trim();
    }
  } catch (err) {
    console.warn('Error reading API key from settings:', err);
  }
  return CONFIG.GEMINI_API_KEY || '';
}

// Retrieve active Gemini Model
export async function getActiveGeminiModel(): Promise<string> {
  try {
    const settings = await AppSettings.findOne();
    if (settings && settings.geminiModel && settings.geminiModel.trim()) {
      return settings.geminiModel.trim();
    }
  } catch (err) {
    console.warn('Error reading model from settings:', err);
  }
  return CONFIG.DEFAULT_GEMINI_MODEL || 'gemini-3.5-flash';
}

// Helper to create client
export async function getGenAIClient(customApiKey?: string): Promise<{ client: GoogleGenAI; model: string }> {
  const apiKey = customApiKey || (await getActiveGeminiApiKey());
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error(
      'Gemini API Key chưa được thiết lập! Vui lòng mở bảng Cài đặt (nút bánh răng) hoặc cập nhật file .env với API key hợp lệ từ Google AI Studio.'
    );
  }

  const model = await getActiveGeminiModel();
  const client = new GoogleGenAI({ apiKey });
  return { client, model };
}

// Helper to check if error indicates model deprecation, high demand, or timeout
function isModelUnavailableError(err: any): boolean {
  const msg = err?.message || '';
  const status = err?.status || err?.code;
  return (
    status === 503 ||
    status === 500 ||
    status === 404 ||
    status === 429 ||
    status === 408 ||
    err?.name === 'TimeoutError' ||
    msg.includes('is no longer available') ||
    msg.includes('not found') ||
    msg.includes('404') ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('timed out') ||
    msg.includes('Timeout') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE')
  );
}

// Single turn content generation with smart fallback & timeout protection
export async function generateContentWithGemini(
  prompt: string,
  modelName?: string,
  systemInstruction?: string
): Promise<string> {
  const { client, model: defaultModel } = await getGenAIClient();
  const primaryModel = modelName || defaultModel;

  const config: any = {
    safetySettings: DEFAULT_SAFETY_SETTINGS,
  };
  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }

  const modelsToTry = [primaryModel, ...FALLBACK_MODELS.filter((m) => m !== primaryModel)];

  let lastError: any = null;
  for (const targetModel of modelsToTry) {
    try {
      const response = await withTimeout(
        client.models.generateContent({
          model: targetModel,
          contents: prompt,
          config,
        }),
        API_CALL_TIMEOUT_MS,
        `Yêu cầu tạo nội dung với model '${targetModel}' quá 45 giây (Timeout)`
      );

      if (targetModel !== primaryModel) {
        console.warn(`[Gemini Fallback] Model '${primaryModel}' unavailable, successfully used '${targetModel}'.`);
      }

      if (response.promptFeedback?.blockReason) {
        throw new Error(
          `Gemini từ chối yêu cầu do bộ lọc an toàn (blockReason: ${response.promptFeedback.blockReason}). Vui lòng điều chỉnh tiêu đề tránh từ khóa nhạy cảm.`
        );
      }

      const text = response.text || '';
      if (!text.trim()) {
        const finishReason = response.candidates?.[0]?.finishReason;
        throw new Error(
          `Gemini không trả về nội dung (Lý do: ${finishReason || response.promptFeedback?.blockReason || 'Phản hồi rỗng'}). Vui lòng thử lại.`
        );
      }
      return text;
    } catch (err: any) {
      lastError = err;
      if (!isModelUnavailableError(err)) {
        throw err;
      }
      console.warn(`[Gemini Warning] Model '${targetModel}' error: ${err.message}. Trying next fallback...`);
    }
  }

  throw lastError;
}

/**
 * Single turn structured JSON generation with smart fallback, timeout protection, and JSON parsing.
 */
export async function generateStructuredJsonWithGemini<T = unknown>(
  prompt: string,
  responseSchema: any,
  modelName?: string,
  systemInstruction?: string
): Promise<T> {
  const { client, model: defaultModel } = await getGenAIClient();
  const primaryModel = modelName || defaultModel;

  const config: any = {
    safetySettings: DEFAULT_SAFETY_SETTINGS,
    responseMimeType: 'application/json',
    responseSchema,
  };
  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }

  const modelsToTry = [primaryModel, ...FALLBACK_MODELS.filter((m) => m !== primaryModel)];

  let lastError: any = null;
  for (const targetModel of modelsToTry) {
    try {
      const response = await withTimeout(
        client.models.generateContent({
          model: targetModel,
          contents: prompt,
          config,
        }),
        API_CALL_TIMEOUT_MS,
        `Yêu cầu tạo JSON với model '${targetModel}' quá 90 giây (Timeout)`
      );

      if (targetModel !== primaryModel) {
        console.warn(`[Gemini Fallback] Structured model '${primaryModel}' unavailable, successfully used '${targetModel}'.`);
      }

      if (response.promptFeedback?.blockReason) {
        throw new Error(
          `Gemini từ chối yêu cầu do bộ lọc an toàn (blockReason: ${response.promptFeedback.blockReason}).`
        );
      }

      const text = (response.text || '').trim();
      if (!text) {
        const finishReason = response.candidates?.[0]?.finishReason;
        throw new Error(
          `Gemini không trả về dữ liệu JSON (Lý do: ${finishReason || 'Phản hồi rỗng'}).`
        );
      }

      return JSON.parse(text) as T;
    } catch (err: any) {
      lastError = err;
      if (!isModelUnavailableError(err)) {
        throw err;
      }
      console.warn(`[Gemini Warning] Structured model '${targetModel}' error: ${err.message}. Trying next fallback...`);
    }
  }

  throw lastError;
}

// Multi-turn chat session with history, smart fallback & timeout protection
export async function sendChatMessage(
  history: { role: 'user' | 'model'; content: string }[],
  newMessage: string,
  modelName?: string,
  systemInstruction?: string
): Promise<string> {
  const { client, model: defaultModel } = await getGenAIClient();
  const primaryModel = modelName || defaultModel;

  const formattedHistory = history.map((msg) => ({
    role: msg.role === 'model' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  const chatConfig: any = {
    safetySettings: DEFAULT_SAFETY_SETTINGS,
  };
  if (systemInstruction) {
    chatConfig.systemInstruction = systemInstruction;
  }

  const modelsToTry = [primaryModel, ...FALLBACK_MODELS.filter((m) => m !== primaryModel)];

  let lastError: any = null;
  for (const targetModel of modelsToTry) {
    try {
      const chat = client.chats.create({
        model: targetModel,
        history: formattedHistory,
        config: chatConfig,
      });

      const response = await withTimeout(
        chat.sendMessage({
          message: newMessage,
        }),
        API_CALL_TIMEOUT_MS,
        `Yêu cầu trò chuyện với model '${targetModel}' quá 45 giây (Timeout)`
      );

      if (targetModel !== primaryModel) {
        console.warn(`[Gemini Fallback] Chat model '${primaryModel}' unavailable, successfully used '${targetModel}'.`);
      }

      if (response.promptFeedback?.blockReason) {
        throw new Error(
          `Gemini từ chối yêu cầu do bộ lọc an toàn (blockReason: ${response.promptFeedback.blockReason}). Vui lòng điều chỉnh tiêu đề tránh từ khóa nhạy cảm.`
        );
      }

      const text = response.text || '';
      if (!text.trim()) {
        const finishReason = response.candidates?.[0]?.finishReason;
        throw new Error(
          `Gemini không trả về nội dung (Lý do: ${finishReason || response.promptFeedback?.blockReason || 'Phản hồi rỗng'}). Vui lòng thử lại.`
        );
      }
      return text;
    } catch (err: any) {
      lastError = err;
      if (!isModelUnavailableError(err)) {
        throw err;
      }
      console.warn(`[Gemini Warning] Chat model '${targetModel}' error: ${err.message}. Trying next fallback...`);
    }
  }

  throw lastError;
}
