import React from 'react';
import { Sparkles, FileText } from 'lucide-react';
import { IProjectStepConfig } from '../../../../lib/interface/index.js';

interface StepScriptCardProps {
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  onToggleVerify: () => void;
  onOpenScriptGen: () => void;
  onOpenFileEditor: () => void;
}

export const StepScriptCard: React.FC<StepScriptCardProps> = ({
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  onToggleVerify,
  onOpenScriptGen,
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

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="text-xs font-bold text-indigo-400 whitespace-nowrap shrink-0">
                Bước {stepNumber}
              </span>
              <h3 className="text-sm font-semibold text-white">
                {stepConfig.name || 'File Kịch Bản (script.txt)'}
              </h3>
              {completed ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap shrink-0">
                  Đã có: script.txt
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 whitespace-nowrap shrink-0">
                  Chưa có file
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {stepConfig.description ||
                'Lời bình hoàn chỉnh được biên soạn từ Gemini Chat Studio hoặc nhập thủ công.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
          <button
            onClick={onOpenScriptGen}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.02] whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{completed ? 'Biên Soạn Lại Kịch Bản' : 'Tạo Kịch Bản (Gemini)'}</span>
          </button>

          <button
            onClick={onOpenFileEditor}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>Xem / Sửa Kịch Bản</span>
          </button>
        </div>
      </div>
    </div>
  );
};
