import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProjects,
  getProject,
  createProject,
  updateProjectLabels,
  updateProjectScriptTemplate,
  deleteProject,
  syncProject,
  recreateProjectFolder,
  updateProjectFolder,
  toggleStepVerification,
  getProjectFileContent,
  saveProjectFileContent,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';

export const useProjectsQuery = () => {
  return useQuery({
    queryKey: queryKeys.projects.all,
    queryFn: async () => {
      const res = await getProjects();
      return res.data;
    },
  });
};

export const useProjectQuery = (projectId?: string | null) => {
  return useQuery({
    queryKey: queryKeys.projects.detail(projectId),
    queryFn: async () => {
      if (!projectId) throw new Error('No project ID provided');
      const res = await getProject(projectId);
      return res.data;
    },
    enabled: !!projectId,
  });
};

export const useCreateProjectMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      title: string;
      customSlug?: string;
      projectTypeId?: string;
      labelIds?: string[];
      scriptPromptTemplateId?: string | null;
    }) => {
      const res = await createProject(data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useUpdateProjectLabelsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, labelIds }: { id: string; labelIds: string[] }) => {
      const res = await updateProjectLabels(id, labelIds);
      return res.data;
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      queryClient.setQueryData(queryKeys.projects.detail(variables.id), (prev: any) =>
        prev ? { ...prev, project: data } : prev
      );
    },
  });
};

export const useUpdateProjectScriptTemplateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      scriptPromptTemplateId,
    }: {
      id: string;
      scriptPromptTemplateId: string | null;
    }) => {
      const res = await updateProjectScriptTemplate(id, scriptPromptTemplateId);
      return res.data;
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      queryClient.setQueryData(queryKeys.projects.detail(variables.id), (prev: any) =>
        prev ? { ...prev, project: data } : prev
      );
    },
  });
};

export const useDeleteProjectMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, deleteFolder }: { id: string; deleteFolder?: boolean }) => {
      const res = await deleteProject(id, deleteFolder);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useSyncProjectMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await syncProject(id);
      return res.data;
    },
    onSuccess: (data, id) => {
      queryClient.setQueryData(queryKeys.projects.detail(id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.auditScenes(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.srtInfo(id) });
    },
  });
};

export const useRecreateProjectFolderMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await recreateProjectFolder(id);
      return res.data;
    },
    onSuccess: (data, id) => {
      queryClient.setQueryData(queryKeys.projects.detail(id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.auditScenes(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.srtInfo(id) });
    },
  });
};

export const useUpdateProjectFolderMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, newFolderPath }: { id: string; newFolderPath: string }) => {
      const res = await updateProjectFolder(id, newFolderPath);
      return res.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.projects.detail(variables.id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useToggleStepVerificationMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      stepKey,
      verified,
    }: {
      id: string;
      stepKey: string;
      verified: boolean;
    }) => {
      const res = await toggleStepVerification(id, stepKey, verified);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useProjectFileContentQuery = (projectId?: string | null, filename?: string | null) => {
  return useQuery({
    queryKey: queryKeys.projects.fileContent(projectId, filename),
    queryFn: async () => {
      if (!projectId || !filename) throw new Error('Missing projectId or filename');
      const res = await getProjectFileContent(projectId, filename);
      return res.data;
    },
    enabled: !!projectId && !!filename,
  });
};

export const useSaveProjectFileContentMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectId,
      filename,
      content,
    }: {
      projectId: string;
      filename: string;
      content: string;
    }) => {
      const res = await saveProjectFileContent(projectId, filename, content);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.projects.fileContent(variables.projectId, variables.filename),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(variables.projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};
