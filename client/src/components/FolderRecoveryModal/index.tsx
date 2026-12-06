import React, { useState } from 'react';
import { X, Folder, AlertTriangle } from 'lucide-react';
import {
  useUpdateProjectFolderMutation,
  useRecreateProjectFolderMutation,
} from '../../lib/hook/queries/index.js';

interface FolderRecoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  currentPath: string;
  onUpdated?: () => void;
}

export const FolderRecoveryModal: React.FC<FolderRecoveryModalProps> = ({
  isOpen,
  onClose,
  projectId,
  currentPath,
  onUpdated,
}) => {
  // 1. useState
  const [newPath, setNewPath] = useState(currentPath);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 2. Query & Mutation hooks
  const updateFolderMutation = useUpdateProjectFolderMutation();
  const recreateFolderMutation = useRecreateProjectFolderMutation();

  if (!isOpen) return null;

  const handleUpdatePath = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim()) return;

    try {
      setErrorMsg(null);
      await updateFolderMutation.mutateAsync({
        id: projectId,
        newFolderPath: newPath.trim(),
      });
      onUpdated?.();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi cập nhật đường dẫn');
    }
  };

  const handleRecreateStructure = async () => {
    try {
      setErrorMsg(null);
      await recreateFolderMutation.mutateAsync(projectId);
      onUpdated?.();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi tạo lại thư mục');
    }
  };

  const isLoading = updateFolderMutation.isPending || recreateFolderMutation.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-studio-800">
          <div className="flex items-center gap-2 text-amber-400">
            <AlertTriangle className="w-5 h-5" />
            <h3 className="font-semibold text-sm text-white">Khôi Phục Đường Dẫn Thư Mục Dự Án</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs text-rose-400">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleUpdatePath} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Đường dẫn thư mục vật lý hiện tại
            </label>
            <div className="relative">
              <Folder className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                required
                className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Nếu bạn đã di chuyển hoặc đổi tên thư mục trên ổ cứng, hãy điền đường dẫn mới tại đây.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleRecreateStructure}
              disabled={isLoading}
              className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-medium bg-studio-800 hover:bg-studio-700 text-slate-200 transition-colors disabled:opacity-50"
            >
              Tự Động Tạo Lại Thư Mục
            </button>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isLoading || !newPath.trim()}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50"
              >
                {isLoading ? 'Đang cập nhật...' : 'Cập Nhật Đường Dẫn'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
