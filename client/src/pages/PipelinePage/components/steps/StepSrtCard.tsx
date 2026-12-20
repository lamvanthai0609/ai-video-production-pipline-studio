import React from 'react';
import { Eye, Upload, Check } from 'lucide-react';
import { IProjectStepConfig, ISrtParseResult } from '../../../../lib/interface/index.js';

interface StepSrtCardProps {
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  srtInfo: ISrtParseResult | null;
  onToggleVerify: () => void;
  onOpenSrtPreview: () => void;
  onSrtUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const StepSrtCard: React.FC<StepSrtCardProps> = ({
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  srtInfo,
  onToggleVerify,
  onOpenSrtPreview,
  onSrtUpload,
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
                {stepConfig.name || 'File Time Text Audio (subtitles.srt)'}
              </h3>
              {completed ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5 whitespace-nowrap shrink-0">
                  <Check className="w-3 h-3 shrink-0" />
                  <span>
                    {srtInfo
                      ? `${srtInfo.cueCount} cues • ${Math.round(srtInfo.totalDurationSeconds)}s`
                      : 'subtitles.srt'}
                  </span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 whitespace-nowrap shrink-0">
                  Chưa có SRT
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {stepConfig.description ||
                'File subtitle có timecode đồng bộ với audio làm căn cứ sinh prompt hình ảnh.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
          {completed && (
            <button
              onClick={onOpenSrtPreview}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>Xem Phân Đoạn SRT</span>
            </button>
          )}

          <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs font-medium text-slate-200 cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Tải Lên File SRT</span>
            <input type="file" accept=".srt" onChange={onSrtUpload} className="hidden" />
          </label>
        </div>
      </div>
    </div>
  );
};
