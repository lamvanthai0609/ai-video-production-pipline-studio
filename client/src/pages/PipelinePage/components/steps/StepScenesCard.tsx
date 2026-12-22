import React, { useRef, useState } from 'react';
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
  Sparkles,
  LogIn,
  Power,
  Square,
  Images,
  ImageOff,
} from 'lucide-react';
import {
  FlowProfileId,
  IProjectStepConfig,
  ISceneAuditResult,
} from '../../../../lib/interface/index.js';
import {
  getGenerateScenesStreamUrl,
  getMediaStreamUrl,
  openFlowAuthWindow,
} from '../../../../lib/service/api.js';
import {
  useFlowImageStatusQuery,
  useStartFlowImageMutation,
  useStopFlowImageMutation,
} from '../../../../lib/hook/queries/index.js';
import { APP_PORTS } from '../../../../lib/config/ports.js';

interface StepScenesCardProps {
  projectId?: string;
  flowProjectId?: string;
  flowProjectUrl?: string;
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
  projectId,
  flowProjectId,
  flowProjectUrl,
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
  const abortRef = useRef<AbortController | null>(null);
  const [isMissingListExpanded, setIsMissingListExpanded] = useState(false);
  const [isAllScenesExpanded, setIsAllScenesExpanded] = useState(false);
  const [sceneFilter, setSceneFilter] = useState<'all' | 'present' | 'missing'>('all');
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string; prompt: string } | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<FlowProfileId>('profile1');
  const { data: flowStatus, refetch: refreshFlowStatus } = useFlowImageStatusQuery({
    profileId: selectedProfileId,
  });
  const startFlowMutation = useStartFlowImageMutation();
  const stopFlowMutation = useStopFlowImageMutation();
  const [isOpeningAuth, setIsOpeningAuth] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genMessage, setGenMessage] = useState<string | null>(null);
  const [needAuthAlert, setNeedAuthAlert] = useState<string | null>(null);
  const [runtimeFlowProjectId, setRuntimeFlowProjectId] = useState<string | undefined>(flowProjectId);

  React.useEffect(() => {
    setRuntimeFlowProjectId(flowProjectId);
  }, [flowProjectId, projectId]);

  const savedFlowProjectId = runtimeFlowProjectId || flowProjectId;
  const activePort =
    flowStatus?.port ||
    (selectedProfileId === 'profile2' ? APP_PORTS.flowImage.profile2 : APP_PORTS.flowImage.profile1);

  const handleStartFlow = async () => {
    setGenMessage(`Đang khởi động Google Flow (${selectedProfileId === 'profile2' ? 'Profile 2' : 'Profile 1'}) & mở Chrome...`);
    try {
      const res = await startFlowMutation.mutateAsync({
        ...(projectId ? { projectId } : {}),
        profileId: selectedProfileId,
      });
      setGenMessage(res.message);
    } catch (err: any) {
      setGenMessage(err?.response?.data?.error || err?.message || 'Lỗi khởi động Flow service');
    }
  };

  const handleStopFlow = async () => {
    setGenMessage(`Đang tắt Google Flow (${selectedProfileId === 'profile2' ? 'Profile 2' : 'Profile 1'})...`);
    try {
      const res = await stopFlowMutation.mutateAsync(selectedProfileId);
      setGenMessage(res.message);
    } catch (err: any) {
      setGenMessage(err?.response?.data?.error || err?.message || 'Lỗi khi tắt Flow service');
    }
  };

  const handleOpenAuth = async () => {
    setIsOpeningAuth(true);
    setNeedAuthAlert(null);
    try {
      const res = await openFlowAuthWindow(flowProjectUrl || undefined, selectedProfileId);
      setGenMessage(res.data.message);
      await refreshFlowStatus();
    } catch (err: any) {
      setGenMessage(err?.response?.data?.error || err?.message || 'Không mở được Chrome đăng nhập');
    } finally {
      setIsOpeningAuth(false);
    }
  };

  const handleStopGenerate = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
    setGenMessage('Đã dừng tiến trình tạo ảnh.');
  };

  const handleGenerateMissing = async () => {
    if (!projectId || isGenerating) return;
    setIsGenerating(true);
    setNeedAuthAlert(null);
    setGenMessage(`Đang kết nối Google Flow (${selectedProfileId === 'profile2' ? 'Profile 2' : 'Profile 1'} :${activePort})...`);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(getGenerateScenesStreamUrl(projectId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flowProfileId: selectedProfileId }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === 'start' || evt.type === 'progress') {
              setGenMessage(evt.message);
            } else if (evt.type === 'scene_done') {
              if (evt.flowProjectId) {
                setRuntimeFlowProjectId(evt.flowProjectId);
              }
              setGenMessage(`Đã xong cảnh #${evt.sceneIndex} (${evt.current}/${evt.total})`);
              onCheckScenes();
            } else if (evt.type === 'scene_error') {
              setGenMessage(`Cảnh #${evt.sceneIndex} lỗi: ${evt.error}`);
            } else if (evt.type === 'need_auth') {
              setNeedAuthAlert(evt.error || 'Google Flow yêu cầu đăng nhập hoặc xác minh CAPTCHA.');
              setGenMessage(null);
            } else if (evt.type === 'complete') {
              if (evt.flowProjectId) {
                setRuntimeFlowProjectId(evt.flowProjectId);
              }
              if (!evt.stoppedForAuth) {
                setGenMessage(
                  `Hoàn tất: ${evt.completedCount} ảnh thành công${
                    evt.failedCount > 0 ? `, ${evt.failedCount} ảnh lỗi` : ''
                  }.`
                );
              }
              onCheckScenes();
            } else if (evt.type === 'error') {
              setGenMessage(`Lỗi: ${evt.error}`);
            }
          } catch {
            // ignore malformed SSE line
          }
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setGenMessage(err?.message || 'Lỗi khi tạo ảnh tự động qua Google Flow.');
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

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
                  {stepConfig.name || 'Folder scenes (Ảnh Đã Render & Bộ Đối Soát)'}
                </h3>
                {sceneAudit && (
                  <span
                    data-testid="scenes-audit-status"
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

          <div className="flex items-center gap-2 flex-wrap shrink-0 pl-7 xl:pl-0">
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

        {/* Google Flow Auto-Generation Controls */}
        {projectId && (
          <div className="p-3.5 bg-studio-950/70 rounded-xl border border-studio-800/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="font-semibold text-slate-200">Tạo ảnh tự động (Google Flow)</span>
                <select
                  data-testid="flow-profile-select"
                  value={selectedProfileId}
                  onChange={(e) => setSelectedProfileId(e.target.value as FlowProfileId)}
                  disabled={isGenerating || startFlowMutation.isPending}
                  title="Chọn Chrome Profile để chạy Google Flow độc lập"
                  className="px-2 py-0.5 rounded-md bg-studio-900 border border-studio-700 text-[11px] font-medium text-slate-200 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                >
                  <option value="profile1">Profile 1 (:{APP_PORTS.flowImage.profile1})</option>
                  <option value="profile2">Profile 2 (:{APP_PORTS.flowImage.profile2})</option>
                </select>
                <span
                  data-testid="flow-service-status"
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    flowStatus?.online
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-slate-800 text-slate-400 border-studio-700'
                  }`}
                >
                  {flowStatus?.online ? `Online :${activePort}` : 'Offline'}
                </span>
                {savedFlowProjectId && (
                  <span
                    title={`Google Flow Project ID: ${savedFlowProjectId}`}
                    className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/20"
                  >
                    Flow ID: {savedFlowProjectId.slice(0, 8)}...
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {!flowStatus?.online ? (
                  <button
                    type="button"
                    data-testid="flow-start-service-btn"
                    onClick={handleStartFlow}
                    disabled={startFlowMutation.isPending}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 border border-studio-700 text-xs font-medium text-emerald-300 transition-colors disabled:opacity-50"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{startFlowMutation.isPending ? 'Đang bật...' : 'Khởi động Flow'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="flow-stop-service-btn"
                      onClick={handleStopFlow}
                      disabled={stopFlowMutation.isPending || isGenerating}
                      title="Tắt Google Flow Image Service"
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-studio-800 hover:bg-rose-950/60 border border-studio-700 hover:border-rose-500/40 text-xs font-medium text-rose-300 transition-colors disabled:opacity-50"
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{stopFlowMutation.isPending ? 'Đang tắt...' : 'Tắt Flow'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenAuth}
                      disabled={isOpeningAuth || isGenerating}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 border border-studio-700 text-xs font-medium text-sky-300 transition-colors disabled:opacity-50"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>{isOpeningAuth ? 'Đang mở...' : 'Mở Chrome đăng nhập'}</span>
                    </button>

                    {isGenerating ? (
                      <button
                        type="button"
                        onClick={handleStopGenerate}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Dừng</span>
                      </button>
                    ) : (
                      sceneAudit &&
                      sceneAudit.missingCount > 0 && (
                        <button
                          type="button"
                          data-testid="flow-generate-missing-btn"
                          onClick={handleGenerateMissing}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Tạo {sceneAudit.missingCount} ảnh còn thiếu</span>
                        </button>
                      )
                    )}
                  </>
                )}
              </div>
            </div>

            {needAuthAlert && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-300">
                <span>{needAuthAlert}</span>
                <button
                  type="button"
                  onClick={handleOpenAuth}
                  className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 font-semibold text-amber-200 transition-colors"
                >
                  Mở Chrome đăng nhập
                </button>
              </div>
            )}

            {genMessage && (
              <p data-testid="flow-generate-status" className="text-[11px] text-slate-400">{genMessage}</p>
            )}
          </div>
        )}

        {/* All Scenes: Prompt + Rendered Image Preview List */}
        {projectId && sceneAudit && sceneAudit.scenes.length > 0 && (
          <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsAllScenesExpanded((prev) => !prev)}
                className="text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1.5 transition-colors text-left"
              >
                <Images className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>
                  Danh sách Prompt & Ảnh đã render ({sceneAudit.presentCount}/{sceneAudit.totalExpected})
                </span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {isAllScenesExpanded && (
                  <div className="flex items-center gap-1 bg-studio-900 p-0.5 rounded-lg border border-studio-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSceneFilter('all')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        sceneFilter === 'all' ? 'bg-indigo-600 text-white font-medium' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Tất cả ({sceneAudit.totalExpected})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSceneFilter('present')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        sceneFilter === 'present' ? 'bg-emerald-600 text-white font-medium' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Đã có ({sceneAudit.presentCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSceneFilter('missing')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        sceneFilter === 'missing' ? 'bg-amber-600 text-white font-medium' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Thiếu ({sceneAudit.missingCount})
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsAllScenesExpanded((prev) => !prev)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-studio-900 hover:bg-studio-800 border border-studio-800 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
                >
                  <span>{isAllScenesExpanded ? 'Thu gọn' : 'Mở rộng'}</span>
                  {isAllScenesExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {isAllScenesExpanded && (
              <div className="max-h-[460px] overflow-y-auto space-y-2.5 pr-1">
                {sceneAudit.scenes
                  .filter((scene) => {
                    if (sceneFilter === 'present') return scene.isPresent;
                    if (sceneFilter === 'missing') return !scene.isPresent;
                    return true;
                  })
                  .map((scene) => {
                    const imageUrl =
                      scene.isPresent && scene.actualFilename
                        ? getMediaStreamUrl(projectId, encodeURIComponent(scene.actualFilename))
                        : null;
                    const displayFile = scene.actualFilename || scene.expectedFilename;

                    return (
                      <div
                        key={scene.index}
                        className="p-3 bg-studio-900 border border-studio-800/80 rounded-xl flex flex-col sm:flex-row items-start sm:items-center gap-3 text-xs"
                      >
                        {/* Thumbnail bên cạnh */}
                        <div className="w-full sm:w-32 aspect-video rounded-lg overflow-hidden bg-studio-950 border border-studio-800 shrink-0 flex items-center justify-center">
                          {imageUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage({
                                  url: imageUrl,
                                  title: `#${scene.index} — ${displayFile}`,
                                  prompt: scene.prompt,
                                })
                              }
                              className="w-full h-full block group relative cursor-zoom-in"
                              title="Bấm để xem ảnh lớn"
                            >
                              <img
                                src={imageUrl}
                                alt={displayFile}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                            </button>
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-slate-600 text-[10px]">
                              <ImageOff className="w-4 h-4" />
                              <span>Chưa có ảnh</span>
                            </div>
                          )}
                        </div>

                        {/* Thông tin + Prompt */}
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-300 font-mono font-bold text-[11px] border border-indigo-500/20">
                              #{scene.index}
                            </span>
                            <span className="font-mono text-slate-400 text-[11px] flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-500" />
                              {scene.timestampCode.substring(0, 2)}:{scene.timestampCode.substring(2, 4)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                scene.isPresent
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              }`}
                            >
                              {scene.isPresent ? 'Đã có ảnh' : 'Còn thiếu'}
                            </span>
                            <span className="font-mono text-slate-500 text-[11px] truncate max-w-xs" title={displayFile}>
                              {displayFile}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed break-words">
                            {scene.prompt}
                          </p>
                        </div>

                        {/* Nút Copy Prompt */}
                        <button
                          type="button"
                          onClick={() => onCopyPrompt(scene.index, scene.prompt)}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 border border-studio-700/60 text-slate-200 hover:text-white text-[11px] font-medium shrink-0 transition-colors self-end sm:self-center"
                        >
                          {copiedPromptIndex === scene.index ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy prompt</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Lightbox Preview Modal */}
        {previewImage && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewImage(null)}
          >
            <div
              className="max-w-4xl w-full bg-studio-900 border border-studio-700 rounded-2xl overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-studio-800 flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-200 truncate">{previewImage.title}</span>
                <button
                  type="button"
                  onClick={() => setPreviewImage(null)}
                  className="px-2.5 py-1 rounded-lg bg-studio-800 hover:bg-studio-700 text-xs text-slate-300"
                >
                  Đóng
                </button>
              </div>
              <div className="bg-black flex items-center justify-center max-h-[70vh]">
                <img src={previewImage.url} alt={previewImage.title} className="max-h-[70vh] object-contain" />
              </div>
              <div className="p-3.5 bg-studio-950 border-t border-studio-800 text-xs text-slate-300 leading-relaxed">
                {previewImage.prompt}
              </div>
            </div>
          </div>
        )}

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
