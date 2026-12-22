export const queryKeys = {
  system: {
    status: ['system', 'status'] as const,
    settings: ['system', 'settings'] as const,
  },
  tts: {
    status: ['tts', 'status'] as const,
    models: ['tts', 'models'] as const,
    outputsInfo: ['tts', 'outputsInfo'] as const,
    logs: ['tts', 'logs'] as const,
  },
  prompts: {
    all: ['prompts'] as const,
    list: (category?: string) => ['prompts', 'list', category || 'all'] as const,
  },
  chat: {
    sessions: ['chat', 'sessions'] as const,
    session: (id?: string | null) => ['chat', 'session', id || ''] as const,
    projectSession: (projectId?: string | null) => ['chat', 'projectSession', projectId || ''] as const,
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
    lamaStatus: ['tools', 'lama-status'] as const,
  },
  projectTypes: {
    all: ['projectTypes'] as const,
    availableSteps: ['projectTypes', 'availableSteps'] as const,
  },
  projectLabels: {
    all: ['projectLabels'] as const,
  },
  flowImage: {
    status: ['flowImage', 'status'] as const,
    logs: ['flowImage', 'logs'] as const,
  },
};
