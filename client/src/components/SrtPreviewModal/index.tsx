import React from 'react';
import { X, Subtitles, Clock, RefreshCw } from 'lucide-react';
import { useSrtInfoQuery } from '../../lib/hook/queries/index.js';

interface SrtPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
}

export const SrtPreviewModal: React.FC<SrtPreviewModalProps> = ({
  isOpen,
  onClose,
  projectId,
}) => {
  // Query Hook
  const { data, isLoading } = useSrtInfoQuery(isOpen ? projectId : null);

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    return `${mins}m ${secs}s`;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-3xl shadow-2xl flex flex-col h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800">
          <div className="flex items-center gap-2.5">
            <Subtitles className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="font-semibold text-sm text-white">Xem Chi Tiết Subtitle (SRT)</h3>
              <p className="text-[11px] text-slate-400">
                {data ? `${data.cueCount} phân đoạn • Thời lượng: ${formatDuration(data.totalDurationSeconds)}` : 'Đang tải...'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content list */}
        <div className="flex-1 p-5 overflow-y-auto space-y-2.5">
          {isLoading ? (
            <div className="py-20 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Đang phân tích SRT...</span>
            </div>
          ) : !data || data.cues.length === 0 ? (
            <div className="py-20 text-center text-xs text-slate-500">Không có dữ liệu subtitle</div>
          ) : (
            data.cues.map((cue) => (
              <div
                key={cue.id}
                className="p-3.5 bg-studio-950/80 border border-studio-800 rounded-xl flex items-start gap-4 hover:border-studio-700 transition-colors"
              >
                <div className="flex flex-col items-center justify-center min-w-[40px] text-indigo-400 font-mono text-xs font-semibold">
                  <span>#{cue.id}</span>
                </div>

                <div className="flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                    <Clock className="w-3 h-3 text-slate-500" />
                    <span>{cue.startTimeStr}</span>
                    <span>→</span>
                    <span>{cue.endTimeStr}</span>
                    <span className="text-slate-600">
                      ({(cue.endSeconds - cue.startSeconds).toFixed(1)}s)
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed font-sans">{cue.text}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
