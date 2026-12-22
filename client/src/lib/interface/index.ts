export type PromptCategory = 'SCRIPT' | 'IMAGE_PROMPT' | 'GENERAL';

export interface IPromptTemplate {
  _id: string;
  title: string;
  category: PromptCategory;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface IChatMessage {
  role: 'user' | 'model';
  content: string;
  timestamp: string;
}

export interface IChatSession {
  _id: string;
  projectId?: string;
  topicTitle: string;
  promptTemplateId?: string;
  modelUsed: string;
  messages: IChatMessage[];
  status: 'DRAFTING' | 'APPROVED';
  createdAt: string;
  updatedAt: string;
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

export interface IProjectStepConfig {
  key: string;
  name: string;
  order: number;
  description?: string;
  fileName?: string;
  isRequired?: boolean;
}

export interface IProjectLabel {
  _id: string;
  name: string;
  color: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface IProjectType {
  _id: string;
  name: string;
  code: string;
  description?: string;
  isDefault?: boolean;
  steps: IProjectStepConfig[];
  createdAt?: string;
  updatedAt?: string;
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

export interface IVideoProject {
  _id: string;
  title: string;
  slug: string;
  folderPath: string;
  projectTypeId?: IProjectType | string;
  labelIds?: (IProjectLabel | string)[];
  scriptPromptTemplateId?: IPromptTemplate | string | null;
  flowProjectId?: string;
  flowProjectUrl?: string;
  steps: IProjectSteps;
  createdAt: string;
  updatedAt: string;
}

export interface ISceneItem {
  index: string;
  timestampCode: string;
  startSeconds: number;
  duration?: number;
  expectedFilename: string;
  prompt: string;
  isPresent: boolean;
  actualFilename?: string;
  filePath?: string;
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

export interface IAppSettings {
  _id?: string;
  projectsRootDir: string;
  geminiModel: string;
  geminiApiKey?: string;
  imageProvider?: 'mock' | 'google_flow';
  flowUrl?: string;
  flowModelName?: string;
}

export type FlowProfileId = 'profile1' | 'profile2';

export interface IFlowImageStatus {
  profileId?: FlowProfileId;
  label?: string;
  online: boolean;
  status: 'offline' | 'starting' | 'online' | 'stopping';
  port: number;
  profile_name?: string;
  profile_dir?: string;
  busy?: boolean;
  browser_open?: boolean;
  current_flow_project_id?: string | null;
  auth_window_open?: boolean;
  profile_exists?: boolean;
  default_flow_url?: string;
  pid?: number | null;
}

export interface ISrtCue {
  id: number;
  startSeconds: number;
  endSeconds: number;
  startTimeStr: string;
  endTimeStr: string;
  text: string;
}

export interface ISrtParseResult {
  cues: ISrtCue[];
  cueCount: number;
  totalDurationSeconds: number;
  rawText: string;
}

export interface IToolImageItem {
  id?: string;
  originalName: string;
  fileName: string;
  filePath: string;
  size: number;
  duration?: number;
  previewUrl: string;
  startSeconds?: number;
  startTimeStr?: string;
  endTimeStr?: string;
}

export interface IToolAudioInfo {
  originalName: string;
  fileName: string;
  filePath: string;
  size: number;
  durationSeconds: number;
  streamUrl: string;
}

export interface IToolBrandImage {
  originalName: string;
  fileName: string;
  filePath: string;
  size: number;
  previewUrl: string;
}

export interface IToolWatermarkConfig {
  enabled: boolean;
  image: IToolBrandImage | null;
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  scalePercent: number; // e.g. 15 (15% of video height)
  margin?: number; // e.g. 24
  offsetX?: number; // e.g. 24 (px from horizontal edge)
  offsetY?: number; // e.g. 30 (px from vertical edge / elevated from foot)
  opacity: number; // 0.1 to 1.0, e.g. 1.0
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
  activeUrl?: string;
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

export interface ITTSModelItem {
  name: string;
  description: string;
  is_multi_speaker: boolean;
  is_multi_lingual: boolean;
}

export interface ITTSSpeakersResponse {
  model: string;
  total: number;
  speakers: string[];
}

export interface ITTSChunkInfo {
  chunk_index: number;
  sentences_count: number;
  duration_seconds?: number | null;
  status: string;
  mp3_url?: string | null;
}

export interface ITTSTaskStatus {
  task_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  current_sentence: number;
  total_sentences: number;
  current_chunk?: number;
  total_chunks?: number;
  duration_seconds?: number | null;
  mp3_url?: string | null;
  wav_url?: string | null;
  srt_url?: string | null;
  chunks_info?: ITTSChunkInfo[];
  error?: string | null;
}

export interface IActiveTtsTask {
  projectId: string;
  taskId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  currentSentence: number;
  totalSentences: number;
  currentChunk?: number;
  totalChunks?: number;
  durationSeconds?: number;
  mp3Url?: string | null;
  chunksInfo?: ITTSChunkInfo[];
  error?: string;
  modelUsed?: string;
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

export type WatermarkRemovalMode = 'auto' | 'gemini-sparkle' | 'flow-ai' | 'custom';
export type WatermarkRemovalAlgorithm =
  | 'auto'
  | 'lama-inpaint'
  | 'reverse-alpha'
  | 'smart-inpaint'
  | 'ffmpeg-delogo';

export interface ILamaModelStatus {
  available: boolean;
  modelPath: string;
  fileSizeMB?: number;
  loaded: boolean;
  provider: 'cuda' | 'dml' | 'cpu' | null;
  deviceName?: string;
  fallbackReason?: string;
  imageServiceOnline?: boolean;
  imageServiceUrl?: string;
  error?: string;
}

export interface IWatermarkCustomBox {
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
  width: number; // 0..100 (%)
  height: number; // 0..100 (%)
}

export interface IWatermarkDetectedRegion {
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

export interface IWatermarkPreviewRequest {
  filePath: string;
  mode: WatermarkRemovalMode;
  algorithm: WatermarkRemovalAlgorithm;
  customBox?: IWatermarkCustomBox;
  paddingPx?: number;
  grainStrength?: number;
  contextFilePaths?: string[];
}

export interface IWatermarkPreviewResponse {
  success: boolean;
  previewUrl: string;
  outputPath: string;
  region?: IWatermarkDetectedRegion;
  skipped?: boolean;
  skipReason?: string;
  confidence?: number;
  processingMs: number;
}

export interface IWatermarkDetectBatchRequest {
  filePaths: string[];
  mode?: WatermarkRemovalMode;
  algorithm?: WatermarkRemovalAlgorithm;
  paddingPx?: number;
}

export interface IWatermarkDetectBatchResponse {
  success: boolean;
  detected: boolean;
  sampleCount: number;
  region?: IWatermarkDetectedRegion;
  boxPercent?: IWatermarkCustomBox;
  hasExactAlphaMap?: boolean;
  maxAlpha?: number;
  message: string;
}

export interface IWatermarkBatchRequest {
  filePaths: string[];
  projectId?: string;
  outputMode: 'output-folder' | 'overwrite-project';
  createBackup?: boolean;
  mode: WatermarkRemovalMode;
  algorithm: WatermarkRemovalAlgorithm;
  customBox?: IWatermarkCustomBox;
  paddingPx?: number;
  grainStrength?: number;
}

export interface IWatermarkBatchItemResult {
  inputPath: string;
  outputPath?: string;
  fileName: string;
  success: boolean;
  skipped?: boolean;
  skipReason?: string;
  confidence?: number;
  region?: IWatermarkDetectedRegion;
  processingMs: number;
  error?: string;
}

export interface IWatermarkBatchProgress {
  phase: 'analyzing' | 'processing';
  completed: number;
  total: number;
  percent: number;
  processedCount: number;
  skippedCount: number;
  failedCount: number;
  currentFileName?: string;
  message?: string;
  startedAt: number;
}

export interface IWatermarkBatchResponse {
  success: boolean;
  processedCount: number;
  skippedCount: number;
  failedCount: number;
  cancelled?: boolean;
  outputFolder: string;
  backupFolder?: string;
  consensusRegions?: IWatermarkDetectedRegion[];
  results: IWatermarkBatchItemResult[];
}

export interface IStoryChapterItem {
  index: number;
  title: string;
  url: string;
}

export interface IStoryInspectResult {
  sourceName: string;
  url: string;
  title: string;
  author?: string;
  totalChapters: number;
  chapters: IStoryChapterItem[];
}

export interface IFetchedChapterResult {
  index: number;
  title: string;
  url: string;
  content: string;
  wordCount: number;
  error?: string;
}

export interface IStoryFetchResult {
  chapters: IFetchedChapterResult[];
  combinedText: string;
  totalWords: number;
  failedCount: number;
}




// PDF Chapter TTS Exporter
export interface IPdfTextCleanOptions {
  removeStandalonePageNumbers?: boolean;
  removeCustomPatterns?: string[];
  mergeBrokenLines?: boolean;
  collapseBlankLines?: boolean;
  removeDecorativeLines?: boolean;
  removeCommas?: boolean;
  fixSplitConsonants?: boolean;
}

export interface IPdfChapterItem {
  index: number;
  title: string;
  startPage: number;
  endPage: number;
  startLineIndex?: number;
  endLineIndex?: number;
  level: number;
}

export interface IPdfAnalyzeResult {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  numPages: number;
  metadata: {
    title?: string;
    author?: string;
    subject?: string;
  };
  detectionMethod: 'outline' | 'regex';
  hasOutline: boolean;
  chapters: IPdfChapterItem[];
  suggestedHeaderFooters: string[];
  cached: boolean;
}

export interface IPdfChapterTextResult {
  rawText: string;
  cleanedText: string;
  charCount: number;
  wordCount: number;
  pageCount: number;
}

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

export interface IPdfChapterExportStatus {
  chapterIndex: number;
  title: string;
  status: 'pending' | 'processing' | 'completed' | 'skipped' | 'failed' | 'cancelled';
  outputFile?: string;
  error?: string;
  ttsProgress?: number;
  currentSentence?: number;
  totalSentences?: number;
}

export interface IPdfBatchExportJob {
  jobId: string;
  filePath: string;
  outputDir: string;
  status: 'pending' | 'processing' | 'paused' | 'completed' | 'failed' | 'cancelled';
  totalChapters: number;
  completedChapters: number;
  currentChapterIndex: number | null;
  currentChapterTitle: string | null;
  mergedOutputFile?: string;
  error?: string;
  pauseReason?: string;
  chapters: IPdfChapterExportStatus[];
  createdAt: string;
  updatedAt: string;
}

export interface IPdfMergedAudioItem {
  id: string;
  name: string;
  filePath: string;
  chapterIndices: number[];
  outputFormat: 'mp3' | 'wav';
  createdAt: string;
  exists?: boolean;
}

export interface IPdfProjectTtsConfig {
  model: string;
  speaker: string;
  pauseDuration: number;
  enableLoudness: boolean;
  targetLufs: number;
  outputFormat: 'mp3' | 'wav';
  exportSrt: boolean;
}

export interface IPdfProject {
  _id: string;
  title: string;
  slug: string;
  pdfPath: string;
  folderPath: string;
  detectionMode: 'auto' | 'outline' | 'regex';
  customRegex: string;
  cleanOptions: IPdfTextCleanOptions;
  ttsConfig: IPdfProjectTtsConfig;
  editedTexts: Record<string, string>;
  mergedAudios: IPdfMergedAudioItem[];
  exportedCount?: number;
  createdAt: string;
  updatedAt: string;
}
