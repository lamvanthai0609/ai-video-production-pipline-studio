import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getSrtInfo,
  auditScenes,
  uploadAudio,
  uploadSrt,
  generateImagePromptsFromSrt,
  continueImagePrompts,
  getImagePromptsSession,
  uploadSceneImages,
  uploadFinalVideo,
  muxFinalVideo,
  updateVideoInfo,
  uploadThumbnail,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';

export const useSrtInfoQuery = (projectId?: string | null) => {
  return useQuery({
    queryKey: queryKeys.pipeline.srtInfo(projectId),
    queryFn: async () => {
      if (!projectId) throw new Error('No projectId provided');
      const res = await getSrtInfo(projectId);
      return res.data;
    },
    enabled: !!projectId,
  });
};

export const useAuditScenesQuery = (projectId?: string | null) => {
  return useQuery({
    queryKey: queryKeys.pipeline.auditScenes(projectId),
    queryFn: async () => {
      if (!projectId) throw new Error('No projectId provided');
      const res = await auditScenes(projectId);
      return res.data;
    },
    enabled: !!projectId,
  });
};

export const useUploadAudioMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, file }: { projectId: string; file: File }) => {
      const res = await uploadAudio(projectId, file);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useUploadSrtMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, file }: { projectId: string; file: File }) => {
      const res = await uploadSrt(projectId, file);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.srtInfo(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useGenerateImagePromptsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectId,
      data,
    }: {
      projectId: string;
      data: { promptTemplateId?: string; customPrompt?: string; modelName?: string };
    }) => {
      const res = await generateImagePromptsFromSrt(projectId, data);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useContinueImagePromptsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectId,
      data,
    }: {
      projectId: string;
      data: { message?: string; continuationInstruction?: string; previousContent?: string; modelName?: string };
    }) => {
      const res = await continueImagePrompts(projectId, data);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      queryClient.invalidateQueries({ queryKey: ['image-prompts-session', variables.projectId] });
    },
  });
};

export const useImagePromptsSessionQuery = (projectId?: string | null) => {
  return useQuery({
    queryKey: ['image-prompts-session', projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const res = await getImagePromptsSession(projectId);
      return res.data;
    },
    enabled: !!projectId,
  });
};

export const useUploadSceneImagesMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectId,
      files,
    }: {
      projectId: string;
      files: FileList | File[];
    }) => {
      const res = await uploadSceneImages(projectId, files);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.auditScenes(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useUploadFinalVideoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, file }: { projectId: string; file: File }) => {
      const res = await uploadFinalVideo(projectId, file);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useMuxFinalVideoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (projectId: string) => {
      const res = await muxFinalVideo(projectId);
      return res.data;
    },
    onSuccess: (_data, projectId) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useUpdateVideoInfoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectId,
      data,
    }: {
      projectId: string;
      data: { videoTitle: string; videoDescription: string; tags: string };
    }) => {
      const res = await updateVideoInfo(projectId, data);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useUploadThumbnailMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, file }: { projectId: string; file: File }) => {
      const res = await uploadThumbnail(projectId, file);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};
