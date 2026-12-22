import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Cpu, Eraser, X } from 'lucide-react';
import { TabWatermarkRemover } from '../TabWatermarkRemover/index.js';
import { useLamaModelStatusQuery } from '../../lib/hook/queries/index.js';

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
  // 3. external/custom hook calls
  const { data: lamaStatus } = useLamaModelStatusQuery();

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
      className="fixed inset-0 z-[100] !mt-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[95vw] 2xl:max-w-[1520px] h-[90vh] max-h-[92vh] flex flex-col rounded-2xl bg-studio-950 border border-studio-800 shadow-2xl overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3 border-b border-studio-800 bg-studio-900/90 flex items-center justify-between gap-4 shrink-0">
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

          <div className="flex items-center gap-2.5 shrink-0">
            {lamaStatus?.available && (
              <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300">
                <Cpu className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">
                  LaMa AI{lamaStatus.fileSizeMB ? ` (${lamaStatus.fileSizeMB} MB)` : ''}
                </span>
                {lamaStatus.loaded && lamaStatus.provider ? (
                  <span
                    title={
                      lamaStatus.provider === 'cpu' && lamaStatus.fallbackReason
                        ? `Fallback CPU: ${lamaStatus.fallbackReason}`
                        : lamaStatus.deviceName || lamaStatus.provider.toUpperCase()
                    }
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold whitespace-nowrap ${
                      lamaStatus.provider === 'cuda'
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : lamaStatus.provider === 'cpu' && lamaStatus.fallbackReason
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {lamaStatus.provider === 'cuda'
                      ? 'GPU CUDA'
                      : lamaStatus.provider === 'dml'
                      ? 'GPU DirectML'
                      : lamaStatus.fallbackReason
                      ? 'CPU (Fallback)'
                      : 'CPU'}
                  </span>
                ) : lamaStatus.imageServiceOnline ? (
                  <span
                    title={lamaStatus.deviceName || 'GPU service sẵn sàng'}
                    className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 font-mono text-[10px] font-semibold whitespace-nowrap"
                  >
                    GPU sẵn sàng
                  </span>
                ) : null}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Đóng (Esc)"
              aria-label="Đóng cửa sổ xóa logo"
              className="p-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden p-4">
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
