import React, { useState } from 'react';
import {
  FolderOpen,
  RefreshCw,
  Upload,
  AlertTriangle,
  Clock,
  Check,
  Copy,
  Eraser,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { IProjectStepConfig, ISceneAuditResult } from '../../../../lib/interface/index.js';

interface StepScenesCardProps {
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  completed: boolean;
  verifiedByUser: boolean;
  sceneAudit: ISceneAuditResult | null;
  isSyncing: boolean;
  copiedPromptIndex: string | null;
  onToggleVerify: () => void;
  onOpenScenesFolder: () => void;
  onCheckScenes: () => void;
  onSceneImagesUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCopyPrompt: (index: string, promptText: string) => void;
  onOpenWatermarkRemover?: () => void;
}

export const StepScenesCard: React.FC<StepScenesCardProps> = ({
  stepNumber,
  stepConfig,
  completed,
  verifiedByUser,
  sceneAudit,
  isSyncing,
  copiedPromptIndex,
  onToggleVerify,
  onOpenScenesFolder,
  onCheckScenes,
  onSceneImagesUpload,
  onCopyPrompt,
  onOpenWatermarkRemover,
}) => {
  const [isMissingListExpanded, setIsMissingListExpanded] = useState(false);

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border transition-all ${
        completed
          ? 'bg-studio-900 border-studio-800'
          : 'bg-studio-900/40 border-studio-800/60'
      }`}
    >
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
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
                  {stepConfig.name || 'Folder scenes (Ảnh Đã Render & Bộ Đối Soát)'}
                </h3>
                {sceneAudit && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap shrink-0 ${
                      sceneAudit.missingCount === 0 && sceneAudit.totalExpected > 0
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                    }`}
                  >
                    Có {sceneAudit.presentCount} / {sceneAudit.totalExpected} ảnh
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {stepConfig.description ||
                  'Tự động quét và đối soát ảnh trong scenes/ với danh sách prompt theo regex 001_[0000].'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenWatermarkRemover && (
              <div className="relative group">
                <button
                  type="button"
                  onClick={onOpenWatermarkRemover}
                  aria-label="Xóa logo AI"
                  className="h-8 w-8 flex items-center justify-center rounded-xl bg-studio-800 hover:bg-studio-700 border border-studio-700/60 text-indigo-300 hover:text-white transition-colors"
                >
                  <Eraser className="w-4 h-4 text-indigo-400" />
                </button>
                <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-700 text-[11px] font-medium text-slate-100 whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-20">
                  Xóa logo AI (Gemini / Flow)
                </span>
              </div>
            )}

            <div className="relative group">
              <button
                type="button"
                onClick={onOpenScenesFolder}
                aria-label="Mở folder scenes"
                className="h-8 w-8 flex items-center justify-center rounded-xl bg-studio-800 hover:bg-studio-700 border border-studio-700/60 text-slate-200 hover:text-white transition-colors"
              >
                <FolderOpen className="w-4 h-4 text-sky-400" />
              </button>
              <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-700 text-[11px] font-medium text-slate-100 whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-20">
                Mở folder scenes
              </span>
            </div>

            <div className="relative group">
              <button
                type="button"
                onClick={onCheckScenes}
                disabled={isSyncing}
                aria-label="Kiểm tra lại ảnh"
                className="h-8 w-8 flex items-center justify-center rounded-xl bg-studio-800 hover:bg-studio-700 border border-studio-700/60 text-slate-200 hover:text-white transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 text-emerald-400 ${isSyncing ? 'animate-spin' : ''}`}
                />
              </button>
              <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-700 text-[11px] font-medium text-slate-100 whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-20">
                Kiểm tra lại ảnh
              </span>
            </div>

            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.02]">
              <Upload className="w-3.5 h-3.5" />
              <span>Thả ảnh vào scenes</span>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={onSceneImagesUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Missing Images Table */}
        {sceneAudit && sceneAudit.missingScenes.length > 0 && (
          <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsMissingListExpanded((prev) => !prev)}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1.5 transition-colors text-left"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Danh sách {sceneAudit.missingScenes.length} ảnh phân cảnh còn thiếu
                </span>
              </button>

              <div className="flex items-center gap-3">
                {isMissingListExpanded && (
                  <span className="hidden sm:inline text-[11px] text-slate-400">
                    Bấm "Sao chép prompt" để paste vào Midjourney / FLUX
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setIsMissingListExpanded((prev) => !prev)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-studio-900 hover:bg-studio-800 border border-studio-800 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
                >
                  <span>{isMissingListExpanded ? 'Thu gọn' : 'Mở rộng'}</span>
                  {isMissingListExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {isMissingListExpanded && (
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {sceneAudit.missingScenes.map((scene) => (
                <div
                  key={scene.index}
                  className="p-3 bg-studio-900 border border-studio-800/80 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 font-mono font-bold text-[11px] border border-amber-500/20">
                      #{scene.index}
                    </span>
                    <span className="font-mono text-slate-400 text-[11px] flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-500" />
                      {scene.timestampCode.substring(0, 2)}:{scene.timestampCode.substring(2, 4)}
                    </span>
                    <span
                      className="font-mono text-slate-300 font-medium truncate max-w-xs"
                      title={scene.expectedFilename}
                    >
                      {scene.expectedFilename}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 justify-between md:justify-end flex-1 pl-0 md:pl-4">
                    <p className="text-[11px] text-slate-400 line-clamp-1 italic max-w-sm">
                      {scene.prompt}
                    </p>

                    <button
                      onClick={() => onCopyPrompt(scene.index, scene.prompt)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white text-[11px] font-medium shrink-0 transition-colors"
                    >
                      {copiedPromptIndex === scene.index ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-emerald-400">Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Sao chép prompt</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
