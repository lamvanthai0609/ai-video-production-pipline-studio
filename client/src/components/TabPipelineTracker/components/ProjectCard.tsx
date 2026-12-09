import React, { useState, useRef, useEffect } from 'react';
import {
  FolderOpen,
  RefreshCw,
  Trash2,
  ChevronRight,
  Calendar,
  MoreHorizontal,
  Play,
  CheckCircle2,
} from 'lucide-react';
import { IVideoProject, IProjectLabel, IPromptTemplate } from '../../../lib/interface/index.js';
import { ProjectTypeBadge } from '../../ProjectTypeBadge/index.js';
import {
  ProjectLabelBadge,
  ProjectLabelPicker,
  resolveProjectLabels,
  extractProjectLabelIds,
} from '../../ProjectLabelBadge/index.js';
import {
  ProjectScriptBadge,
  ProjectScriptPicker,
  resolveProjectScriptTemplate,
  extractProjectScriptTemplateId,
} from '../../ProjectScriptBadge/index.js';
import {
  getProjectConfiguredSteps,
  calculateCompletedSteps,
} from '../pipelineUtils.js';

interface ProjectCardProps {
  project: IVideoProject;
  projectLabels: IProjectLabel[];
  scriptTemplates: IPromptTemplate[];
  isSyncing: boolean;
  onOpenDetail: (id: string) => void;
  onQuickSync: (e: React.MouseEvent, id: string) => void;
  onOpenFolder: (e: React.MouseEvent, folderPath: string) => void;
  onDelete: (e: React.MouseEvent, id: string, title: string) => void;
  onUpdateLabels: (projectId: string, labelIds: string[]) => void;
  onUpdateScriptTemplate: (projectId: string, scriptPromptTemplateId: string | null) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  projectLabels,
  scriptTemplates,
  isSyncing,
  onOpenDetail,
  onQuickSync,
  onOpenFolder,
  onDelete,
  onUpdateLabels,
  onUpdateScriptTemplate,
}) => {
  const { completed, total, percentage } = calculateCompletedSteps(project);
  const configuredSteps = getProjectConfiguredSteps(project);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  // Find the current active (first incomplete) step
  const currentStepIndex = configuredSteps.findIndex(
    (st) => !(project.steps as any)[st.key]?.completed
  );
  const isAllCompleted = completed === total && total > 0;
  const currentStep =
    currentStepIndex !== -1 ? configuredSteps[currentStepIndex] : null;
  const currentStepNumber =
    currentStepIndex !== -1 ? currentStepIndex + 1 : total;

  const resolvedLabels = resolveProjectLabels(project.labelIds, projectLabels);
  const selectedLabelIds = extractProjectLabelIds(project.labelIds);
  const resolvedScriptTemplate = resolveProjectScriptTemplate(
    project.scriptPromptTemplateId,
    scriptTemplates
  );
  const selectedScriptTemplateId = extractProjectScriptTemplateId(project.scriptPromptTemplateId);

  return (
    <div
      onClick={() => onOpenDetail(project._id)}
      className="p-5 rounded-2xl bg-studio-900 border border-studio-800 hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-500/5 transition-all duration-200 cursor-pointer group flex flex-col h-full relative select-none"
    >
      {/* Top Header: Badge & Label/Script Pickers + ⋯ Menu */}
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
          <ProjectTypeBadge projectType={project.projectTypeId} showStepCount={false} />
          {resolvedScriptTemplate && (
            <ProjectScriptBadge template={resolvedScriptTemplate} />
          )}
          {resolvedLabels.map((lbl) => (
            <ProjectLabelBadge key={lbl._id} label={lbl} />
          ))}
        </div>

        {/* Script Picker + Label Picker + ⋯ More Actions Menu */}
        <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <ProjectScriptPicker
            selectedId={selectedScriptTemplateId}
            allTemplates={scriptTemplates}
            onChange={(nextId) => onUpdateScriptTemplate(project._id, nextId)}
            buttonTitle="Gán / sửa kịch bản cho dự án"
          />

          <ProjectLabelPicker
            selectedIds={selectedLabelIds}
            allLabels={projectLabels}
            onChange={(nextIds) => onUpdateLabels(project._id, nextIds)}
            buttonTitle="Gán / sửa label kênh"
          />

          <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            title="Thao tác khác"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {isMenuOpen && (
            <div className="absolute right-0 top-full mt-1 w-44 rounded-xl bg-studio-950 border border-studio-800 shadow-2xl py-1 z-30 animate-in fade-in zoom-in-95">
              <button
                type="button"
                onClick={(e) => {
                  setIsMenuOpen(false);
                  onQuickSync(e, project._id);
                }}
                disabled={isSyncing}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-studio-850 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-400 ${
                    isSyncing ? 'animate-spin' : ''
                  }`}
                />
                <span>Quét lại thư mục đĩa</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  setIsMenuOpen(false);
                  onOpenFolder(e, project.folderPath);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-studio-850 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                <span>Mở trong Explorer</span>
              </button>

              <div className="my-1 border-t border-studio-800/80" />

              <button
                type="button"
                onClick={(e) => {
                  setIsMenuOpen(false);
                  onDelete(e, project._id, project.title);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa dự án</span>
              </button>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Main Body */}
      <div className="flex-1 flex flex-col">
        {/* Title: 2 lines with fixed min-height for uniform card alignment */}
        <h3
          className="font-bold text-base text-white group-hover:text-indigo-400 transition-colors line-clamp-2 min-h-[3rem] leading-snug mb-1"
          title={project.title}
        >
          {project.title}
        </h3>

        {/* Slug: single line muted text with ellipsis */}
        <p
          className="text-xs font-mono text-slate-500 truncate mb-2"
          title={`Slug: ${project.slug}`}
        >
          {project.slug}
        </p>

        {/* Created Date */}
        <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-4">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <span>
            {new Date(project.createdAt).toLocaleString('vi-VN', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
      </div>

      {/* Pinned Bottom Section: Stepper & CTA */}
      <div className="mt-auto pt-3.5 border-t border-studio-800/60 space-y-3">
        {/* Step Status Text & Percentage */}
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-300 truncate pr-2">
            {isAllCompleted
              ? `Hoàn thành (${total}/${total} bước)`
              : `Bước ${currentStepNumber}/${total}: ${currentStep?.name || 'Đang xử lý'}`}
          </span>
          <span
            className={`font-mono font-bold shrink-0 ${
              isAllCompleted
                ? 'text-emerald-400'
                : completed > 0
                ? 'text-indigo-400'
                : 'text-slate-500'
            }`}
          >
            {percentage}%
          </span>
        </div>

        {/* Segmented Stepper Bar */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1.5 w-full">
          {configuredSteps.map((st, idx) => {
            const isDone = (project.steps as any)[st.key]?.completed;
            const isCurrent = idx === currentStepIndex;

            return (
              <div
                key={st.key}
                title={`Bước ${idx + 1}: ${st.name} (${
                  isDone ? 'Đã hoàn thành' : isCurrent ? 'Đang thực hiện' : 'Chưa xong'
                })`}
                className={`h-2 rounded-full transition-all duration-300 ${
                  isDone
                    ? 'bg-emerald-500'
                    : isCurrent
                    ? 'bg-indigo-500 ring-2 ring-indigo-500/30'
                    : 'bg-studio-800'
                }`}
              />
            );
          })}
        </div>

        {/* Primary Call to Action Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail(project._id);
          }}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-studio-850 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all text-xs font-semibold group/btn border border-studio-800 hover:border-indigo-500 shadow-sm"
        >
          <div className="flex items-center gap-2 overflow-hidden">
            {isAllCompleted ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 group-hover/btn:text-white shrink-0" />
            ) : (
              <Play className="w-3.5 h-3.5 text-indigo-400 group-hover/btn:text-white shrink-0 fill-current" />
            )}
            <span className="truncate">
              {isAllCompleted
                ? 'Xem Video Thành Phẩm'
                : `Tiếp tục: ${currentStep?.name || 'Chi tiết'}`}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 group-hover/btn:text-white group-hover/btn:translate-x-0.5 transition-transform shrink-0" />
        </button>
      </div>
    </div>
  );
};

export default ProjectCard;
