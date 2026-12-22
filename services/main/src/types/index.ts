export type PromptCategory = 'SCRIPT' | 'IMAGE_PROMPT' | 'GENERAL';

export type ChatSessionStatus = 'DRAFTING' | 'APPROVED';

export interface IChatMessage {
  role: 'user' | 'model';
  content: string;
  timestamp: Date;
}

export interface IProjectStepConfig {
  key: string;
  name: string;
  order: number;
  description?: string;
  fileName?: string;
  isRequired?: boolean;
}

export interface IProjectType {
  _id?: string;
  name: string;
  code: string;
  description?: string;
  isDefault?: boolean;
  steps: IProjectStepConfig[];
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IStepProgress {
  completed: boolean;
  verifiedByUser: boolean;
  fileName: string;
}

export interface IStep4ImagePrompts extends IStepProgress {
  totalExpectedScenes: number;
}

export interface IStep5ScenesFolder {
  completed: boolean;
  verifiedByUser: boolean;
  presentCount: number;
  missingIndices: string[];
}

export interface IStep6AssembledVideo extends IStepProgress {
  hasBlackPlaceholders: boolean;
}

export interface IStep8VideoInfo {
  completed: boolean;
  verifiedByUser: boolean;
  videoTitle: string;
  videoDescription: string;
  tags: string;
  thumbnailFileName: string;
}

export interface IProjectSteps {
  step1_script: IStepProgress;
  step2_audio: IStepProgress;
  step3_srt: IStepProgress;
  step4_imagePrompts: IStep4ImagePrompts;
  step5_scenesFolder: IStep5ScenesFolder;
  step6_assembledVideo: IStep6AssembledVideo;
  step7_finalVideo: IStepProgress;
  step8_videoInfo?: IStep8VideoInfo;
}

export interface ISceneItem {
  index: string;           // e.g. "001"
  timestampCode: string;   // e.g. "0013" (MMSS)
  startSeconds: number;    // e.g. 13
  duration?: number;       // e.g. 5
  expectedFilename: string;// e.g. "001_[0013]-description.jpg"
  prompt: string;          // prompt description
  isPresent: boolean;
  actualFilename?: string;
  filePath?: string;
}

export interface ITTSGpuInfo {
  available: boolean;
  device_name?: string;
  vram_allocated_mb?: number;
  vram_reserved_mb?: number;
  error?: string;
}

export type TTSProviderType = 'local' | 'colab';

export interface ITTSProviderConfig {
  provider: TTSProviderType;
  colabUrl: string;
}

export interface ITTSStatus {
  online: boolean;
  status: 'offline' | 'starting' | 'online' | 'stopping';
  service?: string;
  port: number;
  mode?: 'bat' | 'docker' | 'colab' | null;
  provider?: TTSProviderType;
  colabUrl?: string;
  gpu?: ITTSGpuInfo | null;
  pid?: number | null;
}


export interface ITTSOutputsInfo {
  sizeBytes: number;
  sizeFormatted: string;
  fileCount: number;
  folderPath: string;
}

export interface ITTSOutputsClearResult {
  success: boolean;
  freedBytes: number;
  freedFormatted: string;
  deletedCount: number;
}

export interface ISceneAuditResult {
  totalExpected: number;
  presentCount: number;
  missingCount: number;
  scenes: ISceneItem[];
  missingScenes: ISceneItem[];
}

export interface ISystemStatus {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegPath: string | null;
  ffprobePath: string | null;
  mongoConnected: boolean;
  projectsRootDir: string;
  rootDirExists: boolean;
  currentModel: string;
}
