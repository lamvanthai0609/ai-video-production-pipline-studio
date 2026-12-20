import React from 'react';
import {
  X,
  Filter,
  Tag,
  FileCode2,
  ArrowUpDown,
  RotateCcw,
} from 'lucide-react';
import {
  IVideoProject,
  IProjectType,
  IProjectLabel,
  IPromptTemplate,
} from '../../../lib/interface/index.js';
import { extractProjectLabelIds } from '../../../components/ProjectLabelBadge/index.js';
import { extractProjectScriptTemplateId } from '../../../components/ProjectScriptBadge/index.js';

export type ProjectStatusFilter = 'all' | 'in_progress' | 'completed' | 'new';
export type ProjectSortOption = 'newest' | 'oldest' | 'name' | 'progress';

interface ProjectFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: IVideoProject[];
  projectTypes: IProjectType[];
  projectLabels: IProjectLabel[];
  scriptTemplates: IPromptTemplate[];
  filterStatus: ProjectStatusFilter;
  setFilterStatus: (s: ProjectStatusFilter) => void;
  filterProjectType: string;
  setFilterProjectType: (t: string) => void;
  filterProjectLabel: string;
  setFilterProjectLabel: (l: string) => void;
  filterScriptTemplate: string;
  setFilterScriptTemplate: (s: string) => void;
  sortOption: ProjectSortOption;
  setSortOption: (opt: ProjectSortOption) => void;
  onResetFilters: () => void;
  activeFilterCount: number;
}

const STATUS_OPTIONS: ReadonlyArray<{ id: ProjectStatusFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'in_progress', label: 'Đang làm' },
  { id: 'completed', label: 'Hoàn thành' },
  { id: 'new', label: 'Mới' },
];

export const ProjectFilterModal: React.FC<ProjectFilterModalProps> = ({
  isOpen,
  onClose,
  projects,
  projectTypes,
  projectLabels,
  scriptTemplates,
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
  onResetFilters,
  activeFilterCount,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-studio-900 border border-studio-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-studio-800 bg-studio-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Filter className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Bộ Lọc & Sắp Xếp</h2>
              <p className="text-[11px] text-slate-400">
                Lọc danh sách dự án theo trạng thái, loại, label và kịch bản
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Status Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 block">
              Trạng thái dự án
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-studio-950 p-1.5 rounded-xl border border-studio-800">
              {STATUS_OPTIONS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    filterStatus === tab.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-studio-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Project Type Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-indigo-400" />
              <span>Loại dự án</span>
            </label>
            <select
              value={filterProjectType}
              onChange={(e) => setFilterProjectType(e.target.value)}
              className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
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

          {/* Project Label Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-amber-400" />
              <span>Label kênh</span>
            </label>
            <select
              value={filterProjectLabel}
              onChange={(e) => setFilterProjectLabel(e.target.value)}
              className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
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

          {/* Script Template Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Mẫu kịch bản</span>
            </label>
            <select
              value={filterScriptTemplate}
              onChange={(e) => setFilterScriptTemplate(e.target.value)}
              className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="all">Tất cả kịch bản ({projects.length})</option>
              <option value="unassigned">
                Chưa chọn kịch bản (
                {
                  projects.filter(
                    (p) => !extractProjectScriptTemplateId(p.scriptPromptTemplateId)
                  ).length
                }
                )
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

          {/* Sort Option */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-sky-400" />
              <span>Sắp xếp theo</span>
            </label>
            <select
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as ProjectSortOption)}
              className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
              <option value="progress">Tiến độ cao nhất</option>
              <option value="name">Tên A-Z</option>
            </select>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-studio-800 bg-studio-950/60">
          <button
            type="button"
            onClick={onResetFilters}
            disabled={activeFilterCount === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-studio-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại mặc định</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            Áp dụng
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProjectFilterModal;
