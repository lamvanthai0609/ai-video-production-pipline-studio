import React, { useState } from 'react';
import { Film, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { IProjectStepConfig } from '../../../../lib/interface/index.js';
import { TabVideoTools } from '../../../../components/TabVideoTools/index.js';

interface StepAssembleCardProps {
  projectId: string;
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  fileName?: string;
  hasBlackPlaceholders: boolean;
  onToggleVerify: () => void;
  onSavedToProject: () => void;
}

export const StepAssembleCard: React.FC<StepAssembleCardProps> = ({
  projectId,
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  fileName,
  hasBlackPlaceholders,
  onToggleVerify,
  onSavedToProject,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const displayFileName = fileName || 'raw_slideshow.mp4';

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-4 ${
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
                {stepConfig.name || 'Video Ghép Ảnh Thô (raw_slideshow.mp4)'}
              </h3>
              {completed ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1 whitespace-nowrap shrink-0">
                  <Check className="w-3 h-3 shrink-0" />
                  <span>
                    {displayFileName}{' '}
                    {hasBlackPlaceholders && '(có khung hình đen)'}
                  </span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 whitespace-nowrap shrink-0">
                  Chưa render video
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {stepConfig.description ||
                'FFmpeg ghép các ảnh theo timeline timestamp, hỗ trợ tự động bù khung hình đen cho phân cảnh thiếu.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 pl-7 xl:pl-0">
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 text-xs font-semibold border border-studio-700/60 transition-colors whitespace-nowrap"
          >
            <Film className="w-4 h-4 text-indigo-400" />
            <span>{isExpanded ? 'Thu gọn trình ghép video' : 'Mở trình ghép video FFmpeg'}</span>
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {completed && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Đã phát hiện video ghép thô trong thư mục dự án:{' '}
            <strong className="font-mono text-emerald-200">{displayFileName}</strong>. Bạn có thể
            chuyển sang Bước 7 hoặc render lại bên dưới nếu muốn thay thế.
          </span>
        </div>
      )}

      {isExpanded && (
        <div className="pt-4 border-t border-studio-800/80">
          <TabVideoTools
            embedded={true}
            embeddedProjectId={projectId}
            onSavedToProject={onSavedToProject}
          />
        </div>
      )}
    </div>
  );
};
