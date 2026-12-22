import React, { useState, useRef, useEffect } from 'react';
import {
  FolderOpen,
  RefreshCw,
  Trash2,
  ChevronRight,
  ChevronLeft,
  Calendar,
  MoreHorizontal,
  Play,
  CheckCircle2,
  FileCode2,
  Tag,
  Check,
  XCircle,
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
  viewMode?: 'grid' | 'list';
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
  viewMode = 'grid',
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
  const [menuSubView, setMenuSubView] = useState<'actions' | 'script' | 'label'>('actions');
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    if (!isMenuOpen) {
      setMenuSubView('actions');
      return;
    }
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

  const formattedDate = new Date(project.createdAt).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const toggleLabelInMenu = (labelId: string) => {
    if (selectedLabelIds.includes(labelId)) {
      onUpdateLabels(
        project._id,
        selectedLabelIds.filter((id) => id !== labelId)
      );
    } else {
      onUpdateLabels(project._id, [...selectedLabelIds, labelId]);
    }
  };

  const renderMoreMenu = (includePickers: boolean) => (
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
        <div
          className={`absolute right-0 top-full mt-1 rounded-xl bg-studio-950 border border-studio-800 shadow-2xl py-1 z-30 animate-in fade-in zoom-in-95 ${
            menuSubView === 'actions' ? 'w-48' : 'w-60 p-1.5'
          }`}
        >
          {menuSubView === 'actions' && (
            <>
              {includePickers && (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuSubView('script')}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-studio-850 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Gán / sửa kịch bản</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setMenuSubView('label')}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-studio-850 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Tag className="w-3.5 h-3.5 text-amber-400" />
                      <span>Gán / sửa label</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </button>

                  <div className="my-1 border-t border-studio-800/80" />
                </>
              )}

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
            </>
          )}

          {menuSubView === 'script' && (
            <div>
              <button
                type="button"
                onClick={() => setMenuSubView('actions')}
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-white border-b border-studio-800/80 mb-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Chọn kịch bản</span>
              </button>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateScriptTemplate(project._id, null);
                    setIsMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                    !selectedScriptTemplateId
                      ? 'bg-studio-800 text-slate-100 font-medium'
                      : 'text-slate-400 hover:bg-studio-850 hover:text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <XCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate italic">Không chọn kịch bản</span>
                  </span>
                  {!selectedScriptTemplateId && <Check className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
                </button>
                {scriptTemplates.map((tpl) => {
                  const isSelected = selectedScriptTemplateId === tpl._id;
                  return (
                    <button
                      key={tpl._id}
                      type="button"
                      onClick={() => {
                        onUpdateScriptTemplate(project._id, tpl._id);
                        setIsMenuOpen(false);
                      }}
                      title={tpl.title}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/15 text-emerald-300 font-medium'
                          : 'text-slate-300 hover:bg-studio-850 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate text-left">{tpl.title}</span>
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {menuSubView === 'label' && (
            <div>
              <button
                type="button"
                onClick={() => setMenuSubView('actions')}
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-white border-b border-studio-800/80 mb-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Chọn label kênh</span>
              </button>
              {projectLabels.length === 0 ? (
                <div className="px-2 py-3 text-[11px] text-slate-500 text-center">
                  Chưa có label nào
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-0.5">
                  {projectLabels.map((lbl) => {
                    const isSelected = selectedLabelIds.includes(lbl._id);
                    return (
                      <button
                        key={lbl._id}
                        type="button"
                        onClick={() => toggleLabelInMenu(lbl._id)}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                          isSelected
                            ? 'bg-indigo-500/15 text-white'
                            : 'text-slate-300 hover:bg-studio-850'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{ backgroundColor: lbl.color }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{lbl.name}</span>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const actionControls = (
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

      {renderMoreMenu(false)}
    </div>
  );

  const stepperBar = (compact = false) => (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1 w-full">
      {configuredSteps.map((st, idx) => {
        const isDone = (project.steps as any)[st.key]?.completed;
        const isCurrent = idx === currentStepIndex;

        return (
          <div
            key={st.key}
            title={`Bước ${idx + 1}: ${st.name} (${
              isDone ? 'Đã hoàn thành' : isCurrent ? 'Đang thực hiện' : 'Chưa xong'
            })`}
            className={`${compact ? 'h-1' : 'h-2'} rounded-full transition-all duration-300 ${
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
  );

  if (viewMode === 'list') {
    return (
      <div
        onClick={() => onOpenDetail(project._id)}
        className="px-4 py-2.5 rounded-xl bg-studio-900 border border-studio-800 hover:border-indigo-500/50 hover:shadow-md hover:shadow-indigo-500/5 transition-all duration-200 cursor-pointer group flex items-center justify-between gap-4 relative select-none"
      >
        {/* Left: Compact 2-line layout (Title + Date & tags) */}
        <div className="min-w-0 flex-1 space-y-1">
          <h3
            className="font-semibold text-sm leading-snug text-white group-hover:text-indigo-400 transition-colors truncate"
            title={project.title}
          >
            {project.title}
          </h3>

          <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1">
            <span className="flex items-center gap-1 text-xs text-slate-400 shrink-0">
              <Calendar className="w-3 h-3 text-slate-500 shrink-0" />
              <span>{formattedDate}</span>
            </span>

            <div className="flex items-center flex-wrap gap-1.5 origin-left scale-90">
              <ProjectTypeBadge projectType={project.projectTypeId} showStepCount={false} />
              {resolvedScriptTemplate && (
                <ProjectScriptBadge template={resolvedScriptTemplate} />
              )}
              {resolvedLabels.map((lbl) => (
                <ProjectLabelBadge key={lbl._id} label={lbl} />
              ))}
            </div>
          </div>
        </div>

        {/* Right: Progress Text + 3-dot Menu */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-studio-950/70 border border-studio-800/80 text-xs"
            title={
              isAllCompleted
                ? `Hoàn thành (${total}/${total} bước)`
                : `Bước ${currentStepNumber}/${total}: ${currentStep?.name || 'Đang xử lý'}`
            }
          >
            <span className="font-semibold text-slate-300">
              {isAllCompleted ? 'Hoàn thành' : `Bước ${currentStepNumber}/${total}`}
            </span>
            <span className="text-slate-600">•</span>
            <span
              className={`font-mono font-bold ${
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

          <div onClick={(e) => e.stopPropagation()}>{renderMoreMenu(true)}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => onOpenDetail(project._id)}
      className="p-4 rounded-2xl bg-studio-900 border border-studio-800 hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-500/5 transition-all duration-200 cursor-pointer group flex flex-col h-full relative select-none"
    >
      {/* Top Header: Badge & Label/Script Pickers + ⋯ Menu */}
      <div className="flex items-start justify-between gap-2 mb-2">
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
        {actionControls}
      </div>

      {/* Main Body */}
      <div className="flex-1 flex flex-col">
        {/* Title: 2 lines with fixed min-height for uniform card alignment */}
        <h3
          className="font-bold text-base text-white group-hover:text-indigo-400 transition-colors line-clamp-2 min-h-[2.75rem] leading-snug mb-1.5"
          title={project.title}
        >
          {project.title}
        </h3>

        {/* Meta Row: Created Date & Slug on a single compact line */}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-3 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>{formattedDate}</span>
          </div>
          <p
            className="text-xs font-mono text-slate-500 truncate min-w-0 text-right"
            title={`Slug: ${project.slug}`}
          >
            {project.slug}
          </p>
        </div>
      </div>

      {/* Pinned Bottom Section: Stepper & CTA */}
      <div className="mt-auto pt-2.5 border-t border-studio-800/60 space-y-2">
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
        {stepperBar()}

        {/* Primary Call to Action Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail(project._id);
          }}
          className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl bg-studio-850 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all text-xs font-semibold group/btn border border-studio-800 hover:border-indigo-500 shadow-sm"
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
