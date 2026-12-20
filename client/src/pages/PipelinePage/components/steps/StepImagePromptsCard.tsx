import React from 'react';
import { Sparkles, FileText } from 'lucide-react';
import { IProjectStepConfig } from '../../../../lib/interface/index.js';

interface StepImagePromptsCardProps {
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  totalExpectedScenes: number;
  isSrtCompleted: boolean;
  onToggleVerify: () => void;
  onOpenPromptGen: () => void;
  onOpenFileEditor: () => void;
}

export const StepImagePromptsCard: React.FC<StepImagePromptsCardProps> = ({
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  totalExpectedScenes,
  isSrtCompleted,
  onToggleVerify,
  onOpenPromptGen,
  onOpenFileEditor,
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
                {stepConfig.name || 'Prompt Render Image Từ SRT (image_prompts.txt)'}
              </h3>
              {completed ? (
                <span
                  data-testid="step-image-prompts-status"
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap shrink-0"
                >
                  {totalExpectedScenes} phân cảnh dự kiến
                </span>
              ) : (
                <span
                  data-testid="step-image-prompts-status"
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 whitespace-nowrap shrink-0"
                >
                  Chưa sinh prompt
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {stepConfig.description ||
                'Gemini AI sinh danh sách prompt tuân thủ quy tắc tên file: 001_[0000]-name.jpg'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
          {completed && (
            <button
              onClick={onOpenFileEditor}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span>Xem / Sửa Prompts</span>
            </button>
          )}

          <button
            data-testid="step-image-prompts-open-btn"
            onClick={onOpenPromptGen}
            disabled={!isSrtCompleted}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all hover:scale-[1.02] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Render Prompt Ảnh từ SRT</span>
          </button>
        </div>
      </div>
    </div>
  );
};
