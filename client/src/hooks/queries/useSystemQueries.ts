import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getSystemStatus,
  getAppSettings,
  updateAppSettings,
  openFolderInExplorer,
} from '../../services/api.js';
import { queryKeys } from './queryKeys.js';
import { IAppSettings } from '../../types/index.js';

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
