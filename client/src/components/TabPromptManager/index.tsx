import React, { useState, useRef, useMemo, useCallback } from 'react';
import {
  FileCode2,
  Plus,
  Copy,
  Trash2,
  Edit3,
  Search,
  Sparkles,
  Check,
  Code2,
  RefreshCw,
} from 'lucide-react';
import { IPromptTemplate, PromptCategory } from '../../lib/interface/index.js';
import {
  usePromptsQuery,
  useCreatePromptMutation,
  useUpdatePromptMutation,
  useDeletePromptMutation,
  useDuplicatePromptMutation,
} from '../../lib/hook/queries/index.js';

export const TabPromptManager: React.FC = () => {
  // 1. useRef
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 2. useState
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingPrompt, setEditingPrompt] = useState<IPromptTemplate | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Form states
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<PromptCategory>('GENERAL');
  const [formContent, setFormContent] = useState('');

  // 3. Query & Mutation hooks
  const activeCategory = selectedCategory === 'ALL' ? undefined : selectedCategory;
  const { data: prompts = [], isLoading } = usePromptsQuery(activeCategory);

  const createPromptMutation = useCreatePromptMutation();
  const updatePromptMutation = useUpdatePromptMutation();
  const deletePromptMutation = useDeletePromptMutation();
  const duplicatePromptMutation = useDuplicatePromptMutation();

  // 4. useMemo
  const filteredPrompts = useMemo(() => {
    return prompts.filter((p) => {
      const matchSearch =
        p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.content.toLowerCase().includes(searchQuery.toLowerCase());
      return matchSearch;
    });
  }, [prompts, searchQuery]);

  // 5. useCallback / Handlers
  const handleOpenCreate = useCallback(() => {
    setEditingPrompt(null);
    setFormTitle('');
    setFormCategory('GENERAL');
    setFormContent('');
    setIsModalOpen(true);
  }, []);

  const handleOpenEdit = useCallback((prompt: IPromptTemplate) => {
    setEditingPrompt(prompt);
    setFormTitle(prompt.title);
    setFormCategory(prompt.category);
    setFormContent(prompt.content);
    setIsModalOpen(true);
  }, []);

  const handleSavePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formContent.trim()) return;

    try {
      if (editingPrompt) {
        await updatePromptMutation.mutateAsync({
          id: editingPrompt._id,
          data: {
            title: formTitle.trim(),
            category: formCategory,
            content: formContent,
          },
        });
      } else {
        await createPromptMutation.mutateAsync({
          title: formTitle.trim(),
          category: formCategory,
          content: formContent,
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      console.error('Error saving prompt:', err);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await duplicatePromptMutation.mutateAsync(id);
    } catch (err) {
      console.error('Error duplicating prompt:', err);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa prompt "${title}"?`)) return;
    try {
      await deletePromptMutation.mutateAsync(id);
    } catch (err) {
      console.error('Error deleting prompt:', err);
    }
  };

  const handleCopyContent = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Insert variable pill at cursor position
  const insertVariable = (variable: string) => {
    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = formContent;
    const newText = text.substring(0, start) + variable + text.substring(end);
    setFormContent(newText);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + variable.length, start + variable.length);
    }, 50);
  };

  const isSaving = createPromptMutation.isPending || updatePromptMutation.isPending;

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-6">
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FileCode2 className="w-5 h-5 text-indigo-400" />
            <span>Kho Prompt Mẫu Chuẩn Hóa</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Quản lý các mẫu prompt kịch bản, prompt ảnh SRT với biến động tự động thay thế
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-all hover:scale-[1.02]"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo Prompt Mới</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 p-3 bg-studio-900 border border-studio-800 rounded-2xl">
        {/* Category pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          {[
            { id: 'ALL', label: 'Tất cả' },
            { id: 'SCRIPT', label: 'Kịch bản' },
            { id: 'IMAGE_PROMPT', label: 'Prompt Ảnh (SRT)' },
            { id: 'GENERAL', label: 'Chung' },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                selectedCategory === cat.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-studio-850 text-slate-400 hover:text-white hover:bg-studio-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm mẫu prompt..."
            className="w-full bg-studio-950 border border-studio-700/60 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Prompts Grid */}
      {isLoading ? (
        <div className="py-20 text-center text-slate-500 text-sm flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
          <span>Đang tải danh sách prompt...</span>
        </div>
      ) : filteredPrompts.length === 0 ? (
        <div className="py-20 text-center bg-studio-900/40 rounded-2xl border border-dashed border-studio-800">
          <Code2 className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Không tìm thấy prompt mẫu nào phù hợp.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPrompts.map((prompt) => (
            <div
              key={prompt._id}
              className="bg-studio-900 border border-studio-800 rounded-2xl p-5 hover:border-studio-700 transition-all flex flex-col justify-between group shadow-sm hover:shadow-xl"
            >
              <div>
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wider ${
                      prompt.category === 'SCRIPT'
                        ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                        : prompt.category === 'IMAGE_PROMPT'
                        ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    }`}
                  >
                    {prompt.category === 'SCRIPT'
                      ? 'Kịch bản'
                      : prompt.category === 'IMAGE_PROMPT'
                      ? 'Prompt Ảnh'
                      : 'Chung'}
                  </span>

                  {/* Actions */}
                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleCopyContent(prompt._id, prompt.content)}
                      title="Sao chép nội dung prompt"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800"
                    >
                      {copiedId === prompt._id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => handleDuplicate(prompt._id)}
                      disabled={duplicatePromptMutation.isPending}
                      title="Nhân bản prompt"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleOpenEdit(prompt)}
                      title="Chỉnh sửa"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(prompt._id, prompt.title)}
                      disabled={deletePromptMutation.isPending}
                      title="Xóa"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Title */}
                <h3 className="font-semibold text-sm text-slate-100 line-clamp-1 mb-2">
                  {prompt.title}
                </h3>

                {/* Content preview */}
                <p className="text-xs text-slate-400 line-clamp-4 font-mono bg-studio-950 p-3 rounded-xl border border-studio-800/80 leading-relaxed">
                  {prompt.content}
                </p>
              </div>

              {/* Card Footer */}
              <div className="mt-4 pt-3 border-t border-studio-800/60 flex items-center justify-between text-[11px] text-slate-500">
                <span>Cập nhật: {new Date(prompt.updatedAt).toLocaleDateString('vi-VN')}</span>
                <span className="font-mono text-indigo-400/80">
                  {prompt.content.includes('{{TITLE}}') && '{{TITLE}} '}
                  {prompt.content.includes('{{SRT_CONTENT}}') && '{{SRT}}'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800">
              <h3 className="font-semibold text-white text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                <span>{editingPrompt ? 'Chỉnh Sửa Prompt Mẫu' : 'Tạo Mới Prompt Mẫu'}</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePrompt} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Tiêu đề prompt
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ví dụ: Kịch bản Chuyên sâu Lịch sử..."
                  required
                  className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Phân loại (Category)
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as PromptCategory)}
                  className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="SCRIPT">Kịch bản (SCRIPT)</option>
                  <option value="IMAGE_PROMPT">Prompt Ảnh từ SRT (IMAGE_PROMPT)</option>
                  <option value="GENERAL">Chung (GENERAL)</option>
                </select>
              </div>

              {/* Clickable Variable Pills */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-300">
                    Nội dung prompt mẫu
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Bấm để chèn biến tại con trỏ:
                  </span>
                </div>

                <div className="flex items-center gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => insertVariable('{{TITLE}}')}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 text-xs font-mono font-semibold transition-colors flex items-center gap-1"
                  >
                    <span>+ &#123;&#123;TITLE&#125;&#125;</span>
                    <span className="text-[10px] text-slate-400 font-sans">(Tiêu đề chủ đề)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => insertVariable('{{SRT_CONTENT}}')}
                    className="px-2.5 py-1 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 border border-purple-500/30 text-xs font-mono font-semibold transition-colors flex items-center gap-1"
                  >
                    <span>+ &#123;&#123;SRT_CONTENT&#125;&#125;</span>
                    <span className="text-[10px] text-slate-400 font-sans">(Nội dung SRT)</span>
                  </button>
                </div>

                <textarea
                  ref={textareaRef}
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  rows={10}
                  placeholder="Nhập nội dung chỉ thị prompt cho Gemini..."
                  required
                  className="w-full bg-studio-950 border border-studio-700 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 disabled:opacity-50"
                >
                  {isSaving ? 'Đang lưu...' : editingPrompt ? 'Lưu Thay Đổi' : 'Tạo Mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
