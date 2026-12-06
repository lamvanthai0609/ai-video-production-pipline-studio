import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getChatSessions,
  getChatSession,
  getProjectChatSession,
  startChat,
  sendChatMessage,
  saveChatAsScript,
  deleteChatSession,
  clearAllChatSessions,
} from '../../service/api.js';
import { queryKeys } from './queryKeys.js';

export const useChatSessionsQuery = () => {
  return useQuery({
    queryKey: queryKeys.chat.sessions,
    queryFn: async () => {
      const res = await getChatSessions();
      return res.data;
    },
  });
};

export const useChatSessionQuery = (sessionId?: string | null) => {
  return useQuery({
    queryKey: queryKeys.chat.session(sessionId),
    queryFn: async () => {
      if (!sessionId) throw new Error('No session ID provided');
      const res = await getChatSession(sessionId);
      return res.data;
    },
    enabled: !!sessionId,
  });
};

export const useProjectChatSessionQuery = (projectId?: string | null) => {
  return useQuery({
    queryKey: queryKeys.chat.projectSession(projectId),
    queryFn: async () => {
      if (!projectId) return null;
      const res = await getProjectChatSession(projectId);
      return res.data;
    },
    enabled: !!projectId,
  });
};

export const useStartChatMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      topicTitle: string;
      promptTemplateId?: string;
      modelUsed?: string;
      customPrompt?: string;
      projectId?: string;
    }) => {
      const res = await startChat(data);
      return res.data;
    },
    onSuccess: (newSession) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.chat.sessions });
      queryClient.setQueryData(queryKeys.chat.session(newSession._id), newSession);
    },
  });
};

export const useSendMessageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ sessionId, message }: { sessionId: string; message: string }) => {
      const res = await sendChatMessage(sessionId, message);
      return res.data;
    },
    onSuccess: (updatedSession) => {
      queryClient.setQueryData(queryKeys.chat.session(updatedSession._id), updatedSession);
      queryClient.invalidateQueries({ queryKey: queryKeys.chat.sessions });
    },
  });
};

export const useSaveChatAsScriptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      sessionId,
      data,
    }: {
      sessionId: string;
      data: { content?: string; projectTitle?: string };
    }) => {
      const res = await saveChatAsScript(sessionId, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};

export const useDeleteChatSessionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const res = await deleteChatSession(sessionId);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.chat.sessions });
    },
  });
};

export const useClearAllChatSessionsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await clearAllChatSessions();
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.chat.sessions });
    },
  });
};
