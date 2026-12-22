import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Save,
  Key,
  Folder,
  Cpu,
  CheckCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  Server,
  RefreshCw,
  Sun,
  Moon,
  Volume2,
  Play,
  Power,
  Trash2,
  HardDrive,
  Terminal,
  Copy,
  Check,
  Sparkles,
  LogIn,
} from 'lucide-react';
import { ISystemStatus } from '../../lib/interface/index.js';
import { APP_PORTS } from '../../lib/config/ports.js';
import {
  useAppSettingsQuery,
  useUpdateAppSettingsMutation,
  useTTSStatusQuery,
  useStartTTSMutation,
  useStopTTSMutation,
  useTTSOutputsInfoQuery,
  useClearTTSOutputsMutation,
  useTTSLogsQuery,
  useClearTTSLogsMutation,
  useFlowImageStatusQuery,
  useStartFlowImageMutation,
  useStopFlowImageMutation,
  useFlowImageLogsQuery,
  useClearFlowImageLogsMutation,
} from '../../lib/hook/queries/index.js';
import { openFlowAuthWindow } from '../../lib/service/api.js';
import { useTheme } from '../../lib/hook/useTheme.js';
import { useAtom } from 'jotai';
import {
  modalBackdropBlurEnabledAtom,
  particlesEnabledAtom,
} from '../../atoms/index.js';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  systemStatus: ISystemStatus | null;
  onSaved?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  systemStatus,
  onSaved,
}) => {
  // 1. useState
  const { isDark, setTheme } = useTheme();
  const [modalBackdropBlurEnabled, setModalBackdropBlurEnabled] = useAtom(
    modalBackdropBlurEnabledAtom
  );
  const [particlesEnabled, setParticlesEnabled] = useAtom(particlesEnabledAtom);
  const [projectsRootDir, setProjectsRootDir] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-3.5-flash');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 2. Query & Mutation hooks
  const { data: appSettings, isLoading: isLoadingSettings } = useAppSettingsQuery();
  const updateSettingsMutation = useUpdateAppSettingsMutation();

  // TTS Microservice Hooks & State
  const { data: ttsStatus } = useTTSStatusQuery();
  const startTTSMutation = useStartTTSMutation();
  const stopTTSMutation = useStopTTSMutation();
  const [ttsMode, setTtsMode] = useState<'bat' | 'docker'>('bat');
  const [ttsActionMessage, setTtsActionMessage] = useState<string | null>(null);

  // TTS Outputs Cache Clearance
  const { data: outputsInfo } = useTTSOutputsInfoQuery();
  const clearOutputsMutation = useClearTTSOutputsMutation();
  const [clearResultMessage, setClearResultMessage] = useState<string | null>(null);

  // TTS Process Logs & Terminal State
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [isLogsCopied, setIsLogsCopied] = useState(false);
  const { data: ttsLogs = [] } = useTTSLogsQuery({
    refetchInterval: isOpen ? 1500 : false,
    enabled: isOpen,
  });
  const clearLogsMutation = useClearTTSLogsMutation();

  // Google Flow Image Microservice Hooks & State
  const { data: flowStatus } = useFlowImageStatusQuery({
    refetchInterval: isOpen ? 3000 : false,
  });
  const startFlowMutation = useStartFlowImageMutation();
  const stopFlowMutation = useStopFlowImageMutation();
  const [flowActionMessage, setFlowActionMessage] = useState<string | null>(null);
  const [isOpeningFlowAuth, setIsOpeningFlowAuth] = useState(false);
  const { data: flowLogs = [] } = useFlowImageLogsQuery({
    refetchInterval: isOpen ? 2000 : false,
    enabled: isOpen,
  });
  const clearFlowLogsMutation = useClearFlowImageLogsMutation();

  const handleStartFlow = async () => {
    setFlowActionMessage(null);
    try {
      const res = await startFlowMutation.mutateAsync();
      setFlowActionMessage(res.message || 'Đã khởi động Flow Image Microservice thành công!');
    } catch (err: any) {
      setFlowActionMessage(err.response?.data?.error || 'Lỗi khi khởi động Flow Image service');
    }
  };

  const handleStopFlow = async () => {
    setFlowActionMessage(null);
    try {
      const res = await stopFlowMutation.mutateAsync();
      setFlowActionMessage(res.message || 'Đã dừng Flow Image Microservice.');
    } catch (err: any) {
      setFlowActionMessage(err.response?.data?.error || 'Lỗi khi tắt Flow Image service');
    }
  };

  const handleOpenFlowAuth = async () => {
    setIsOpeningFlowAuth(true);
    setFlowActionMessage(null);
    try {
      const res = await openFlowAuthWindow();
      setFlowActionMessage(res.data.message);
    } catch (err: any) {
      setFlowActionMessage(err.response?.data?.error || 'Không thể mở Chrome đăng nhập');
    } finally {
      setIsOpeningFlowAuth(false);
    }
  };

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [ttsLogs]);

  const handleCopyLogs = () => {
    if (!ttsLogs.length) return;
    navigator.clipboard.writeText(ttsLogs.join('\n'));
    setIsLogsCopied(true);
    setTimeout(() => setIsLogsCopied(false), 2000);
  };

  const handleClearLogs = async () => {
    try {
      await clearLogsMutation.mutateAsync();
    } catch (err) {
      console.error('Failed to clear TTS logs:', err);
    }
  };

  const handleClearOutputs = async () => {
    setClearResultMessage(null);
    try {
      const res = await clearOutputsMutation.mutateAsync();
      setClearResultMessage(`Đã dọn dẹp ${res.deletedCount} file, giải phóng ${res.freedFormatted}!`);
      setTimeout(() => setClearResultMessage(null), 4000);
    } catch (err: any) {
      setClearResultMessage(err.response?.data?.error || 'Lỗi khi xoá data outputs');
    }
  };

  const handleStartTTS = async () => {
    setTtsActionMessage(null);
    try {
      const res = await startTTSMutation.mutateAsync(ttsMode);
      setTtsActionMessage(res.message || 'Đã khởi động TTS Microservice thành công!');
    } catch (err: any) {
      setTtsActionMessage(err.response?.data?.error || 'Lỗi khi khởi động TTS service');
    }
  };

  const handleStopTTS = async () => {
    setTtsActionMessage(null);
    try {
      const res = await stopTTSMutation.mutateAsync();
      setTtsActionMessage(res.message || 'Đã dừng TTS Microservice và giải phóng VRAM GPU.');
    } catch (err: any) {
      setTtsActionMessage(err.response?.data?.error || 'Lỗi khi tắt TTS service');
    }
  };

  // 3. useEffect: Sync form values when settings load or modal opens
  useEffect(() => {
    if (appSettings && isOpen) {
      setProjectsRootDir(appSettings.projectsRootDir || '');
      setGeminiModel(appSettings.geminiModel || 'gemini-3.1-flash-lite');
      setGeminiApiKey(appSettings.geminiApiKey || '');
      setMessage(null);
    }
  }, [appSettings, isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await updateSettingsMutation.mutateAsync({
        projectsRootDir: projectsRootDir.trim(),
        geminiModel,
        geminiApiKey: geminiApiKey.trim(),
      });
      setMessage({ type: 'success', text: 'Đã lưu cấu hình cài đặt thành công!' });
      onSaved?.();
      setTimeout(() => {
        onClose();
        setMessage(null);
      }, 1000);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Lỗi khi lưu cài đặt' });
    }
  };

  if (!isOpen) return null;

  const isSaving = updateSettingsMutation.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-studio-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Server className="w-5 h-5 text-indigo-400 shrink-0" />
            <h2 className="text-base font-semibold text-white truncate">Cài Đặt Hệ Thống & Runtime</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto">
          {message && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                message.type === 'success'
                  ? 'bg-emerald-950/40 border border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-950/40 border border-rose-500/30 text-rose-400'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          {isLoadingSettings ? (
            <div className="py-8 flex items-center justify-center text-slate-400 text-xs gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Đang tải cấu hình hiện tại...</span>
            </div>
          ) : (
            <>
              {/* Root Projects Dir */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Thư mục lưu trữ dự án gốc (Projects Root Directory)
                </label>
                <div className="relative">
                  <Folder className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={projectsRootDir}
                    onChange={(e) => setProjectsRootDir(e.target.value)}
                    placeholder="D:/YouTube_Projects"
                    required
                    className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-9 pr-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Mỗi chủ đề video mới sẽ tự động tạo thư mục con theo slug tại đường dẫn này.
                </p>
              </div>

              {/* Gemini Model */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mô hình Gemini AI mặc định (Google Gen AI)
                </label>
                <div className="relative">
                  <Cpu className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <select
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                    className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-9 pr-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors appearance-none cursor-pointer"
                  >
                    <option value="gemini-3.5-flash">gemini-3.5-flash (Khuyên dùng - Nhanh & Ổn định nhất)</option>
                    <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Siêu nhẹ, tốc độ cao)</option>
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Thế hệ Flash-Lite mới)</option>
                    <option value="gemini-3.7-flash">gemini-3.7-flash (Flash nâng cao)</option>
                    <option value="gemini-3.8-flash">gemini-3.8-flash (Mô hình Flagship Flash)</option>
                  </select>
                </div>
              </div>

              {/* Gemini API Key */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Gemini API Key (Google AI Studio)
                </label>
                <div className="relative">
                  <Key className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-9 pr-10 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Lưu trữ an toàn trong MongoDB singleton document và ghi đè cấu hình trong file .env.
                </p>
              </div>

              {/* Theme Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Chế độ hiển thị giao diện (Theme Mode)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold transition-all ${
                      isDark
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                        : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    <span>Antigravity (Tối)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold transition-all ${
                      !isDark
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                        : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>Giao diện Sáng (Light)</span>
                  </button>
                </div>
              </div>

              {/* UI Effects Toggles (Backdrop Blur & Background Particles) */}
              <div className="space-y-2">
                {[
                  {
                    label: 'Làm mờ nền Modal (Backdrop Blur)',
                    description:
                      'Tắt tùy chọn này để tránh nháy màn hình khi mở hộp thoại trên một số GPU/trình duyệt.',
                    enabled: modalBackdropBlurEnabled,
                    onToggle: () => setModalBackdropBlurEnabled((prev) => !prev),
                  },
                  {
                    label: 'Hiệu ứng hạt nền (Particles)',
                    description:
                      'Tắt khi dùng Remote Desktop hoặc máy yếu để tránh nháy màn hình và giảm tải GPU.',
                    enabled: particlesEnabled,
                    onToggle: () => setParticlesEnabled((prev) => !prev),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-3 rounded-xl bg-studio-950 border border-studio-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200">{item.label}</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.enabled}
                      onClick={item.onToggle}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        item.enabled ? 'bg-indigo-600' : 'bg-studio-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          item.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              {/* TTS Microservice Control Card */}
              <div className="p-3.5 sm:p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        ttsStatus?.online ? 'bg-emerald-500/10 text-emerald-400' : 'bg-studio-800 text-slate-400'
                      }`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-semibold text-slate-200">TTS Microservice (Coqui & SRT)</h4>
                      <p className="text-[11px] text-slate-400">Dịch vụ Python tổng hợp giọng nói & subtitle (Port {APP_PORTS.tts})</p>
                    </div>
                  </div>
                  <div data-testid="tts-status-badge" className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                    {ttsStatus?.online ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                        Đang Chạy (Online)
                      </span>
                    ) : ttsStatus?.status === 'starting' || startTTSMutation.isPending ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-950/60 text-amber-400 border border-amber-500/30 whitespace-nowrap">
                        <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                        Đang khởi động...
                      </span>
                    ) : ttsStatus?.status === 'stopping' || stopTTSMutation.isPending ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-950/60 text-rose-400 border border-rose-500/30 whitespace-nowrap">
                        <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                        Đang tắt & giải phóng VRAM...
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-studio-800 text-slate-400 border border-studio-700 whitespace-nowrap">
                        Đã Tắt (Offline)
                      </span>
                    )}
                  </div>
                </div>

                {/* Status info & GPU memory if online */}
                {ttsStatus?.online && (
                  <div className="p-3 bg-studio-900/80 rounded-lg border border-studio-800/80 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Thiết bị xử lý (Hardware):</span>
                      <span className="font-semibold text-slate-200">
                        {ttsStatus.gpu?.device_name || (ttsStatus.gpu?.available ? 'NVIDIA GPU' : 'CPU Mode')}
                      </span>
                    </div>
                    {ttsStatus.gpu?.available && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Bộ nhớ GPU VRAM:</span>
                        <span className="font-mono text-indigo-300">
                          {ttsStatus.gpu.vram_allocated_mb ?? 0} MB dùng / {ttsStatus.gpu.vram_reserved_mb ?? 0} MB cấp phát
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Action feedback message */}
                {ttsActionMessage && (
                  <p className="text-[11px] text-indigo-300 font-medium">{ttsActionMessage}</p>
                )}

                {/* Action Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  {!ttsStatus?.online ? (
                    <>
                      {/* Launch Mode Selector */}
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-[11px] text-slate-400">Khởi chạy qua:</span>
                        <button
                          type="button"
                          onClick={() => setTtsMode('bat')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            ttsMode === 'bat'
                              ? 'bg-indigo-600 text-white border-indigo-500'
                              : 'bg-studio-900 text-slate-400 border-studio-800 hover:text-white'
                          }`}
                        >
                          run.bat (Python)
                        </button>
                        <button
                          type="button"
                          onClick={() => setTtsMode('docker')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            ttsMode === 'docker'
                              ? 'bg-indigo-600 text-white border-indigo-500'
                              : 'bg-studio-900 text-slate-400 border-studio-800 hover:text-white'
                          }`}
                        >
                          Docker
                        </button>
                      </div>

                      <button
                        type="button"
                        data-testid="tts-start-btn"
                        onClick={handleStartTTS}
                        disabled={startTTSMutation.isPending || ttsStatus?.status === 'starting'}
                        className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-50 shadow-sm shadow-emerald-600/20 whitespace-nowrap shrink-0"
                      >
                        {startTTSMutation.isPending || ttsStatus?.status === 'starting' ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>Bật TTS Microservice</span>
                      </button>
                    </>
                  ) : (
                    <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="text-[11px] text-slate-400 leading-relaxed">
                        Tắt service khi không dùng để giải phóng bộ nhớ GPU VRAM cho các tác vụ khác.
                      </span>
                      <button
                        type="button"
                        data-testid="tts-stop-btn"
                        onClick={handleStopTTS}
                        disabled={stopTTSMutation.isPending || ttsStatus?.status === 'stopping'}
                        className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors disabled:opacity-50 shadow-sm shadow-rose-600/20 whitespace-nowrap shrink-0"
                      >
                        {stopTTSMutation.isPending || ttsStatus?.status === 'stopping' ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Power className="w-3.5 h-3.5" />
                        )}
                        <span>Tắt TTS & Giải Phóng VRAM</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Outputs Cache & Clear Data Section */}
                <div className="pt-2.5 border-t border-studio-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-1 min-w-0">
                    <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-[11px] text-slate-400">Dung lượng data outputs:</span>
                    <span className="font-mono text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                      {outputsInfo?.sizeFormatted || '0 B'}
                    </span>
                    <span className="text-[10px] text-slate-500 whitespace-nowrap">
                      ({outputsInfo?.fileCount || 0} file)
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleClearOutputs}
                    disabled={clearOutputsMutation.isPending || !outputsInfo?.fileCount}
                    title={
                      outputsInfo?.fileCount
                        ? 'Xoá các file âm thanh và phụ đề tạm trong outputs để giải phóng bộ nhớ'
                        : 'Thư mục outputs đang trống'
                    }
                    className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-medium bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/30 text-rose-300 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    {clearOutputsMutation.isPending ? (
                      <RefreshCw className="w-3 h-3 animate-spin text-rose-400" />
                    ) : (
                      <Trash2 className="w-3 h-3 text-rose-400" />
                    )}
                    <span>{clearOutputsMutation.isPending ? 'Đang xoá...' : 'Clear Data Outputs'}</span>
                  </button>
                </div>

                {clearResultMessage && (
                  <p className="text-[10px] text-emerald-400 font-medium italic">
                    {clearResultMessage}
                  </p>
                )}

                {/* Real-time Process Log Terminal Block */}
                <div className="pt-2.5 border-t border-studio-800/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 min-w-0">
                      <Terminal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate">Log Tiến Trình TTS & Báo Lỗi:</span>
                      <span className="text-[10px] font-normal text-slate-500 font-mono whitespace-nowrap shrink-0">
                        ({ttsLogs.length} dòng)
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyLogs}
                        disabled={ttsLogs.length === 0}
                        title="Sao chép toàn bộ log"
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-slate-400 hover:text-white bg-studio-900 border border-studio-800 hover:bg-studio-800 transition-colors disabled:opacity-40"
                      >
                        {isLogsCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400 font-medium">Đã copy</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleClearLogs}
                        disabled={ttsLogs.length === 0 || clearLogsMutation.isPending}
                        title="Xoá màn hình log"
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-slate-400 hover:text-white bg-studio-900 border border-studio-800 hover:bg-studio-800 transition-colors disabled:opacity-40"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>

                  {/* Terminal Code Viewer */}
                  <div
                    ref={logContainerRef}
                    className="w-full h-36 max-h-48 overflow-y-auto bg-black/90 border border-studio-800/90 rounded-lg p-2.5 font-mono text-[11px] leading-relaxed select-text space-y-0.5"
                  >
                    {ttsLogs.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-600 text-[11px] italic">
                        Chưa có log tiến trình. Nhấn "Bật TTS Microservice" để bắt đầu ghi nhận log.
                      </div>
                    ) : (
                      ttsLogs.map((line, idx) => {
                        const isError =
                          line.includes('[LỖI') ||
                          line.includes('Error') ||
                          line.includes('Traceback') ||
                          line.includes('FAILED') ||
                          line.includes('Exception');
                        const isWarn = line.includes('WARNING') || line.includes('CẢNH BÁO');
                        const isSuccess =
                          line.includes('thành công') ||
                          line.includes('online') ||
                          line.includes('Application startup complete') ||
                          line.includes('Uvicorn running');

                        return (
                          <div
                            key={idx}
                            className={`whitespace-pre-wrap break-all ${
                              isError
                                ? 'text-rose-400 font-semibold'
                                : isWarn
                                ? 'text-amber-300'
                                : isSuccess
                                ? 'text-emerald-400'
                                : 'text-slate-300'
                            }`}
                          >
                            {line}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Google Flow Image Microservice Control Card */}
              <div className="p-3.5 sm:p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        flowStatus?.online ? 'bg-emerald-500/10 text-emerald-400' : 'bg-studio-800 text-slate-400'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-semibold text-slate-200">Google Flow Image Microservice</h4>
                      <p className="text-[11px] text-slate-400">Dịch vụ tự động sinh ảnh qua Google Flow & Chrome Profile (Port {APP_PORTS.flowImage.profile1}/{APP_PORTS.flowImage.profile2})</p>
                    </div>
                  </div>
                  <div data-testid="tts-status-badge" className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                    {flowStatus?.online ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                        Đang Chạy (Online)
                      </span>
                    ) : flowStatus?.status === 'starting' || startFlowMutation.isPending ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-950/60 text-amber-400 border border-amber-500/30 whitespace-nowrap">
                        <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                        Đang khởi động...
                      </span>
                    ) : flowStatus?.status === 'stopping' || stopFlowMutation.isPending ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-950/60 text-rose-400 border border-rose-500/30 whitespace-nowrap">
                        <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                        Đang tắt...
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-studio-800 text-slate-400 border border-studio-700 whitespace-nowrap">
                        Đã Tắt (Offline)
                      </span>
                    )}
                  </div>
                </div>

                {flowActionMessage && (
                  <p className="text-[11px] text-indigo-300 font-medium">{flowActionMessage}</p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                  {!flowStatus?.online ? (
                    <>
                      <span className="text-[11px] text-slate-400">
                        Khởi chạy qua <code className="text-slate-300">run.bat</code> (Playwright + Chrome Profile)
                      </span>
                      <button
                        type="button"
                        onClick={handleStartFlow}
                        disabled={startFlowMutation.isPending || flowStatus?.status === 'starting'}
                        className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-50 shadow-sm shadow-emerald-600/20 whitespace-nowrap shrink-0"
                      >
                        {startFlowMutation.isPending || flowStatus?.status === 'starting' ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>Bật Flow Image Service</span>
                      </button>
                    </>
                  ) : (
                    <div className="w-full flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleOpenFlowAuth}
                        disabled={isOpeningFlowAuth}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-studio-800 hover:bg-studio-700 border border-studio-700 text-sky-300 transition-colors disabled:opacity-50"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{isOpeningFlowAuth ? 'Đang mở...' : 'Mở Chrome đăng nhập'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleStopFlow}
                        disabled={stopFlowMutation.isPending || flowStatus?.status === 'stopping'}
                        className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors disabled:opacity-50 shadow-sm shadow-rose-600/20 whitespace-nowrap shrink-0"
                      >
                        {stopFlowMutation.isPending || flowStatus?.status === 'stopping' ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Power className="w-3.5 h-3.5" />
                        )}
                        <span>Tắt Flow Image Service</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Flow Logs Viewer */}
                <div className="pt-2.5 border-t border-studio-800/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
                      <Terminal className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Log Tiến Trình Flow Image:</span>
                      <span className="text-[10px] font-normal text-slate-500">({flowLogs.length} dòng)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => clearFlowLogsMutation.mutate()}
                      disabled={flowLogs.length === 0 || clearFlowLogsMutation.isPending}
                      className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-slate-400 hover:text-white bg-studio-900 border border-studio-800 hover:bg-studio-800 transition-colors disabled:opacity-40"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Xóa</span>
                    </button>
                  </div>
                  <div className="w-full h-24 overflow-y-auto bg-black/90 border border-studio-800/90 rounded-lg p-2 font-mono text-[11px] leading-relaxed select-text space-y-0.5 text-slate-300">
                    {flowLogs.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-600 text-[11px] italic">
                        Chưa có log tiến trình. Nhấn "Bật Flow Image Service" để bắt đầu ghi nhận log.
                      </div>
                    ) : (
                      flowLogs.map((line, idx) => (
                        <div key={idx} className="whitespace-pre-wrap break-all">
                          {line}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* System Diagnostics Box */}
              <div className="p-3.5 bg-studio-950 rounded-xl border border-studio-800 space-y-2">
                <h4 className="text-xs font-semibold text-slate-300">Thông tin chẩn đoán phần mềm</h4>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-500">MongoDB: </span>
                    <span className={systemStatus?.mongoConnected ? 'text-emerald-400' : 'text-rose-400'}>
                      {systemStatus?.mongoConnected ? 'Đã kết nối' : 'Mất kết nối'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">FFmpeg: </span>
                    <span className={systemStatus?.ffmpegAvailable ? 'text-emerald-400' : 'text-amber-400'}>
                      {systemStatus?.ffmpegAvailable ? 'Khả dụng' : 'Không tìm thấy'}
                    </span>
                  </div>
                  <div className="col-span-2 text-slate-400 truncate">
                    <span className="text-slate-500">FFmpeg binary: </span>
                    <span className="font-mono">{systemStatus?.ffmpegPath || 'Chưa cài đặt vào /bin hoặc PATH'}</span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-studio-800 transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving || isLoadingSettings}
              className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50 shadow-md shadow-indigo-600/20"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu Thay Đổi'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
