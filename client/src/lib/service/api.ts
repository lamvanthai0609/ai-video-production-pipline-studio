import axios from 'axios';
import {
  IPromptTemplate,
  IChatSession,
  IVideoProject,
  IProjectType,
  IProjectLabel,
  IProjectStepConfig,
  ISystemStatus,
  IAppSettings,
  IFlowImageStatus,
  ISceneAuditResult,
  ISrtParseResult,
  IToolImageItem,
  IToolAudioInfo,
  IToolBrandImage,
  IToolWatermarkConfig,
  ITTSStatus,
  ITTSModelItem,
  ITTSSpeakersResponse,
  ITTSTaskStatus,
  IActiveTtsTask,
  ITTSOutputsInfo,
  ITTSOutputsClearResult,
  IWatermarkPreviewRequest,
  IWatermarkPreviewResponse,
  IWatermarkDetectBatchRequest,
  IWatermarkDetectBatchResponse,
  IWatermarkBatchRequest,
  IWatermarkBatchResponse,
} from '../interface/index.js';

export type {
  IToolImageItem,
  IToolAudioInfo,
  IToolBrandImage,
  IToolWatermarkConfig,
  ITTSStatus,
  ITTSModelItem,
  ITTSSpeakersResponse,
  ITTSTaskStatus,
  IActiveTtsTask,
  ITTSOutputsInfo,
  ITTSOutputsClearResult,
};

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// System
export const getSystemStatus = () => api.get<ISystemStatus>('/system/status');
export const getAppSettings = () => api.get<IAppSettings>('/system/settings');
export const updateAppSettings = (data: Partial<IAppSettings>) => api.put<IAppSettings>('/system/settings', data);
export const openFolderInExplorer = (folderPath: string) =>
  api.post<{ success: boolean }>('/system/open-folder', { folderPath });

// Prompts
export const getPrompts = (category?: string) =>
  api.get<IPromptTemplate[]>('/prompts', { params: { category } });
export const createPrompt = (data: { title: string; category: string; content: string }) =>
  api.post<IPromptTemplate>('/prompts', data);
export const updatePrompt = (id: string, data: Partial<IPromptTemplate>) =>
  api.put<IPromptTemplate>(`/prompts/${id}`, data);
export const deletePrompt = (id: string) => api.delete<{ success: boolean }>(`/prompts/${id}`);
export const duplicatePrompt = (id: string) =>
  api.post<IPromptTemplate>(`/prompts/${id}/duplicate`);

// Chat / Gemini Studio
export const getChatSessions = () => api.get<IChatSession[]>('/chat/sessions');
export const getChatSession = (id: string) => api.get<IChatSession>(`/chat/${id}`);
export const getProjectChatSession = (projectId: string) =>
  api.get<IChatSession | null>(`/chat/project/${projectId}`);
export const startChat = (data: {
  topicTitle: string;
  promptTemplateId?: string;
  modelUsed?: string;
  customPrompt?: string;
  projectId?: string;
}) => api.post<IChatSession>('/chat/start', data);
export const sendChatMessage = (sessionId: string, message: string) =>
  api.post<IChatSession>(`/chat/${sessionId}/message`, { message });
export const saveChatAsScript = (
  sessionId: string,
  data: { content?: string; projectTitle?: string }
) =>
  api.post<{ success: boolean; project: IVideoProject; message: string }>(
    `/chat/${sessionId}/save-as-script`,
    data
  );
export const deleteChatSession = (sessionId: string) =>
  api.delete<{ success: boolean; message: string }>(`/chat/${sessionId}`);
export const clearAllChatSessions = () =>
  api.delete<{ success: boolean; message: string }>('/chat/sessions/clear-all');

// Video Projects
export const getProjects = () => api.get<IVideoProject[]>('/projects');
export const createProject = (data: {
  title: string;
  customSlug?: string;
  projectTypeId?: string;
  labelIds?: string[];
  scriptPromptTemplateId?: string | null;
}) => api.post<IVideoProject>('/projects', data);
export const updateProjectProjectType = (id: string, projectTypeId: string) =>
  api.put<IVideoProject>(`/projects/${id}/type`, { projectTypeId });
export const updateProjectLabels = (id: string, labelIds: string[]) =>
  api.put<IVideoProject>(`/projects/${id}/labels`, { labelIds });
