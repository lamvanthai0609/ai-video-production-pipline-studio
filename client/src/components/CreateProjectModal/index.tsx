import React, { useState, useEffect } from 'react';
import { X, FolderPlus, Sparkles, Layers, Info, Check } from 'lucide-react';
import {
  useCreateProjectMutation,
  useProjectTypesQuery,
} from '../../lib/hook/queries/index.js';
import { ProjectTypeBadge } from '../ProjectTypeBadge/index.js';

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (projectId: string) => void;
  onOpenTypeManager?: () => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onOpenTypeManager,
}) => {
  const [title, setTitle] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [selectedTypeId, setSelectedTypeId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const { data: projectTypes = [] } = useProjectTypesQuery();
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
      });

      setTitle('');
      setCustomSlug('');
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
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
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {projectTypes.map((pt) => {
                const isSelected = pt._id === selectedTypeId;
                return (
                  <div
                    key={pt._id}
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
