import React, { useState, useEffect, useMemo } from 'react';
import {
  Layers,
  Plus,
  Search,
  Filter,
  Folder,
  Tag,
  LayoutGrid,
  List,
  X,
} from 'lucide-react';
import {
  IVideoProject,
  IProjectType,
  IProjectLabel,
  IPromptTemplate,
} from '../../lib/interface/index.js';
import { ProjectCard } from '../../components/TabPipelineTracker/components/ProjectCard.js';
import { calculateCompletedSteps } from '../../components/TabPipelineTracker/pipelineUtils.js';
import {
  ProjectFilterModal,
  ProjectStatusFilter,
  ProjectSortOption,
} from './components/ProjectFilterModal.js';
import { PaginationBar } from './components/PaginationBar.js';

const VIEW_MODE_STORAGE_KEY = 'project_list_view_mode';
const GRID_PAGE_SIZE_STORAGE_KEY = 'project_list_grid_page_size';
const LIST_PAGE_SIZE_STORAGE_KEY = 'project_list_list_page_size';

const GRID_PAGE_SIZE_OPTIONS = [9, 12, 18, 24, 36] as const;
const LIST_PAGE_SIZE_OPTIONS = [5, 10, 15, 20, 30] as const;

const readStoredPageSize = (
  key: string,
  options: readonly number[],
  fallback: number
): number => {
  try {
    const raw = Number(localStorage.getItem(key));
    return options.includes(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
};

interface ProjectListViewProps {
  projects: IVideoProject[];
  filteredProjects: IVideoProject[];
  projectTypes: IProjectType[];
  projectLabels: IProjectLabel[];
  scriptTemplates: IPromptTemplate[];
  isLoadingProjects: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  filterStatus: 'all' | 'in_progress' | 'completed' | 'new';
  setFilterStatus: (s: 'all' | 'in_progress' | 'completed' | 'new') => void;
  filterProjectType: string;
  setFilterProjectType: (t: string) => void;
  filterProjectLabel: string;
  setFilterProjectLabel: (l: string) => void;
  filterScriptTemplate: string;
  setFilterScriptTemplate: (s: string) => void;
  sortOption: 'newest' | 'oldest' | 'name' | 'progress';
  setSortOption: (opt: 'newest' | 'oldest' | 'name' | 'progress') => void;
  syncingProjectId: string | null;
  onOpenCreateProject: () => void;
  onOpenTypeManager: () => void;
  onOpenLabelManager: () => void;
  onOpenDetail: (id: string) => void;
  onQuickSync: (e: React.MouseEvent, id: string) => void;
  onOpenFolder: (e: React.MouseEvent, folderPath: string) => void;
  onDeleteProject: (e: React.MouseEvent, id: string, title: string) => void;
  onUpdateProjectLabels: (projectId: string, labelIds: string[]) => void;
  onUpdateProjectScriptTemplate: (
    projectId: string,
    scriptPromptTemplateId: string | null
  ) => void;
}

export const ProjectListView: React.FC<ProjectListViewProps> = ({
  projects,
  filteredProjects,
  projectTypes,
  projectLabels,
  scriptTemplates,
  isLoadingProjects,
  searchQuery,
  setSearchQuery,
  filterStatus,
  setFilterStatus,
  filterProjectType,
  setFilterProjectType,
  filterProjectLabel,
  setFilterProjectLabel,
  filterScriptTemplate,
  setFilterScriptTemplate,
  sortOption,
  setSortOption,
  syncingProjectId,
  onOpenCreateProject,
  onOpenTypeManager,
  onOpenLabelManager,
  onOpenDetail,
  onQuickSync,
  onOpenFolder,
  onDeleteProject,
  onUpdateProjectLabels,
  onUpdateProjectScriptTemplate,
}) => {
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      return saved === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  const [gridPageSize, setGridPageSize] = useState<number>(() =>
    readStoredPageSize(GRID_PAGE_SIZE_STORAGE_KEY, GRID_PAGE_SIZE_OPTIONS, 12)
  );
  const [listPageSize, setListPageSize] = useState<number>(() =>
    readStoredPageSize(LIST_PAGE_SIZE_STORAGE_KEY, LIST_PAGE_SIZE_OPTIONS, 10)
  );
  const [currentPage, setCurrentPage] = useState(1);

  const activePageSizeOptions =
    viewMode === 'list' ? LIST_PAGE_SIZE_OPTIONS : GRID_PAGE_SIZE_OPTIONS;
  const activePageSize = viewMode === 'list' ? listPageSize : gridPageSize;

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchQuery,
    filterStatus,
    filterProjectType,
    filterProjectLabel,
    filterScriptTemplate,
    sortOption,
    viewMode,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / activePageSize));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedProjects = useMemo(() => {
    const start = (safePage - 1) * activePageSize;
    return filteredProjects.slice(start, start + activePageSize);
  }, [filteredProjects, safePage, activePageSize]);

  const handlePageSizeChange = (nextSize: number) => {
    if (viewMode === 'list') {
      setListPageSize(nextSize);
      try {
        localStorage.setItem(LIST_PAGE_SIZE_STORAGE_KEY, String(nextSize));
      } catch {
        // Ignore storage errors
      }
    } else {
      setGridPageSize(nextSize);
      try {
        localStorage.setItem(GRID_PAGE_SIZE_STORAGE_KEY, String(nextSize));
      } catch {
        // Ignore storage errors
      }
    }
    setCurrentPage(1);
  };

  const activeFilterCount =
    (filterStatus !== 'all' ? 1 : 0) +
    (filterProjectType !== 'all' ? 1 : 0) +
    (filterProjectLabel !== 'all' ? 1 : 0) +
    (filterScriptTemplate !== 'all' ? 1 : 0) +
    (sortOption !== 'newest' ? 1 : 0);

  const handleResetFilters = () => {
    setFilterStatus('all');
    setFilterProjectType('all');
    setFilterProjectLabel('all');
    setFilterScriptTemplate('all');
    setSortOption('newest');
  };

  // Quick metrics calculations
  const totalProjects = projects.length;
  const completedCount = projects.filter((p) => {
    const { completed, total } = calculateCompletedSteps(p);
    return completed === total && total > 0;
  }).length;
  const inProgressCount = projects.filter((p) => {
    const { completed, total } = calculateCompletedSteps(p);
    return completed > 0 && completed < total;
  }).length;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* 1. Compact Header Bar with Quick Stats & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-studio-900 border border-studio-800 p-4 rounded-2xl shadow-sm select-none">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-sky-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/20 shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
              <span>Danh Sách Dự Án</span>
            </h1>
            {/* Quick Metrics Bar: Tổng, Đang làm, Hoàn thành */}
            <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-400">
              <span className="font-semibold text-slate-300">
                Tổng: <span className="font-mono text-white">{totalProjects}</span>
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-indigo-400 font-semibold">
                Đang làm: <span className="font-mono">{inProgressCount}</span>
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-emerald-400 font-semibold">
                Hoàn thành: <span className="font-mono">{completedCount}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            onClick={onOpenLabelManager}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-850 hover:bg-studio-800 text-slate-200 text-xs font-semibold border border-studio-800 transition-colors shadow-sm"
          >
            <Tag className="w-3.5 h-3.5 text-amber-400" />
            <span>Quản Lý Label</span>
          </button>

          <button
            onClick={onOpenTypeManager}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-850 hover:bg-studio-800 text-slate-200 text-xs font-semibold border border-studio-800 transition-colors shadow-sm"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Quản Lý Loại</span>
          </button>

          <button
            data-testid="create-project-open-btn"
            onClick={onOpenCreateProject}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white text-xs font-semibold shadow-md shadow-indigo-600/30 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Dự Án Mới</span>
          </button>
        </div>
      </div>

      {/* 2. Compact Toolbar: Search + Filter Modal Trigger + View Mode Toggle */}
      <div className="bg-studio-900 border border-studio-800 p-3 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 select-none">
        {/* Search Input */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm theo tên hoặc mã slug..."
            className="w-full bg-studio-950 border border-studio-800 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              title="Xóa từ khóa"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right Controls: Filter Button & View Switcher */}
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsFilterModalOpen(true)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
              activeFilterCount > 0
                ? 'bg-indigo-600/15 border-indigo-500/50 text-indigo-300 hover:bg-indigo-600/25'
                : 'bg-studio-950 border-studio-800 text-slate-200 hover:bg-studio-850 hover:border-studio-700'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Bộ lọc</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Grid / List View Switcher */}
          <div className="flex items-center bg-studio-950 p-1 rounded-xl border border-studio-800">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Xem dạng lưới (Grid)"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title="Xem dạng danh sách (List)"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Filter Modal */}
      <ProjectFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        projects={projects}
        projectTypes={projectTypes}
        projectLabels={projectLabels}
        scriptTemplates={scriptTemplates}
        filterStatus={filterStatus as ProjectStatusFilter}
        setFilterStatus={setFilterStatus}
        filterProjectType={filterProjectType}
        setFilterProjectType={setFilterProjectType}
        filterProjectLabel={filterProjectLabel}
        setFilterProjectLabel={setFilterProjectLabel}
        filterScriptTemplate={filterScriptTemplate}
        setFilterScriptTemplate={setFilterScriptTemplate}
        sortOption={sortOption as ProjectSortOption}
        setSortOption={setSortOption}
        onResetFilters={handleResetFilters}
        activeFilterCount={activeFilterCount}
      />

      {/* 3. Responsive Auto-fill Grid: 340px min, Stretch to Equal Height */}
      {isLoadingProjects ? (
        <div className="py-20 text-center text-slate-400 text-xs">
          Đang tải danh sách dự án...
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="py-16 text-center bg-studio-900 border border-studio-800 rounded-2xl space-y-3">
          <Folder className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-300">Không tìm thấy dự án nào</h3>
            <p className="text-xs text-slate-500">
              Thử thay đổi từ khóa tìm kiếm hoặc khởi tạo dự án mới.
            </p>
          </div>
          <button
            onClick={onOpenCreateProject}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition-all mt-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Dự Án Ngay</span>
          </button>
        </div>
      ) : (
        <>
          <div
            className={
              viewMode === 'list'
                ? 'flex flex-col gap-1.5'
                : 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(340px,1fr))] items-stretch'
            }
          >
            {paginatedProjects.map((proj) => (
              <ProjectCard
                key={proj._id}
                project={proj}
                projectLabels={projectLabels}
                scriptTemplates={scriptTemplates}
                isSyncing={syncingProjectId === proj._id}
                viewMode={viewMode}
                onOpenDetail={onOpenDetail}
                onQuickSync={onQuickSync}
                onOpenFolder={onOpenFolder}
                onDelete={onDeleteProject}
                onUpdateLabels={onUpdateProjectLabels}
                onUpdateScriptTemplate={onUpdateProjectScriptTemplate}
              />
            ))}
          </div>

          <PaginationBar
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filteredProjects.length}
            pageSize={activePageSize}
            pageSizeOptions={activePageSizeOptions}
            onPageChange={setCurrentPage}
            onPageSizeChange={handlePageSizeChange}
          />
        </>
      )}
    </div>
  );
};

export default ProjectListView;
