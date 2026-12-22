import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getSystemStatus,
  getAppSettings,
  updateAppSettings,
  openFolderInExplorer,
  getTTSConfig,
  updateTTSConfig,
  getTTSStatus,
  startTTSService,
  stopTTSService,
  getTTSModels,
  getTTSModelSpeakers,
  getTTSOutputsInfo,
  clearTTSOutputs,
  getTTSLogs,
  clearTTSLogs,
  getFlowImageStatus,
  startFlowImageService,
  stopFlowImageService,
  getFlowImageLogs,
  clearFlowImageLogs,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';
import { IAppSettings, ITTSModelItem, TTSProviderType } from '../../interface/index.js';

export const useSystemStatusQuery = (options?: { refetchInterval?: number | false }) => {
  return useQuery({
    queryKey: queryKeys.system.status,
    queryFn: async () => {
      const res = await getSystemStatus();
      return res.data;
    },
    refetchInterval: options?.refetchInterval ?? 15000,
  });
};

export const useAppSettingsQuery = () => {
  return useQuery({
    queryKey: queryKeys.system.settings,
    queryFn: async () => {
      const res = await getAppSettings();
      return res.data;
    },
  });
};

export const useUpdateAppSettingsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<IAppSettings>) => {
      const res = await updateAppSettings(data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.system.settings });
      queryClient.invalidateQueries({ queryKey: queryKeys.system.status });
    },
  });
};

export const useOpenFolderMutation = () => {
  return useMutation({
    mutationFn: async (folderPath: string) => {
      const res = await openFolderInExplorer(folderPath);
      return res.data;
    },
  });
};

// TTS Microservice Hooks
export const useTTSConfigQuery = () => {
  return useQuery({
    queryKey: ['tts', 'config'] as const,
    queryFn: async () => {
      const res = await getTTSConfig();
      return res.data;
    },
  });
};

export const useUpdateTTSConfigMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { provider: TTSProviderType; colabUrl?: string }) => {
      const res = await updateTTSConfig(payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tts', 'config'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.tts.status });
      queryClient.invalidateQueries({ queryKey: queryKeys.tts.models });
      queryClient.invalidateQueries({ queryKey: ['tts', 'speakers'] });
    },
  });
};

export const useTTSStatusQuery = (options?: { refetchInterval?: number | false }) => {
  return useQuery({
    queryKey: queryKeys.tts.status,
    queryFn: async () => {
      const res = await getTTSStatus();
      return res.data;
    },
    refetchInterval: options?.refetchInterval ?? 5000,
  });
};

export const useStartTTSMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (mode: 'bat' | 'docker' = 'bat') => {
      const res = await startTTSService(mode);
      return res.data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tts.status });
    },
  });
};

export const useStopTTSMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await stopTTSService();
      return res.data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tts.status });
    },
  });
};

export const useTTSModelsQuery = (enabled = true) => {
  return useQuery({
    queryKey: queryKeys.tts.models,
    queryFn: async () => {
      const res = await getTTSModels();
      const payload = res.data as any;
      if (Array.isArray(payload)) return payload as ITTSModelItem[];
      if (payload && Array.isArray(payload.models)) return payload.models as ITTSModelItem[];
      return [];
    },
    enabled,
    staleTime: 60000,
  });
};

export const useTTSSpeakersQuery = (modelName?: string, enabled = true) => {
  return useQuery({
    queryKey: ['tts', 'speakers', modelName || ''],
    queryFn: async () => {
      if (!modelName) return [];
      const res = await getTTSModelSpeakers(modelName);
      return res.data.speakers || [];
    },
    enabled: Boolean(modelName) && enabled,
    staleTime: 60000,
  });
};

export const useTTSOutputsInfoQuery = () => {
  return useQuery({
    queryKey: queryKeys.tts.outputsInfo,
    queryFn: async () => {
      const res = await getTTSOutputsInfo();
      return res.data;
    },
    staleTime: 5000,
  });
};

export const useClearTTSOutputsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await clearTTSOutputs();
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tts.outputsInfo });
    },
  });
};

export const useTTSLogsQuery = (options?: { refetchInterval?: number | false; enabled?: boolean }) => {
  return useQuery({
    queryKey: queryKeys.tts.logs,
    queryFn: async () => {
      const res = await getTTSLogs();
      return res.data.logs || [];
    },
    refetchInterval: options?.refetchInterval ?? 2000,
    enabled: options?.enabled ?? true,
  });
};

export const useClearTTSLogsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await clearTTSLogs();
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tts.logs });
    },
  });
};

// Google Flow Image Microservice Hooks
export const useFlowImageStatusQuery = (options?: {
  profileId?: 'profile1' | 'profile2';
  refetchInterval?: number | false;
}) => {
  const profileId = options?.profileId ?? 'profile1';
  return useQuery({
    queryKey: [...queryKeys.flowImage.status, profileId],
    queryFn: async () => {
      const res = await getFlowImageStatus(profileId);
      return res.data;
    },
    refetchInterval: options?.refetchInterval ?? 5000,
  });
};

export const useStartFlowImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload?: {
      projectId?: string;
      flowUrl?: string;
      profileId?: 'profile1' | 'profile2';
    }) => {
      const res = await startFlowImageService(payload);
      return res.data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.flowImage.status });
    },
  });
};

export const useStopFlowImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (profileId?: 'profile1' | 'profile2') => {
      const res = await stopFlowImageService(profileId ?? 'profile1');
      return res.data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.flowImage.status });
    },
  });
};

export const useFlowImageLogsQuery = (options?: {
  profileId?: 'profile1' | 'profile2';
  refetchInterval?: number | false;
  enabled?: boolean;
}) => {
  const profileId = options?.profileId ?? 'profile1';
  return useQuery({
    queryKey: [...queryKeys.flowImage.logs, profileId],
    queryFn: async () => {
      const res = await getFlowImageLogs(profileId);
      return res.data.logs || [];
    },
    refetchInterval: options?.refetchInterval ?? 2000,
    enabled: options?.enabled ?? true,
  });
};

export const useClearFlowImageLogsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await clearFlowImageLogs();
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.flowImage.logs });
    },
  });
};
