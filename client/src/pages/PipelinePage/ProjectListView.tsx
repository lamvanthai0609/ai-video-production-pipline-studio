import React from 'react';
import {
  Layers,
  Plus,
  Search,
  ArrowUpDown,
  Filter,
  Folder,
  Tag,
  FileCode2,
} from 'lucide-react';
import {
  IVideoProject,
  IProjectType,
  IProjectLabel,
  IPromptTemplate,
} from '../../lib/interface/index.js';
import { ProjectCard } from '../../components/TabPipelineTracker/components/ProjectCard.js';
import { extractProjectLabelIds } from '../../components/ProjectLabelBadge/index.js';
import { extractProjectScriptTemplateId } from '../../components/ProjectScriptBadge/index.js';
import { calculateCompletedSteps } from '../../components/TabPipelineTracker/pipelineUtils.js';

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

      {/* 2. Unified Single-Row Filter & Sorting Bar */}
      <div className="bg-studio-900 border border-studio-800 p-3 rounded-2xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 select-none">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm theo tên hoặc mã slug..."
            className="w-full bg-studio-950 border border-studio-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center bg-studio-950 p-1 rounded-xl border border-studio-800/80 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'in_progress', label: 'Đang làm' },
              { id: 'completed', label: 'Hoàn thành' },
              { id: 'new', label: 'Mới' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                filterStatus === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Project Type Filter Select (With Uniform Count Badges) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={filterProjectType}
            onChange={(e) => setFilterProjectType(e.target.value)}
            className="bg-studio-950 border border-studio-800 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="all">Tất cả loại ({projects.length})</option>
            {projectTypes.map((pt) => {
              const count = projects.filter((p) => {
                const tId =
                  typeof p.projectTypeId === 'object' && p.projectTypeId
                    ? p.projectTypeId._id || p.projectTypeId.code
                    : p.projectTypeId;
                return tId === pt._id || tId === pt.code;
              }).length;

              return (
                <option key={pt._id} value={pt._id}>
                  {pt.name} ({count})
                </option>
              );
            })}
          </select>
        </div>

        {/* Project Label Filter Select */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Tag className="w-3.5 h-3.5 text-amber-400" />
          <select
            value={filterProjectLabel}
            onChange={(e) => setFilterProjectLabel(e.target.value)}
            className="bg-studio-950 border border-studio-800 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="all">Tất cả label ({projects.length})</option>
            <option value="unlabeled">
              Chưa gắn label (
              {projects.filter((p) => extractProjectLabelIds(p.labelIds).length === 0).length})
            </option>
            {projectLabels.map((lbl) => {
              const count = projects.filter((p) =>
                extractProjectLabelIds(p.labelIds).includes(lbl._id)
              ).length;
              return (
                <option key={lbl._id} value={lbl._id}>
                  {lbl.name} ({count})
                </option>
              );
            })}
          </select>
        </div>

        {/* Project Script Template Filter Select */}
        <div className="flex items-center gap-1.5 shrink-0">
          <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
          <select
            value={filterScriptTemplate}
            onChange={(e) => setFilterScriptTemplate(e.target.value)}
            className="bg-studio-950 border border-studio-800 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer max-w-[180px]"
          >
            <option value="all">Tất cả kịch bản ({projects.length})</option>
            <option value="unassigned">
              Chưa chọn kịch bản (
              {projects.filter((p) => !extractProjectScriptTemplateId(p.scriptPromptTemplateId)).length})
            </option>
            {scriptTemplates.map((tpl) => {
              const count = projects.filter(
                (p) => extractProjectScriptTemplateId(p.scriptPromptTemplateId) === tpl._id
              ).length;
              return (
                <option key={tpl._id} value={tpl._id}>
                  {tpl.title} ({count})
                </option>
              );
            })}
          </select>
        </div>

        {/* Sort Dropdown */}
        <div className="flex items-center gap-1.5 shrink-0">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as any)}
            className="bg-studio-950 border border-studio-800 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
            <option value="progress">Tiến độ cao nhất</option>
            <option value="name">Tên A-Z</option>
          </select>
        </div>
      </div>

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
        <div className="grid gap-5 grid-cols-[repeat(auto-fill,minmax(340px,1fr))] items-stretch">
          {filteredProjects.map((proj) => (
            <ProjectCard
              key={proj._id}
              project={proj}
              projectLabels={projectLabels}
              scriptTemplates={scriptTemplates}
              isSyncing={syncingProjectId === proj._id}
              onOpenDetail={onOpenDetail}
              onQuickSync={onQuickSync}
              onOpenFolder={onOpenFolder}
              onDelete={onDeleteProject}
              onUpdateLabels={onUpdateProjectLabels}
              onUpdateScriptTemplate={onUpdateProjectScriptTemplate}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ProjectListView;
