import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProjectLabels,
  createProjectLabel,
  updateProjectLabel,
  deleteProjectLabel,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';

export const useProjectLabelsQuery = () => {
  return useQuery({
    queryKey: queryKeys.projectLabels.all,
    queryFn: async () => {
      const res = await getProjectLabels();
      return res.data;
    },
  });
};

export const useCreateProjectLabelMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; color: string }) => {
      const res = await createProjectLabel(data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectLabels.all });
    },
  });
};

export const useUpdateProjectLabelMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: { name?: string; color?: string };
    }) => {
      const res = await updateProjectLabel(id, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectLabels.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useDeleteProjectLabelMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await deleteProjectLabel(id);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectLabels.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};
