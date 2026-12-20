import React from 'react';
import { Volume2, RefreshCw, CheckCircle2, Upload } from 'lucide-react';
import { IProjectStepConfig, IActiveTtsTask } from '../../../../lib/interface/index.js';

interface StepAudioCardProps {
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  fileName: string;
  streamUrl: string;
  isScriptCompleted: boolean;
  activeTtsTask: IActiveTtsTask | null;
  projectId: string;
  onToggleVerify: () => void;
  onOpenTTSModal: () => void;
  onAudioUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const StepAudioCard: React.FC<StepAudioCardProps> = ({
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  fileName,
  streamUrl,
  isScriptCompleted,
  activeTtsTask,
  projectId,
  onToggleVerify,
  onOpenTTSModal,
  onAudioUpload,
}) => {
  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border transition-all ${
        completed
          ? 'bg-studio-900 border-studio-800'
          : 'bg-studio-900/40 border-studio-800/60'
      }`}
    >
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
          <input
            type="checkbox"
            checked={verifiedByUser}
            onChange={onToggleVerify}
            title="Đánh dấu xác nhận bước"
            className="mt-1 rounded text-indigo-600 focus:ring-0 focus:outline-none w-4 h-4 cursor-pointer shrink-0"
          />

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="text-xs font-bold text-indigo-400 whitespace-nowrap shrink-0">
                Bước {stepNumber}
              </span>
              <h3 className="text-sm font-semibold text-white">
                {stepConfig.name || 'Audio Lời Bình (audio.mp3 / audio.mp4)'}
              </h3>
              {completed ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap shrink-0">
                  {fileName || 'audio.mp3'}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 whitespace-nowrap shrink-0">
                  Chưa có audio
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {stepConfig.description ||
                'Kéo thả file voiceover thu âm hoặc copy trực tiếp vào thư mục dự án.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center flex-wrap gap-2.5 sm:gap-3 shrink-0 pl-7 xl:pl-0">
          {completed && streamUrl && (
            <audio controls className="h-9 sm:h-8 w-full sm:w-56 xl:w-60 rounded-lg" src={streamUrl} />
          )}

          <div className="flex flex-wrap items-center gap-2">
            {/* Button Tạo Audio từ Kịch Bản (TTS) */}
            {!isScriptCompleted ? (
              <button
                type="button"
                disabled
                title="Cần hoàn thành kịch bản trước khi tạo audio"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 text-slate-500 text-xs font-medium cursor-not-allowed border border-studio-700/60 opacity-60 whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>Tạo Audio từ Kịch Bản</span>
              </button>
            ) : activeTtsTask?.projectId === projectId &&
              (activeTtsTask.status === 'pending' || activeTtsTask.status === 'processing') ? (
              <button
                type="button"
                onClick={onOpenTTSModal}
                title="Nhấn để xem chi tiết tiến trình đang xử lý ngầm"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-semibold shadow-sm transition-all animate-pulse whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                <span>
                  Đang tạo audio: {activeTtsTask.progress}%
                  {activeTtsTask.totalSentences > 0
                    ? ` (${activeTtsTask.currentSentence}/${activeTtsTask.totalSentences} câu)`
                    : ''}
                </span>
              </button>
            ) : activeTtsTask?.projectId === projectId && activeTtsTask.status === 'completed' ? (
              <button
                type="button"
                data-testid="step-audio-open-tts-btn"
                onClick={onOpenTTSModal}
                title="Đã tạo audio & subtitle xong! Nhấn để nghe thử & lưu vào dự án"
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-600/30 transition-all hover:scale-[1.02] whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Audio đã xong - Nhấn để xem & lưu</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="step-audio-open-tts-btn"
                onClick={onOpenTTSModal}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.02] whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>Tạo Audio từ Kịch Bản (TTS)</span>
              </button>
            )}

            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs font-medium text-slate-200 cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Tải Lên Audio</span>
              <input
                type="file"
                accept="audio/*,video/mp4"
                onChange={onAudioUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
