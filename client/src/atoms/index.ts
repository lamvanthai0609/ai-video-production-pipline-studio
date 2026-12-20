import { atom } from 'jotai';
import { atomWithStorage, createJSONStorage } from 'jotai/utils';

export type MainTabType = 'prompts' | 'chat' | 'pipeline' | 'tools';
export type ProjectFilterStatusType = 'all' | 'in_progress' | 'completed' | 'new';
export type ProjectSortOptionType = 'newest' | 'oldest' | 'name' | 'progress';

const VALID_PROJECT_STATUSES: readonly ProjectFilterStatusType[] = [
  'all',
  'in_progress',
  'completed',
  'new',
];

const VALID_SORT_OPTIONS: readonly ProjectSortOptionType[] = [
  'newest',
  'oldest',
  'name',
  'progress',
];

const createValidatedStorage = <T extends string>(validValues: readonly T[]) => {
  const baseStorage = createJSONStorage<T>(() => localStorage);
  return {
    ...baseStorage,
    getItem: (key: string, initialValue: T): T => {
      const value = baseStorage.getItem(key, initialValue);
      return validValues.includes(value) ? value : initialValue;
    },
  };
};

// Navigation & Tab atom
export const currentTabAtom = atom<MainTabType>('pipeline');

// Selected Project ID & Title
export const activeProjectIdAtom = atom<string | null>(null);
export const activeProjectTitleAtom = atom<string | null>(null);

// Project List Filters & Sort (persisted in localStorage)
export const projectSearchQueryAtom = atomWithStorage<string>(
  'studio_project_search_query',
  '',
  undefined,
  { getOnInit: true }
);
export const projectTypeFilterAtom = atomWithStorage<string>(
  'studio_project_type_filter',
  'all',
  undefined,
  { getOnInit: true }
);
export const projectLabelFilterAtom = atomWithStorage<string>(
  'studio_project_label_filter',
  'all',
  undefined,
  { getOnInit: true }
);
export const projectScriptTemplateFilterAtom = atomWithStorage<string>(
  'studio_project_script_template_filter',
  'all',
  undefined,
  { getOnInit: true }
);
export const projectStatusFilterAtom = atomWithStorage<ProjectFilterStatusType>(
  'studio_project_status_filter',
  'all',
  createValidatedStorage(VALID_PROJECT_STATUSES),
  { getOnInit: true }
);
export const projectSortOptionAtom = atomWithStorage<ProjectSortOptionType>(
  'studio_project_sort_option',
  'newest',
  createValidatedStorage(VALID_SORT_OPTIONS),
  { getOnInit: true }
);

// Global Modals State
export const isProjectTypeManagerOpenAtom = atom<boolean>(false);
export const isProjectLabelManagerOpenAtom = atom<boolean>(false);
export const isCreateProjectOpenAtom = atom<boolean>(false);
export const isSettingsOpenAtom = atom<boolean>(false);
export const isSidebarCollapsedAtom = atom<boolean>(false);
export const isMobileSidebarOpenAtom = atom<boolean>(false);

// UI Performance & Visual Effects (persisted in localStorage)
export const modalBackdropBlurEnabledAtom = atomWithStorage<boolean>(
  'studio_modal_backdrop_blur',
  false,
  undefined,
  { getOnInit: true }
);
export const particlesEnabledAtom = atomWithStorage<boolean>(
  'studio_particles_enabled',
  false,
  undefined,
  { getOnInit: true }
);
