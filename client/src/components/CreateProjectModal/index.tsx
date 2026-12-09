import React, { useState, useEffect } from 'react';
import { X, FolderPlus, Sparkles, Layers, Info, Check, Tag, FileCode2 } from 'lucide-react';
import {
  useCreateProjectMutation,
  useProjectTypesQuery,
  useProjectLabelsQuery,
  usePromptsQuery,
} from '../../lib/hook/queries/index.js';
import { ProjectTypeBadge } from '../ProjectTypeBadge/index.js';

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (projectId: string) => void;
  onOpenTypeManager?: () => void;
  onOpenLabelManager?: () => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onOpenTypeManager,
  onOpenLabelManager,
}) => {
  const [title, setTitle] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [selectedTypeId, setSelectedTypeId] = useState<string>('');
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [selectedScriptTemplateId, setSelectedScriptTemplateId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const { data: projectTypes = [] } = useProjectTypesQuery();
  const { data: projectLabels = [] } = useProjectLabelsQuery();
  const { data: scriptTemplates = [] } = usePromptsQuery('SCRIPT');
  const createProjectMutation = useCreateProjectMutation();

  // Set default project type
  useEffect(() => {
    if (projectTypes.length > 0 && !selectedTypeId) {
      const defaultType =
        projectTypes.find((pt) => pt.isDefault && pt.code === 'ai_stickman') ||
        projectTypes.find((pt) => pt.isDefault) ||
        projectTypes[0];
      if (defaultType) {
        setSelectedTypeId(defaultType._id);
      }
    }
  }, [projectTypes, selectedTypeId]);

  const selectedType = projectTypes.find((pt) => pt._id === selectedTypeId);

  const toggleLabel = (labelId: string) => {
    setSelectedLabelIds((prev) =>
      prev.includes(labelId) ? prev.filter((id) => id !== labelId) : [...prev, labelId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tên dự án');
      return;
    }

    try {
      setError(null);
      const res = await createProjectMutation.mutateAsync({
        title: title.trim(),
        customSlug: customSlug.trim() || undefined,
        projectTypeId: selectedTypeId || undefined,
        labelIds: selectedLabelIds.length > 0 ? selectedLabelIds : undefined,
        scriptPromptTemplateId: selectedScriptTemplateId || null,
      });

      setTitle('');
      setCustomSlug('');
      setSelectedLabelIds([]);
      setSelectedScriptTemplateId('');
      onClose();
      if (onSuccess && res._id) {
        onSuccess(res._id);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Có lỗi xảy ra khi tạo dự án');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 !mt-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-studio-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <FolderPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Khởi Tạo Dự Án Mới</h2>
              <p className="text-xs text-slate-400">
                Tạo thư mục làm việc và thiết lập quy trình sản xuất theo loại dự án
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Tên dự án video <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              data-testid="create-project-title-input"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Lịch sử loài kiến, Sự thật về hố đen..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-studio-950 border border-studio-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          {/* Project Type Selection */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Loại dự án & Quy trình các bước <span className="text-rose-400">*</span>
              </label>
              {onOpenTypeManager && (
                <button
                  type="button"
                  onClick={onOpenTypeManager}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1"
                >
                  <Layers className="w-3 h-3" />
                  <span>Quản lý loại</span>
                </button>
              )}
            </div>

            <div data-testid="create-project-type-list" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {projectTypes.map((pt) => {
                const isSelected = pt._id === selectedTypeId;
                return (
                  <div
                    key={pt._id}
                    data-testid={`create-project-type-${pt.code || pt._id}`}
                    onClick={() => setSelectedTypeId(pt._id)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-indigo-950/30 border-indigo-500 text-white shadow-sm'
                        : 'bg-studio-950/40 border-studio-800 text-slate-400 hover:border-studio-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white truncate">{pt.name}</span>
                      {isSelected && <Check className="w-4 h-4 text-indigo-400 shrink-0" />}
                    </div>
                    <span className="text-[11px] text-indigo-400/90 font-mono block">
                      {pt.steps?.length || 0} bước
                    </span>
                    {pt.description && (
                      <p className="text-[10px] text-slate-400 line-clamp-2 mt-1">
                        {pt.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Labels (Multi-select) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Label / Kênh (Tùy chọn)
              </label>
              {onOpenLabelManager && (
                <button
                  type="button"
                  onClick={onOpenLabelManager}
                  className="text-[11px] text-amber-400 hover:text-amber-300 font-medium flex items-center gap-1"
                >
                  <Tag className="w-3 h-3" />
                  <span>Quản lý label</span>
                </button>
              )}
            </div>

            {projectLabels.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic">
                Chưa có label nào. Bạn có thể tạo label trong mục Quản lý label.
              </p>
            ) : (
              <div data-testid="create-project-label-list" className="flex flex-wrap gap-1.5">
                {projectLabels.map((label) => {
                  const isSelected = selectedLabelIds.includes(label._id);
                  const color = label.color || '#6366f1';
                  return (
                    <button
                      key={label._id}
                      type="button"
                      data-testid={`create-project-label-${label._id}`}
                      data-label-name={label.name}
                      onClick={() => toggleLabel(label._id)}
                      style={
                        isSelected
                          ? {
                              backgroundColor: `${color}26`,
                              borderColor: color,
                              color,
                            }
                          : undefined
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${
                        isSelected
                          ? 'shadow-sm'
                          : 'bg-studio-950/60 border-studio-800 text-slate-400 hover:border-studio-700 hover:text-slate-200'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: color }}
                        className="w-2 h-2 rounded-full shrink-0"
                      />
                      <span>{label.name}</span>
                      {isSelected && <Check className="w-3 h-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Script Template (Single-select) */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1.5">
              <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Kịch bản mẫu (Tùy chọn)</span>
            </label>
            <select
              data-testid="create-project-script-select"
              value={selectedScriptTemplateId}
              onChange={(e) => setSelectedScriptTemplateId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-studio-950 border border-studio-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
            >
              <option value="">-- Không chọn kịch bản --</option>
              {scriptTemplates.map((tpl) => (
                <option key={tpl._id} value={tpl._id}>
                  {tpl.title}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Mỗi dự án gắn tối đa 1 kịch bản từ Kho Prompt Mẫu. Bạn có thể chọn hoặc thay đổi sau.
            </p>
          </div>

          {/* Custom Slug */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Tên thư mục lưu trữ (Tùy chọn)
            </label>
            <input
              type="text"
              value={customSlug}
              onChange={(e) => setCustomSlug(e.target.value)}
              placeholder="Để trống sẽ tự sinh từ tên dự án (vd: lich-su-loai-kien)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-studio-950 border border-studio-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono transition-colors"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-studio-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-750 text-slate-300 text-xs font-medium transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              data-testid="create-project-submit-btn"
              disabled={createProjectMutation.isPending}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all disabled:opacity-50"
            >
              <FolderPlus className="w-4 h-4" />
              <span>{createProjectMutation.isPending ? 'Đang tạo...' : 'Tạo Dự Án'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