export const updateProjectScriptTemplate = (id: string, scriptPromptTemplateId: string | null) =>
  api.put<IVideoProject>(`/projects/${id}/script-template`, { scriptPromptTemplateId });
export const deleteProject = (id: string, deleteFolder?: boolean) =>
  api.delete<{ success: boolean; message: string }>(`/projects/${id}`, {
    params: { deleteFolder: deleteFolder ? 'true' : 'false' },
  });

// Project Types
export const getProjectTypes = () => api.get<IProjectType[]>('/project-types');
export const getAvailablePipelineSteps = () =>
  api.get<IProjectStepConfig[]>('/project-types/available-steps');
export const createProjectType = (data: {
  name: string;
  code?: string;
  description?: string;
  steps: IProjectStepConfig[];
}) => api.post<IProjectType>('/project-types', data);
export const updateProjectType = (
  id: string,
  data: {
    name?: string;
    description?: string;
    steps?: IProjectStepConfig[];
  }
) => api.put<IProjectType>(`/project-types/${id}`, data);
export const deleteProjectType = (id: string) =>
  api.delete<{ success: boolean; message: string }>(`/project-types/${id}`);

// Project Labels
export const getProjectLabels = () => api.get<IProjectLabel[]>('/project-labels');
export const createProjectLabel = (data: { name: string; color: string }) =>
  api.post<IProjectLabel>('/project-labels', data);
export const updateProjectLabel = (id: string, data: { name?: string; color?: string }) =>
  api.put<IProjectLabel>(`/project-labels/${id}`, data);
export const deleteProjectLabel = (id: string) =>
  api.delete<{ success: boolean; message: string }>(`/project-labels/${id}`);
export const getProject = (id: string) =>
  api.get<{ project: IVideoProject; folderMissing: boolean; message?: string }>(`/projects/${id}`);
export const syncProject = (id: string) =>
  api.post<{ success: boolean; project: IVideoProject; folderMissing: boolean; message?: string }>(
    `/projects/${id}/sync`
  );
export const recreateProjectFolder = (id: string) =>
  api.post<{ success: boolean; project: IVideoProject; folderMissing: boolean; message?: string }>(
    `/projects/${id}/recreate-folder`
  );
export const updateProjectFolder = (id: string, newFolderPath: string) =>
  api.put<{ success: boolean; project: IVideoProject; folderMissing: boolean }>(
    `/projects/${id}/update-folder`,
    { newFolderPath }
  );
export const toggleStepVerification = (id: string, stepKey: string, verified: boolean) =>
  api.put<IVideoProject>(`/projects/${id}/step-verify`, { stepKey, verified });
export const getProjectFileContent = (id: string, filename: string) =>
  api.get<{ filename: string; content: string }>(`/projects/${id}/file-content`, {
    params: { filename },
  });
export const saveProjectFileContent = (id: string, filename: string, content: string) =>
  api.put<{ success: boolean }>(`/projects/${id}/file-content`, { filename, content });

