import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

// Load .env from root first, fallback to current dir
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface IAppPortsConfig {
  client: number;
  main: number;
  tts: number;
  flowImage: {
    base: number;
    profile1: number;
    profile2: number;
  };
  image: number;
}

const DEFAULT_PORTS: IAppPortsConfig = {
  client: 5173,
  main: 8000,
  tts: 8100,
  flowImage: {
    base: 8200,
    profile1: 8201,
    profile2: 8202,
  },
  image: 8300,
};

function loadPortsConfig(): IAppPortsConfig {
  const candidates = [
    path.resolve(process.cwd(), '../../ports.json'),
    path.resolve(process.cwd(), '../ports.json'),
    path.resolve(process.cwd(), 'ports.json'),
    path.resolve(__dirname, '../../../ports.json'),
    path.resolve(__dirname, '../../ports.json'),
  ];

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        return {
          client: Number(raw?.client) || DEFAULT_PORTS.client,
          main: Number(raw?.main) || DEFAULT_PORTS.main,
          tts: Number(raw?.tts) || DEFAULT_PORTS.tts,
          flowImage: {
            base: Number(raw?.flowImage?.base) || DEFAULT_PORTS.flowImage.base,
            profile1: Number(raw?.flowImage?.profile1) || DEFAULT_PORTS.flowImage.profile1,
            profile2: Number(raw?.flowImage?.profile2) || DEFAULT_PORTS.flowImage.profile2,
          },
          image: Number(raw?.image) || DEFAULT_PORTS.image,
        };
      }
    } catch (err) {
      console.warn(`[Config] Failed to parse ${filePath}, using defaults:`, err);
    }
  }
  return DEFAULT_PORTS;
}

export const PORTS = loadPortsConfig();

const ttsPort = process.env.TTS_PORT ? parseInt(process.env.TTS_PORT, 10) : PORTS.tts;
const profile1Port = process.env.FLOW_PROFILE1_PORT
  ? parseInt(process.env.FLOW_PROFILE1_PORT, 10)
  : PORTS.flowImage.profile1;
const profile2Port = process.env.FLOW_PROFILE2_PORT
  ? parseInt(process.env.FLOW_PROFILE2_PORT, 10)
  : PORTS.flowImage.profile2;
const imagePort = process.env.IMAGE_SERVICE_PORT
  ? parseInt(process.env.IMAGE_SERVICE_PORT, 10)
  : PORTS.image;

const rawLamaProvider = (process.env.LAMA_PROVIDER || 'auto').toLowerCase();
const resolvedLamaProvider: 'auto' | 'cuda' | 'cpu' =
  rawLamaProvider === 'cuda' || rawLamaProvider === 'cpu' ? rawLamaProvider : 'auto';

export const CONFIG = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : PORTS.main,
  CLIENT_PORT: PORTS.client,
  CLIENT_URL: process.env.CLIENT_URL || `http://localhost:${PORTS.client}`,
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/ai_video_studio',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  DEFAULT_GEMINI_MODEL: process.env.DEFAULT_GEMINI_MODEL || 'gemini-3.5-flash',
  DEFAULT_PROJECTS_ROOT_DIR: process.env.DEFAULT_PROJECTS_ROOT_DIR || 'D:/YouTube_Projects',
  TTS_PORT: ttsPort,
  TTS_SERVICE_URL: process.env.TTS_SERVICE_URL || `http://127.0.0.1:${ttsPort}`,
  IMAGE_SERVICE_PORT: imagePort,
  IMAGE_SERVICE_URL: process.env.IMAGE_SERVICE_URL || `http://127.0.0.1:${imagePort}`,
  IMAGE_SERVICE_AUTO_START:
    (process.env.IMAGE_SERVICE_AUTO_START ?? 'true').toLowerCase() !== 'false',
  LAMA_PROVIDER: resolvedLamaProvider,
  LAMA_IDLE_UNLOAD_SECONDS: process.env.LAMA_IDLE_UNLOAD_SECONDS
    ? parseInt(process.env.LAMA_IDLE_UNLOAD_SECONDS, 10)
    : 90,
  LAMA_MODEL_PATH: process.env.LAMA_MODEL_PATH || 'D:/model/image/lama_fp32.onnx',
  LAMA_MODEL_URL:
    process.env.LAMA_MODEL_URL ||
    'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx',
  FLOW_IMAGE_SERVICE_URL:
    process.env.FLOW_IMAGE_SERVICE_URL || `http://127.0.0.1:${profile1Port}`,
  FLOW_IMAGE_PROFILES: {
    profile1: {
      id: 'profile1' as const,
      label: 'Profile 1 (Mặc định)',
      port: profile1Port,
      url: process.env.FLOW_IMAGE_SERVICE_URL || `http://127.0.0.1:${profile1Port}`,
      profileDirName: 'chrome_profile',
    },
    profile2: {
      id: 'profile2' as const,
      label: 'Profile 2 (Tài khoản phụ)',
      port: profile2Port,
      url: process.env.FLOW_IMAGE_SERVICE_URL_2 || `http://127.0.0.1:${profile2Port}`,
      profileDirName: 'chrome_profile_2',
    },
  },
};

export type FlowProfileId = keyof typeof CONFIG.FLOW_IMAGE_PROFILES;

export function resolveFlowProfile(profileId?: string) {
  if (profileId === 'profile2') {
    return CONFIG.FLOW_IMAGE_PROFILES.profile2;
  }
  return CONFIG.FLOW_IMAGE_PROFILES.profile1;
}
