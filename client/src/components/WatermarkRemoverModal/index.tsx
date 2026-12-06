import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Eraser, X } from 'lucide-react';
import { TabWatermarkRemover } from '../TabWatermarkRemover/index.js';

interface WatermarkRemoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectTitle?: string;
  onCompleted?: () => void;
}

export const WatermarkRemoverModal = ({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  onCompleted,
}: WatermarkRemoverModalProps) => {
  // 6. useEffect
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // 7. UI return
  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] !mt-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-7xl max-h-[92vh] flex flex-col rounded-2xl bg-studio-950 border border-studio-800 shadow-2xl overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-studio-800 bg-studio-900/90 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <Eraser className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                Xóa Logo AI (Google Gemini &amp; Google Flow)
              </h2>
              {projectTitle && (
                <p className="text-[11px] text-slate-400 truncate">
                  Dự án: <span className="text-slate-200 font-medium">{projectTitle}</span>
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Đóng (Esc)"
            className="p-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-400 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          <TabWatermarkRemover
            embedded={true}
            embeddedProjectId={projectId}
            onBatchCompleted={onCompleted}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