// Pipeline
export const uploadAudio = (projectId: string, file: File) => {
  const formData = new FormData();
  formData.append('audio', file);
  return api.post<{ success: boolean; fileName: string; project: IVideoProject }>(
    `/pipeline/${projectId}/upload-audio`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
};

export const uploadSrt = (projectId: string, file: File) => {
  const formData = new FormData();
  formData.append('srt', file);
  return api.post<{
    success: boolean;
    fileName: string;
    cueCount: number;
    duration: number;
    project: IVideoProject;
  }>(`/pipeline/${projectId}/upload-srt`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getSrtInfo = (projectId: string) =>
  api.get<ISrtParseResult>(`/pipeline/${projectId}/srt-info`);

export interface IBatchInfo {
  currentBatch: number;
  totalBatches: number;
  timestampsInfo: string;
  isFinished: boolean;
  rawMessage?: string;
}

export interface IImagePromptGenResponse {
  success: boolean;
  sessionId?: string;
  content: string;
  newAddition?: string;
  modelMessage?: string;
  batchInfo?: IBatchInfo;
  totalScenes: number;
  project: IVideoProject;
}

export const generateImagePromptsFromSrt = (
  projectId: string,
  data: { promptTemplateId?: string; customPrompt?: string; modelName?: string }
) =>
  api.post<IImagePromptGenResponse>(`/pipeline/${projectId}/generate-image-prompts`, data);

export const continueImagePrompts = (
  projectId: string,
  data: { message?: string; continuationInstruction?: string; previousContent?: string; modelName?: string }
) =>
  api.post<IImagePromptGenResponse>(`/pipeline/${projectId}/continue-image-prompts`, data);

export const getImagePromptsSession = (projectId: string) =>
  api.get<{
    exists: boolean;
    sessionId?: string;
    content?: string;
    modelMessage?: string;
    batchInfo?: IBatchInfo;
    totalScenes?: number;
  }>(`/pipeline/${projectId}/image-prompts-session`);

export const auditScenes = (projectId: string) =>
  api.get<ISceneAuditResult>(`/pipeline/${projectId}/audit-scenes`);

export const uploadSceneImages = (projectId: string, files: FileList | File[]) => {
  const formData = new FormData();
  Array.from(files).forEach((file) => {
    formData.append('scenes', file);
  });
  return api.post<{
    success: boolean;
    uploadedCount: number;
    audit: ISceneAuditResult;
    project: IVideoProject;
  }>(`/pipeline/${projectId}/upload-scenes`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const uploadFinalVideo = (projectId: string, file: File) => {
  const formData = new FormData();
  formData.append('finalVideo', file);
  return api.post<{ success: boolean; fileName: string; project: IVideoProject }>(
    `/pipeline/${projectId}/upload-final-video`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
};

export const muxFinalVideo = (projectId: string) =>
  api.post<{
    success: boolean;
    fileName: string;
    project: IVideoProject;
    logs: string[];
  }>(`/pipeline/${projectId}/mux-final-video`);

export const updateVideoInfo = (
  projectId: string,
  data: { videoTitle: string; videoDescription: string; tags: string }
) =>
  api.put<{ success: boolean; project: IVideoProject }>(
    `/pipeline/${projectId}/video-info`,
    data
  );

export const uploadThumbnail = (projectId: string, file: File) => {
  const formData = new FormData();
  formData.append('thumbnail', file);
  return api.post<{ success: boolean; fileName: string; project: IVideoProject }>(
    `/pipeline/${projectId}/upload-thumbnail`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
};

export const getMediaStreamUrl = (projectId: string, filename: string) => {
  return `${API_BASE_URL}/projects/${projectId}/media/${filename}?t=${Date.now()}`;
};

// Quick Tools
export const uploadToolImages = (files: FileList | File[]) => {
  const formData = new FormData();
  Array.from(files).forEach((file) => {
    formData.append('images', file);
  });
  return api.post<{
    success: boolean;
    count: number;
    images: IToolImageItem[];
  }>('/tools/upload-images', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const uploadToolAudio = (file: File) => {
  const formData = new FormData();
  formData.append('audio', file);
  return api.post<{
    success: boolean;
    audio: IToolAudioInfo;
  }>('/tools/upload-audio', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const uploadToolBrandImage = (file: File) => {
  const formData = new FormData();
  formData.append('brandImage', file);
  return api.post<{
    success: boolean;
    brandImage: IToolBrandImage;
  }>('/tools/upload-brand-image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const scanFolderForImages = (folderPath: string) =>
  api.post<{
    success: boolean;
    folderPath: string;
    count: number;
    images: IToolImageItem[];
  }>('/tools/scan-folder', { folderPath });

export const getProjectScenesForTool = (projectId: string) =>
  api.get<{
    success: boolean;
    projectTitle: string;
    projectFolder: string;
    images: IToolImageItem[];
    audio?: IToolAudioInfo;
    subtitles?: Array<{ id: number; startSeconds: number; endSeconds: number; text: string }>;
  }>(`/tools/project-scenes/${projectId}`);

export const saveToolVideoToProject = (
  sourceVideoPath: string,
  projectId: string,
  asFinalVideo: boolean = false
) =>
  api.post<{
    success: boolean;
    message: string;
    project: IVideoProject;
  }>('/tools/save-to-project', { sourceVideoPath, projectId, asFinalVideo });

export const openToolsOutputFolder = (folderPath?: string) =>
  api.post<{ success: boolean }>('/tools/open-output-folder', { folderPath });

export const previewWatermarkRemoval = (payload: IWatermarkPreviewRequest) =>
  api.post<IWatermarkPreviewResponse>('/tools/remove-watermark/preview', payload);

export const detectBatchWatermark = (payload: IWatermarkDetectBatchRequest) =>
  api.post<IWatermarkDetectBatchResponse>('/tools/remove-watermark/detect-batch', payload);

export const batchRemoveWatermark = (payload: IWatermarkBatchRequest) =>
  api.post<IWatermarkBatchResponse>('/tools/remove-watermark/batch', payload);

// TTS Microservice Lifecycle & Synthesis
export const getTTSStatus = () => api.get<ITTSStatus>('/tts/status');
export const startTTSService = (mode: 'bat' | 'docker' = 'bat') =>
  api.post<{ success: boolean; message: string; status: ITTSStatus }>('/tts/start', { mode });
export const stopTTSService = () =>
  api.post<{ success: boolean; message: string; status: ITTSStatus }>('/tts/stop');
export const getTTSLogs = () => api.get<{ logs: string[] }>('/tts/logs');
export const clearTTSLogs = () => api.post<{ success: boolean }>('/tts/logs/clear');
export const getTTSOutputsInfo = () => api.get<ITTSOutputsInfo>('/tts/outputs/info');
export const clearTTSOutputs = () => api.post<ITTSOutputsClearResult>('/tts/outputs/clear');
export const getTTSModels = () => api.get<ITTSModelItem[]>('/tts/models');
export const getTTSModelSpeakers = (modelName: string) =>
  api.get<ITTSSpeakersResponse>(`/tts/models/${encodeURIComponent(modelName)}/speakers`);
export const synthesizeTTS = (
  data:
    | FormData
    | {
        text: string;
        model?: string;
        speaker?: string;
        pause_duration?: number;
        language?: string;
        enable_chunking?: boolean;
        chunk_size_words?: number;
        output_format?: 'mp3' | 'wav';
        target_lufs?: number | null;
      }
) => {
  if (data instanceof FormData) {
    return api.post<{ task_id: string; status: string; message: string }>('/tts/synthesize', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  }
  return api.post<{ task_id: string; status: string; message: string }>('/tts/synthesize', data);
};
export const getTTSTaskStatus = (taskId: string) =>
  api.get<ITTSTaskStatus>(`/tts/tasks/${taskId}`);
export const cancelTTSTask = (taskId: string) =>
  api.post<{ task_id: string; status: string; message: string }>(`/tts/tasks/${taskId}/cancel`);
export const getTTSStreamUrl = (taskId: string, type: 'mp3' | 'wav' | 'srt' = 'mp3') =>
  `${API_BASE_URL}/tts/stream/${taskId}/${type}?t=${Date.now()}`;
export const getTTSSrtText = (taskId: string) =>
  api.get<string>(`/tts/stream/${taskId}/srt`, { responseType: 'text' as any });
export const applyTTSOutputToProject = (projectId: string, taskId: string) =>
  api.post<{ success: boolean; message: string; project: IVideoProject }>(
    `/tts/projects/${projectId}/apply-output`,
    { taskId }
  );

// Google Flow Image Microservice
export const getFlowImageStatus = () => api.get<IFlowImageStatus>('/flow-image/status');
export const startFlowImageService = (payload?: { projectId?: string; flowUrl?: string }) =>
  api.post<{ success: boolean; message: string; status: IFlowImageStatus }>('/flow-image/start', payload || {});
export const stopFlowImageService = () =>
  api.post<{ success: boolean; message: string; status: IFlowImageStatus }>('/flow-image/stop');
export const openFlowAuthWindow = (flowUrl?: string) =>
  api.post<{ success: boolean; message: string }>('/flow-image/auth/open', { flowUrl });
export const closeFlowAuthWindow = () =>
  api.post<{ success: boolean; message: string }>('/flow-image/auth/close');
export const getFlowImageLogs = () => api.get<{ logs: string[] }>('/flow-image/logs');
export const clearFlowImageLogs = () => api.post<{ success: boolean }>('/flow-image/logs/clear');
export const getGenerateScenesStreamUrl = (projectId: string) =>
  `${API_BASE_URL}/pipeline/${projectId}/generate-scenes`;

export const getGenerateImagePromptsStreamUrl = (projectId: string) =>
  `${API_BASE_URL}/pipeline/${projectId}/generate-image-prompts-stream`;
