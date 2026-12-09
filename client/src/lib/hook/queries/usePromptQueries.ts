import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getPrompts,
  createPrompt,
  updatePrompt,
  deletePrompt,
  duplicatePrompt,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';
import { IPromptTemplate } from '../../interface/index.js';

export const usePromptsQuery = (category?: string) => {
  return useQuery({
    queryKey: queryKeys.prompts.list(category),
    queryFn: async () => {
      const res = await getPrompts(category);
      return res.data;
    },
  });
};

export const useCreatePromptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { title: string; category: string; content: string }) => {
      const res = await createPrompt(data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.prompts.all });
    },
  });
};

export const useUpdatePromptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<IPromptTemplate> }) => {
      const res = await updatePrompt(id, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.prompts.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useDeletePromptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await deletePrompt(id);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.prompts.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useDuplicatePromptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await duplicatePrompt(id);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.prompts.all });
    },
  });
};
