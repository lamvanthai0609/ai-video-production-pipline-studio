import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProjectScenesForTool,
  uploadToolImages,
  uploadToolAudio,
  uploadToolBrandImage,
  scanFolderForImages,
  saveToolVideoToProject,
  openToolsOutputFolder,
  previewWatermarkRemoval,
  detectBatchWatermark,
  batchRemoveWatermark,
  getLamaModelStatus,
  downloadLamaModel,
} from '../../service/api.js';
import {
  IWatermarkPreviewRequest,
  IWatermarkDetectBatchRequest,
  IWatermarkBatchRequest,
} from '../../interface/index.js';
import { queryKeys } from './queryKeys.js';

export const useToolProjectScenesQuery = (projectId?: string | null) => {
  return useQuery({
    queryKey: queryKeys.tools.projectScenes(projectId),
    queryFn: async () => {
      if (!projectId) throw new Error('No projectId provided');
      const res = await getProjectScenesForTool(projectId);
      return res.data;
    },
    enabled: !!projectId,
  });
};

export const useUploadToolImagesMutation = () => {
  return useMutation({
    mutationFn: async (files: FileList | File[]) => {
      const res = await uploadToolImages(files);
      return res.data;
    },
  });
};

export const useUploadToolAudioMutation = () => {
  return useMutation({
    mutationFn: async (file: File) => {
      const res = await uploadToolAudio(file);
      return res.data;
    },
  });
};

export const useUploadToolBrandImageMutation = () => {
  return useMutation({
    mutationFn: async (file: File) => {
      const res = await uploadToolBrandImage(file);
      return res.data;
    },
  });
};

export const useScanFolderMutation = () => {
  return useMutation({
    mutationFn: async (folderPath: string) => {
      const res = await scanFolderForImages(folderPath);
      return res.data;
    },
  });
};

export const useSaveToolVideoToProjectMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      sourceVideoPath,
      projectId,
      asFinalVideo = false,
    }: {
      sourceVideoPath: string;
      projectId: string;
      asFinalVideo?: boolean;
    }) => {
      const res = await saveToolVideoToProject(sourceVideoPath, projectId, asFinalVideo);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useOpenToolsOutputFolderMutation = () => {
  return useMutation({
    mutationFn: async (folderPath?: string) => {
      const res = await openToolsOutputFolder(folderPath);
      return res.data;
    },
  });
};

export const usePreviewWatermarkRemovalMutation = () => {
  return useMutation({
    mutationFn: async (payload: IWatermarkPreviewRequest) => {
      const res = await previewWatermarkRemoval(payload);
      return res.data;
    },
  });
};

export const useDetectBatchWatermarkMutation = () => {
  return useMutation({
    mutationFn: async (payload: IWatermarkDetectBatchRequest) => {
      const res = await detectBatchWatermark(payload);
      return res.data;
    },
  });
};

export const useBatchRemoveWatermarkMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: IWatermarkBatchRequest) => {
      const res = await batchRemoveWatermark(payload);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      if (variables.projectId && variables.outputMode === 'overwrite-project') {
        queryClient.invalidateQueries({ queryKey: queryKeys.tools.projectScenes(variables.projectId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      }
    },
  });
};

export const useLamaModelStatusQuery = () => {
  return useQuery({
    queryKey: queryKeys.tools.lamaStatus,
    queryFn: async () => {
      const res = await getLamaModelStatus();
      return res.data;
    },
  });
};

export const useDownloadLamaModelMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await downloadLamaModel();
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tools.lamaStatus });
    },
  });
};
