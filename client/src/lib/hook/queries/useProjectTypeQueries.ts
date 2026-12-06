import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProjectTypes,
  getAvailablePipelineSteps,
  createProjectType,
  updateProjectType,
  deleteProjectType,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';
import { IProjectStepConfig } from '../../interface/index.js';

export const useProjectTypesQuery = () => {
  return useQuery({
    queryKey: queryKeys.projectTypes.all,
    queryFn: async () => {
      const res = await getProjectTypes();
      return res.data;
    },
  });
};

export const useAvailablePipelineStepsQuery = () => {
  return useQuery({
    queryKey: queryKeys.projectTypes.availableSteps,
    queryFn: async () => {
      const res = await getAvailablePipelineSteps();
      return res.data;
    },
  });
};

export const useCreateProjectTypeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      code?: string;
      description?: string;
      steps: IProjectStepConfig[];
    }) => {
      const res = await createProjectType(data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectTypes.all });
    },
  });
};

export const useUpdateProjectTypeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: {
        name?: string;
        description?: string;
        steps?: IProjectStepConfig[];
      };
    }) => {
      const res = await updateProjectType(id, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectTypes.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useDeleteProjectTypeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await deleteProjectType(id);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectTypes.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};
