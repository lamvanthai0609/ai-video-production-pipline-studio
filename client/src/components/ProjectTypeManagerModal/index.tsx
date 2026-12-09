import React, { useState, useEffect } from 'react';
import {
  X,
  Layers,
  Plus,
  Edit2,
  Trash2,
  Check,
  ArrowUp,
  ArrowDown,
  Info,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  useProjectTypesQuery,
  useAvailablePipelineStepsQuery,
  useCreateProjectTypeMutation,
  useUpdateProjectTypeMutation,
  useDeleteProjectTypeMutation,
} from '../../lib/hook/queries/index.js';
import { IProjectType, IProjectStepConfig } from '../../lib/interface/index.js';
import { ProjectTypeBadge } from '../ProjectTypeBadge/index.js';

interface ProjectTypeManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProjectTypeManagerModal: React.FC<ProjectTypeManagerModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { data: projectTypes = [], isLoading: isLoadingTypes } = useProjectTypesQuery();
  const { data: availableSteps = [] } = useAvailablePipelineStepsQuery();

  const createTypeMutation = useCreateProjectTypeMutation();
  const updateTypeMutation = useUpdateProjectTypeMutation();
  const deleteTypeMutation = useDeleteProjectTypeMutation();

  // Mode: 'list' | 'create' | 'edit'
  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [selectedSteps, setSelectedSteps] = useState<IProjectStepConfig[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Reset form
  const resetForm = () => {
    setName('');
    setCode('');
    setDescription('');
    setSelectedSteps(availableSteps.map((s, idx) => ({ ...s, order: idx + 1 })));
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleStartCreate = () => {
    resetForm();
    if (availableSteps.length > 0) {
      // Default select script + audio + finalVideo for convenience
      setSelectedSteps(
        availableSteps
          .filter((s) => ['step1_script', 'step2_audio', 'step7_finalVideo'].includes(s.key))
          .map((s, idx) => ({ ...s, order: idx + 1 }))
      );
    }
    setMode('create');
  };

  const handleStartEdit = (pt: IProjectType) => {
    setEditingId(pt._id);
    setName(pt.name);
    setCode(pt.code);
    setDescription(pt.description || '');
    setSelectedSteps([...pt.steps]);
    setErrorMessage(null);
    setSuccessMessage(null);
    setMode('edit');
  };

  const handleToggleStep = (step: IProjectStepConfig) => {
    const exists = selectedSteps.some((s) => s.key === step.key);
    if (exists) {
      if (selectedSteps.length <= 1) {
        setErrorMessage('Loại dự án phải có ít nhất 1 bước sản xuất.');
        return;
      }
      setSelectedSteps((prev) =>
        prev.filter((s) => s.key !== step.key).map((s, idx) => ({ ...s, order: idx + 1 }))
      );
    } else {
      setSelectedSteps((prev) => [
        ...prev,
        { ...step, order: prev.length + 1 },
      ]);
    }
  };

  const handleMoveStep = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= selectedSteps.length) return;

    const updated = [...selectedSteps];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;

    setSelectedSteps(updated.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!name.trim()) {
      setErrorMessage('Vui lòng nhập tên loại dự án.');
      return;
    }
    if (selectedSteps.length === 0) {
      setErrorMessage('Vui lòng chọn ít nhất 1 bước cho quy trình.');
      return;
    }

    try {
      if (mode === 'create') {
        await createTypeMutation.mutateAsync({
          name: name.trim(),
          code: code.trim() || undefined,
          description: description.trim(),
          steps: selectedSteps,
        });
        setSuccessMessage('Đã thêm loại dự án mới thành công!');
      } else if (mode === 'edit' && editingId) {
        await updateTypeMutation.mutateAsync({
          id: editingId,
          data: {
            name: name.trim(),
            description: description.trim(),
            steps: selectedSteps,
          },
        });
        setSuccessMessage('Đã cập nhật loại dự án thành công!');
      }

      setTimeout(() => {
        setMode('list');
        resetForm();
      }, 700);
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || 'Có lỗi xảy ra khi lưu loại dự án.');
    }
  };

  const handleDelete = async (id: string, isDefault?: boolean) => {
    if (isDefault) {
      alert('Không thể xóa loại dự án mặc định của hệ thống.');
      return;
    }
    if (!window.confirm('Bạn có chắc chắn muốn xóa loại dự án này không?')) {
      return;
    }

    try {
      await deleteTypeMutation.mutateAsync(id);
      setSuccessMessage('Đã xóa loại dự án thành công.');
      setTimeout(() => setSuccessMessage(null), 2000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Không thể xóa loại dự án');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 !mt-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-studio-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Quản Lý Loại Dự Án</h2>
              <p className="text-xs text-slate-400">
                Tùy biến cấu hình quy trình các bước sản xuất video cho từng loại dự án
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

        {/* Notices */}
        {errorMessage && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
        {successMessage && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {mode === 'list' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">
                  Danh sách loại dự án ({projectTypes.length})
                </span>
                <button
                  onClick={handleStartCreate}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/25 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm loại dự án mới</span>
                </button>
              </div>

              {isLoadingTypes ? (
                <div className="py-8 text-center text-xs text-slate-400">Đang tải dữ liệu...</div>
              ) : (
                <div className="space-y-3">
                  {projectTypes.map((pt) => (
                    <div
                      key={pt._id}
                      className="p-4 rounded-xl bg-studio-850 border border-studio-800 hover:border-studio-700/80 transition-all flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <ProjectTypeBadge projectType={pt} />
                          {pt.isDefault && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/20">
                              <ShieldCheck className="w-3 h-3" />
                              Mặc định hệ thống
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-slate-500">[{pt.code}]</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleStartEdit(pt)}
                            title="Chỉnh sửa cấu hình bước"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {!pt.isDefault && (
                            <button
                              onClick={() => handleDelete(pt._id, pt.isDefault)}
                              title="Xóa loại dự án"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {pt.description && (
                        <p className="text-xs text-slate-300 leading-relaxed">{pt.description}</p>
                      )}

                      {/* Steps Badges */}
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                          Quy trình {pt.steps?.length || 0} bước:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {pt.steps?.map((st, sIdx) => (
                            <div
                              key={st.key}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-studio-900 border border-studio-800 text-[11px] text-slate-300"
                            >
                              <span className="text-[9px] font-bold text-indigo-400 font-mono">
                                #{sIdx + 1}
                              </span>
                              <span>{st.name}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* CREATE / EDIT FORM */
            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-studio-800">
                <h3 className="text-sm font-bold text-white">
                  {mode === 'create' ? 'Tạo Loại Dự Án Mới' : 'Chỉnh Sửa Loại Dự Án'}
                </h3>
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Quay lại danh sách
                </button>
              </div>

              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Tên loại dự án <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: AI video người que, Audio video ngắn..."
                  className="w-full px-3.5 py-2 rounded-xl bg-studio-950 border border-studio-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>

              {/* Code */}
              {mode === 'create' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Mã code định danh (Tùy chọn, tự sinh từ tên nếu để trống)
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Ví dụ: ai_stickman, audio_video..."
                    className="w-full px-3.5 py-2 rounded-xl bg-studio-950 border border-studio-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono transition-colors"
                  />
                </div>
              )}

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Mô tả quy trình
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả mục đích và đặc điểm của loại dự án này..."
                  className="w-full px-3.5 py-2 rounded-xl bg-studio-950 border border-studio-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors resize-none"
                />
              </div>

              {/* Steps Configuration */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-300">
                    Cấu hình & Thứ tự các bước ({selectedSteps.length} bước đã chọn)
                  </label>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Info className="w-3 h-3 text-slate-400" />
                    Bấm mũi tên để đổi thứ tự
                  </span>
                </div>

                {/* Selected Steps in Order */}
                <div className="space-y-2 mb-4 bg-studio-950/60 p-3 rounded-xl border border-studio-800">
                  <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider block">
                    Quy trình thực thi theo thứ tự:
                  </span>
                  {selectedSteps.map((step, idx) => (
                    <div
                      key={step.key}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-studio-850 border border-studio-800 text-xs text-white"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-md bg-indigo-600/20 text-indigo-400 font-bold font-mono text-[11px] flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="font-semibold">{step.name}</span>
                        {step.fileName && (
                          <span className="text-[10px] text-slate-400 font-mono">
                            ({step.fileName})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveStep(idx, 'up')}
                          className="p-1 rounded hover:bg-studio-800 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                          title="Lên trên"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedSteps.length - 1}
                          onClick={() => handleMoveStep(idx, 'down')}
                          className="p-1 rounded hover:bg-studio-800 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                          title="Xuống dưới"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStep(step)}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 ml-1"
                          title="Bỏ bước này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pool of available steps to add */}
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                    Các bước có sẵn trong studio (Bấm để bật / tắt):
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {availableSteps.map((st) => {
                      const isSelected = selectedSteps.some((s) => s.key === st.key);
                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => handleToggleStep(st)}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                            isSelected
                              ? 'bg-indigo-950/30 border-indigo-500/40 text-slate-100'
                              : 'bg-studio-950/40 border-studio-800/60 text-slate-400 hover:border-studio-700'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'border border-slate-600 bg-studio-900'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <div className="overflow-hidden">
                            <span className="text-xs font-semibold block truncate">{st.name}</span>
                            <span className="text-[10px] text-slate-400 block line-clamp-1">
                              {st.description}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Form Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-studio-800">
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-750 text-slate-300 text-xs font-medium transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createTypeMutation.isPending || updateTypeMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {mode === 'create' ? 'Tạo loại dự án' : 'Lưu thay đổi'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
