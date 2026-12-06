import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProjectScenesForTool,
  uploadToolImages,
  uploadToolAudio,
  scanFolderForImages,
  saveToolVideoToProject,
  openToolsOutputFolder,
} from '../../services/api.js';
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
    }: {
      sourceVideoPath: string;
      projectId: string;
    }) => {
      const res = await saveToolVideoToProject(sourceVideoPath, projectId);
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
