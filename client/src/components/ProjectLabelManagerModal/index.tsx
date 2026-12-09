import React, { useState } from 'react';
import {
  X,
  Tag,
  Plus,
  Edit2,
  Trash2,
  Check,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  useProjectLabelsQuery,
  useCreateProjectLabelMutation,
  useUpdateProjectLabelMutation,
  useDeleteProjectLabelMutation,
} from '../../lib/hook/queries/index.js';
import { IProjectLabel } from '../../lib/interface/index.js';
import { ProjectLabelBadge } from '../ProjectLabelBadge/index.js';

const PRESET_COLORS = [
  '#6366f1', // Indigo
  '#ec4899', // Pink
  '#f43f5e', // Rose
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#ef4444', // Red
  '#84cc16', // Lime
];

interface ProjectLabelManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProjectLabelManagerModal: React.FC<ProjectLabelManagerModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { data: labels = [], isLoading } = useProjectLabelsQuery();
  const createLabelMutation = useCreateProjectLabelMutation();
  const updateLabelMutation = useUpdateProjectLabelMutation();
  const deleteLabelMutation = useDeleteProjectLabelMutation();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setColor(PRESET_COLORS[0]);
    setErrorMessage(null);
  };

  const handleStartEdit = (label: IProjectLabel) => {
    setEditingId(label._id);
    setName(label.name);
    setColor(label.color || PRESET_COLORS[0]);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!name.trim()) {
      setErrorMessage('Vui lòng nhập tên label (ví dụ: Kênh A, Kênh B).');
      return;
    }

    try {
      if (editingId) {
        await updateLabelMutation.mutateAsync({
          id: editingId,
          data: { name: name.trim(), color },
        });
        setSuccessMessage('Đã cập nhật label thành công!');
      } else {
        await createLabelMutation.mutateAsync({
          name: name.trim(),
          color,
        });
        setSuccessMessage('Đã thêm label mới thành công!');
      }
      resetForm();
      setTimeout(() => setSuccessMessage(null), 2000);
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || 'Có lỗi xảy ra khi lưu label.');
    }
  };

  const handleDelete = async (label: IProjectLabel) => {
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa label "${label.name}" không? Label sẽ tự động được gỡ khỏi các dự án đang gắn.`
      )
    ) {
      return;
    }

    try {
      setErrorMessage(null);
      await deleteLabelMutation.mutateAsync(label._id);
      if (editingId === label._id) {
        resetForm();
      }
      setSuccessMessage('Đã xóa label thành công.');
      setTimeout(() => setSuccessMessage(null), 2000);
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || 'Không thể xóa label.');
    }
  };

  if (!isOpen) return null;

  const isSaving = createLabelMutation.isPending || updateLabelMutation.isPending;

  return (
    <div className="fixed inset-0 !mt-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-studio-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Quản Lý Label (Kênh)</h2>
              <p className="text-xs text-slate-400">
                Tạo nhãn và chọn màu để phân biệt video theo từng kênh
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMessage && (
            <div className="p-3 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Create / Edit Form */}
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-studio-950/70 border border-studio-800 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                {editingId ? 'Chỉnh sửa Label' : 'Thêm Label mới'}
              </span>
              {name.trim() && (
                <ProjectLabelBadge
                  label={{ _id: 'preview', name: name.trim(), color }}
                />
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nhập tên kênh / label (vd: Kênh A, Kênh Shorts...)"
                className="flex-1 px-3 py-2 rounded-xl bg-studio-900 border border-studio-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <div className="flex items-center gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-750 text-slate-300 text-xs font-medium transition-colors"
                  >
                    Hủy sửa
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 shrink-0"
                >
                  {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{editingId ? 'Lưu lại' : 'Thêm Label'}</span>
                </button>
              </div>
            </div>

            {/* Color Picker */}
            <div className="flex items-center flex-wrap gap-2 pt-1">
              <span className="text-[11px] text-slate-400 mr-1">Chọn màu:</span>
              {PRESET_COLORS.map((preset) => {
                const isSelected = color.toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    style={{ backgroundColor: preset }}
                    title={preset}
                    className={`w-6 h-6 rounded-full transition-transform flex items-center justify-center ${
                      isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-studio-950 scale-110' : 'hover:scale-105'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3 text-white drop-shadow" />}
                  </button>
                );
              })}

              <label
                className="ml-1 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-studio-900 border border-studio-800 text-[11px] text-slate-300 cursor-pointer hover:border-studio-700"
                title="Chọn màu tùy chỉnh"
              >
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
                <span className="font-mono uppercase">{color}</span>
              </label>
            </div>
          </form>

          {/* Existing Labels List */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">
              Danh sách Label ({labels.length})
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Đang tải danh sách label...
              </div>
            ) : labels.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-studio-800 rounded-xl">
                Chưa có label nào. Hãy tạo label đầu tiên ở trên!
              </div>
            ) : (
              <div className="space-y-2">
                {labels.map((label) => (
                  <div
                    key={label._id}
                    className="flex items-center justify-between p-3 rounded-xl bg-studio-950/50 border border-studio-800 hover:border-studio-700 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProjectLabelBadge label={label} size="md" />
                      <span className="text-[11px] font-mono text-slate-500 uppercase">
                        {label.color}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(label)}
                        title="Sửa label"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(label)}
                        disabled={deleteLabelMutation.isPending}
                        title="Xóa label"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-studio-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-750 text-slate-200 text-xs font-semibold transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
