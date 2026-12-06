export const queryKeys = {
  system: {
    status: ['system', 'status'] as const,
    settings: ['system', 'settings'] as const,
  },
  prompts: {
    all: ['prompts'] as const,
    list: (category?: string) => ['prompts', 'list', category || 'all'] as const,
  },
  chat: {
    sessions: ['chat', 'sessions'] as const,
    session: (id?: string | null) => ['chat', 'session', id || ''] as const,
  },
  projects: {
    all: ['projects'] as const,
    detail: (id?: string | null) => ['projects', 'detail', id || ''] as const,
    fileContent: (id?: string | null, filename?: string | null) =>
      ['projects', 'fileContent', id || '', filename || ''] as const,
  },
  pipeline: {
    srtInfo: (projectId?: string | null) => ['pipeline', 'srtInfo', projectId || ''] as const,
    auditScenes: (projectId?: string | null) => ['pipeline', 'auditScenes', projectId || ''] as const,
  },
  tools: {
    projectScenes: (projectId?: string | null) => ['tools', 'projectScenes', projectId || ''] as const,
  },
};
