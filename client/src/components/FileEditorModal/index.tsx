import React, { useState, useEffect } from 'react';
import {
  X,
  Save,
  FileText,
  CheckCircle2,
  RefreshCw,
  Wand2,
  Check,
} from 'lucide-react';
import {
  useProjectFileContentQuery,
  useSaveProjectFileContentMutation,
} from '../../lib/hook/queries/index.js';
import { cleanHtmlToScriptText } from '../../lib/utils/scriptCleaner.js';

interface FileEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  filename: string;
  title: string;
  onSaved?: () => void;
}

export const FileEditorModal: React.FC<FileEditorModalProps> = ({
  isOpen,
  onClose,
  projectId,
  filename,
  title,
  onSaved,
}) => {
  // 1. useState
  const [content, setContent] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [cleanNotice, setCleanNotice] = useState<string | null>(null);

  // 2. Query & Mutation hooks
  const { data: fileData, isLoading } = useProjectFileContentQuery(
    isOpen ? projectId : null,
    isOpen ? filename : null
  );
  const saveMutation = useSaveProjectFileContentMutation();

  // 3. useEffect to synchronize content from query
  useEffect(() => {
    if (fileData) {
      setContent(fileData.content);
    }
  }, [fileData]);

  const handleSave = async () => {
    try {
      await saveMutation.mutateAsync({
        projectId,
        filename,
        content,
      });
      setSavedNotice(true);
      onSaved?.();
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi lưu file');
    }
  };

  const handleCleanHtml = () => {
    if (!content.trim()) {
      alert('Vui lòng nhập hoặc dán nội dung kịch bản trước khi chuyển đổi.');
      return;
    }
    const result = cleanHtmlToScriptText(content);
    setContent(result.text);
    setCleanNotice(
      `Đã chuyển đổi ${result.paragraphCount} đoạn văn & phục hồi ${result.fixedWordsCount} từ kiểm duyệt!`
    );
    setTimeout(() => setCleanNotice(null), 4000);
  };

  if (!isOpen) return null;

  const isSaving = saveMutation.isPending;
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const charCount = content.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="font-semibold text-sm text-white">{title}</h3>
              <p className="text-xs text-slate-400 font-mono">{filename}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar Bar */}
        <div className="px-6 py-2.5 bg-studio-950/60 border-b border-studio-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCleanHtml}
              title="Loại bỏ thẻ html, bỏ data thẻ a/strong, chỉ giữ thẻ p và sửa từ c.h.ặ.t -> chặt"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-white border border-indigo-500/30 transition-all font-semibold shadow-sm"
            >
              <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>HTML → Text (Lọc Thẻ & Sửa Từ)</span>
            </button>

            {cleanNotice && (
              <span className="flex items-center gap-1 text-emerald-400 font-medium animate-in fade-in">
                <Check className="w-3.5 h-3.5" />
                <span>{cleanNotice}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-slate-400 font-mono text-xs">
            <span>Số từ: <strong className="text-slate-200">{wordCount}</strong></span>
            <span>•</span>
            <span>Ký tự: <strong className="text-slate-200">{charCount}</strong></span>
          </div>
        </div>

        {/* Editor Body */}
        <div className="flex-1 p-5 overflow-hidden flex flex-col">
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Đang tải nội dung file...</span>
            </div>
          ) : (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nhập hoặc dán nội dung kịch bản văn bản hoặc mã HTML vào đây..."
              className="flex-1 w-full bg-studio-950 border border-studio-800 rounded-xl p-4 text-xs text-slate-200 font-mono leading-relaxed focus:outline-none focus:border-indigo-500 resize-none selection:bg-indigo-600"
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-studio-800 bg-studio-900/60">
          <div className="text-xs text-slate-400">
            {savedNotice && (
              <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Đã lưu file thành công vào đĩa!</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
            >
              Đóng
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving || isLoading}
              className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 disabled:opacity-50 transition-all"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu File'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FileEditorModal;
