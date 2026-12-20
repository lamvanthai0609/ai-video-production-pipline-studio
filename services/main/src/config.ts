import dotenv from 'dotenv';
import path from 'path';

// Load .env from root first, fallback to current dir
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const CONFIG = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : 5000,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/ai_video_studio',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  DEFAULT_GEMINI_MODEL: process.env.DEFAULT_GEMINI_MODEL || 'gemini-3.5-flash',
  DEFAULT_PROJECTS_ROOT_DIR: process.env.DEFAULT_PROJECTS_ROOT_DIR || 'D:/YouTube_Projects',
  FLOW_IMAGE_SERVICE_URL: process.env.FLOW_IMAGE_SERVICE_URL || 'http://127.0.0.1:8001',
  FLOW_IMAGE_PROFILES: {
    profile1: {
      id: 'profile1' as const,
      label: 'Profile 1 (Mặc định)',
      port: process.env.FLOW_PROFILE1_PORT ? parseInt(process.env.FLOW_PROFILE1_PORT, 10) : 8001,
      url: process.env.FLOW_IMAGE_SERVICE_URL || 'http://127.0.0.1:8001',
      profileDirName: 'chrome_profile',
    },
    profile2: {
      id: 'profile2' as const,
      label: 'Profile 2 (Tài khoản phụ)',
      port: process.env.FLOW_PROFILE2_PORT ? parseInt(process.env.FLOW_PROFILE2_PORT, 10) : 8002,
      url: process.env.FLOW_IMAGE_SERVICE_URL_2 || 'http://127.0.0.1:8002',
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
