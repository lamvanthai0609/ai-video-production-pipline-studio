import React from 'react';
import { Sparkles, Upload, Play, Check, Film } from 'lucide-react';
import { IProjectStepConfig } from '../../../../lib/interface/index.js';

interface StepFinalVideoCardProps {
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  canFastMux: boolean;
  isMuxing: boolean;
  videoStreamUrl: string;
  onToggleVerify: () => void;
  onMuxVideo: () => void;
  onFinalVideoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenCapCutEditor?: () => void;
}

export const StepFinalVideoCard: React.FC<StepFinalVideoCardProps> = ({
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  canFastMux,
  isMuxing,
  videoStreamUrl,
  onToggleVerify,
  onMuxVideo,
  onFinalVideoUpload,
  onOpenCapCutEditor,
}) => {
  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border transition-all ${
        completed
          ? 'bg-studio-900 border-studio-800'
          : 'bg-studio-900/40 border-studio-800/60'
      }`}
    >
      <div className="space-y-4">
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
                  {stepConfig.name || 'Video Cuối Cùng Hoàn Chỉnh (final_video.mp4)'}
                </h3>
                {completed ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1 whitespace-nowrap shrink-0">
                    <Check className="w-3 h-3 shrink-0" />
                    <span>final_video.mp4 (Sẵn sàng xuất bản)</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 whitespace-nowrap shrink-0">
                    Chưa có video cuối
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {stepConfig.description ||
                  'Tải lên file video hoàn chỉnh xuất từ CapCut/Premiere hoặc ghép nhanh tại chỗ.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
            {onOpenCapCutEditor && (
              <button
                onClick={onOpenCapCutEditor}
                title="Mở Trình Dựng & Ghép Video Kiểu CapCut (Có hỗ trợ chạy ẩn)"
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.02] whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span>Trình Ghép Video CapCut</span>
              </button>
            )}

            {canFastMux && (
              <button
                onClick={onMuxVideo}
                disabled={isMuxing}
                title="Ghép nhanh Audio và Raw Slideshow không cần phần mềm ngoài"
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.02] disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isMuxing ? 'Đang ghép...' : 'Ghép nhanh Audio + Raw Video (FFmpeg)'}
                </span>
              </button>
            )}

            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs font-medium text-slate-200 cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Tải Lên Final Video</span>
              <input
                type="file"
                accept="video/mp4"
                onChange={onFinalVideoUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Inline Video Player Preview */}
        {completed && videoStreamUrl && (
          <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 flex flex-col md:flex-row items-center gap-5">
            <div className="w-full md:w-80 rounded-xl overflow-hidden bg-black aspect-video border border-studio-800 flex items-center justify-center shrink-0">
              <video controls className="w-full h-full object-contain" src={videoStreamUrl} />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Play className="w-3.5 h-3.5 text-emerald-400 fill-current" />
                <span>Xem thử video cuối cùng (final_video.mp4)</span>
              </h4>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Video đã được hoàn thiện. Bạn có thể tải về hoặc xuất bản trực tiếp lên kênh truyền
                thông.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
