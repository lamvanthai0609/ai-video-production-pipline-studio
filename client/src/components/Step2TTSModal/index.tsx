import React, { useState, useEffect } from 'react';
import {
  X,
  Play,
  RotateCcw,
  Upload,
  Volume2,
  FileText,
  Clock,
  Sparkles,
  Save,
  Download,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Sliders,
  Layers,
} from 'lucide-react';
import {
  IActiveTtsTask,
  ITTSModelItem,
} from '../../lib/interface/index.js';
import {
  getProjectFileContent,
  synthesizeTTS,
  cancelTTSTask,
  getTTSStreamUrl,
  getTTSSrtText,
  applyTTSOutputToProject,
} from '../../lib/service/api.js';
import {
  useTTSStatusQuery,
  useStartTTSMutation,
  useTTSModelsQuery,
  useTTSSpeakersQuery,
} from '../../lib/hook/queries/index.js';
import { AudioWaveformPlayer } from '../AudioWaveformPlayer/index.js';
import { TtsLoudnessControl } from '../TtsLoudnessControl/index.js';
import { TtsProviderSwitcher } from '../TtsProviderSwitcher/index.js';

interface Step2TTSModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectTitle: string;
  activeTask: IActiveTtsTask | null;
  setActiveTask: React.Dispatch<React.SetStateAction<IActiveTtsTask | null>>;
  onSuccessSaved: () => void;
}

export const Step2TTSModal: React.FC<Step2TTSModalProps> = ({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  activeTask,
  setActiveTask,
  onSuccessSaved,
}) => {
  // 1. Local States
  const [scriptContent, setScriptContent] = useState('');
  const [selectedModel, setSelectedModel] = useState('vieneu/v3-turbo');
  const [selectedSpeaker, setSelectedSpeaker] = useState('Ngọc Huyền');
  const [pauseDuration, setPauseDuration] = useState(0.25);
  const [enableLoudness, setEnableLoudness] = useState(false);
  const [targetLufs, setTargetLufs] = useState(-14);
  const [enableChunking, setEnableChunking] = useState(true);
  const [chunkSizeWords, setChunkSizeWords] = useState(2500);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  const [isLoadingScript, setIsLoadingScript] = useState(false);
  const [isStartingProcess, setIsStartingProcess] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [srtPreviewText, setSrtPreviewText] = useState<string | null>(null);

  // 2. TTS Microservice & Models Queries
  const { data: ttsStatus } = useTTSStatusQuery();
  const isTtsOnline = Boolean(ttsStatus?.online);
  const startTTSMutation = useStartTTSMutation();
  const { data: modelsData = [], isLoading: isLoadingModels } = useTTSModelsQuery(
    isOpen && isTtsOnline
  );
  const models: ITTSModelItem[] = Array.isArray(modelsData) ? modelsData : [];

  const currentModelMeta = models.find((m) => m.name === selectedModel);
  const { data: rawSpeakersData = [], isLoading: isLoadingSpeakers } = useTTSSpeakersQuery(
    currentModelMeta?.is_multi_speaker ? selectedModel : undefined,
    isOpen && isTtsOnline
  );
  const speakersData: string[] = Array.isArray(rawSpeakersData) ? rawSpeakersData : [];

  // Auto-select first real model & speaker once loaded from TTS service
  useEffect(() => {
    if (models.length > 0 && !models.some((m) => m.name === selectedModel)) {
      setSelectedModel(models[0].name);
    }
  }, [models, selectedModel]);

  useEffect(() => {
    if (speakersData.length > 0 && !speakersData.includes(selectedSpeaker)) {
      setSelectedSpeaker(speakersData[0]);
    }
  }, [speakersData, selectedSpeaker]);

  // 3. Load Project Script when modal opens and not running a task
  useEffect(() => {
    if (isOpen && projectId && !scriptContent && !activeTask) {
      loadOriginalScript();
    }
  }, [isOpen, projectId]);

  // Load SRT preview when task completes
  useEffect(() => {
    if (activeTask?.status === 'completed' && activeTask.taskId && !srtPreviewText) {
      getTTSSrtText(activeTask.taskId)
        .then((res) => {
          setSrtPreviewText(res.data);
        })
        .catch(() => {});
    }
  }, [activeTask?.status, activeTask?.taskId]);

  const loadOriginalScript = async () => {
    setIsLoadingScript(true);
    setActionMessage(null);
    try {
      const res = await getProjectFileContent(projectId, 'script.txt');
      setScriptContent(res.data.content || '');
      setUploadedFile(null);
    } catch (_err) {
      setActionMessage({
        type: 'error',
        text: 'Chưa tìm thấy file script.txt trong thư mục dự án. Bạn có thể nhập kịch bản hoặc tải file .txt lên.',
      });
    } finally {
      setIsLoadingScript(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedFile(file);
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        setScriptContent(text || '');
        setActionMessage({ type: 'info', text: `Đã nạp nội dung từ file: ${file.name}` });
      };
      reader.readAsText(file);
    }
  };

  const handleStartSynthesis = async () => {
    if (!scriptContent.trim() && !uploadedFile) {
      setActionMessage({ type: 'error', text: 'Vui lòng cung cấp nội dung kịch bản cần đọc.' });
      return;
    }

    if (!ttsStatus?.online) {
      setActionMessage({ type: 'error', text: 'TTS Microservice đang tắt. Vui lòng bật service trước.' });
      return;
    }

    setIsStartingProcess(true);
    setActionMessage(null);
    setSrtPreviewText(null);

    try {
      const formData = new FormData();
      if (uploadedFile) {
        formData.append('file', uploadedFile);
      } else {
        formData.append('text', scriptContent.trim());
      }
      formData.append('model', selectedModel);
      if (currentModelMeta?.is_multi_speaker && selectedSpeaker) {
        formData.append('speaker', selectedSpeaker);
      }
      formData.append('pause_duration', String(pauseDuration));
      if (enableLoudness) {
        formData.append('target_lufs', String(targetLufs));
      }
      formData.append('enable_chunking', String(enableChunking));
      formData.append('chunk_size_words', String(chunkSizeWords));
      formData.append('output_format', 'mp3');

      const res = await synthesizeTTS(formData);
      const taskId = res.data.task_id;

      // Set active task state (persists across modal closes)
      setActiveTask({
        projectId,
        taskId,
        status: 'pending',
        progress: 0,
        currentSentence: 0,
        totalSentences: 0,
        modelUsed: selectedModel,
      });

      setActionMessage({
        type: 'info',
        text: 'Đã bắt đầu tạo âm thanh. Tiến trình đang chạy ngầm đa luồng.',
      });
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err.response?.data?.error || 'Lỗi khi bắt đầu tạo âm thanh',
      });
    } finally {
      setIsStartingProcess(false);
    }
  };

  const handleCancelTask = async () => {
    if (!activeTask?.taskId) return;
    setIsCancelling(true);
    try {
      await cancelTTSTask(activeTask.taskId);
      setActiveTask((prev) =>
        prev
          ? {
              ...prev,
              status: 'cancelled',
              error: 'Tác vụ đã bị hủy bởi người dùng.',
            }
          : null
      );
      setActionMessage({ type: 'info', text: 'Đã hủy tác vụ tạo audio.' });
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err.response?.data?.error || 'Lỗi khi gửi yêu cầu hủy',
      });
    } finally {
      setIsCancelling(false);
    }
  };

  const handleApplyToProject = async () => {
    if (!activeTask?.taskId || activeTask.status !== 'completed') return;

    setIsApplying(true);
    setActionMessage(null);
    try {
      await applyTTSOutputToProject(projectId, activeTask.taskId);
      setActionMessage({
        type: 'success',
        text: 'Đã lưu thành công audio.wav và subtitles.srt vào dự án!',
      });
      onSuccessSaved();
      setTimeout(() => {
        onClose();
        setActiveTask(null);
      }, 1000);
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err.response?.data?.error || 'Lỗi khi lưu kết quả vào dự án',
      });
    } finally {
      setIsApplying(false);
    }
  };

  if (!isOpen) return null;

  const isTaskProcessing = Boolean(
    activeTask && (activeTask.status === 'pending' || activeTask.status === 'processing')
  );
  const isTaskCompleted = activeTask?.status === 'completed';
  const isTaskFailed = activeTask?.status === 'failed';
  const isTaskCancelled = activeTask?.status === 'cancelled';

  // Stats calculation (tiếng Việt đọc tự nhiên ~225 từ/phút = ~3.75 từ/giây)
  const charCount = scriptContent.length;
  const wordCount = scriptContent.trim() ? scriptContent.trim().split(/\s+/).length : 0;
  const estimatedSeconds = Math.round(wordCount / 3.75);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-white">Tạo Audio & SRT Tự Động (Coqui TTS)</h2>
                {isTaskProcessing && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                    Đang xử lý ngầm
                  </span>
                )}
                {isTaskCompleted && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    Hoàn thành
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 font-mono truncate max-w-md">
                Dự án: {projectTitle}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            title="Đóng (Tiến trình vẫn tiếp tục chạy ngầm)"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          <TtsProviderSwitcher compact />

          {/* TTS Service Offline Warning Banner */}
          {!ttsStatus?.online && ttsStatus?.provider !== 'colab' && (
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  TTS Microservice đang tắt. Vui lòng bật service để bắt đầu quá trình tạo âm thanh.
                </span>
              </div>
              <button
                type="button"
                onClick={() => startTTSMutation.mutate('bat')}
                disabled={startTTSMutation.isPending}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-black transition-colors disabled:opacity-50 shrink-0"
              >
                {startTTSMutation.isPending ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Bật TTS Service Ngay</span>
              </button>
            </div>
          )}

          {/* Action Message Alert */}
          {actionMessage && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                actionMessage.type === 'success'
                  ? 'bg-emerald-950/40 border border-emerald-500/30 text-emerald-400'
                  : actionMessage.type === 'error'
                  ? 'bg-rose-950/40 border border-rose-500/30 text-rose-400'
                  : 'bg-indigo-950/40 border border-indigo-500/30 text-indigo-300'
              }`}
            >
              {actionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : actionMessage.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </div>
          )}

          {/* Section 1: Kịch bản (Script Textarea) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-indigo-400" />
                <span>Nội dung kịch bản lời bình (Voiceover Script)</span>
              </label>

              <div className="flex items-center gap-2">
                {/* Upload File Button */}
                <label className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-studio-800 hover:bg-studio-700 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer transition-colors border border-studio-700">
                  <Upload className="w-3 h-3 text-sky-400" />
                  <span>{uploadedFile ? uploadedFile.name : 'Tải file .txt'}</span>
                  <input
                    type="file"
                    data-testid="tts-script-file-input"
                    accept=".txt,text/plain"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                {/* Reload Original Script */}
                <button
                  type="button"
                  data-testid="tts-reload-script-btn"
                  onClick={loadOriginalScript}
                  disabled={isLoadingScript}
                  title="Nạp lại từ script.txt gốc của dự án"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-studio-800 hover:bg-studio-700 text-[11px] font-medium text-slate-300 hover:text-white transition-colors border border-studio-700"
                >
                  <RotateCcw className={`w-3 h-3 ${isLoadingScript ? 'animate-spin' : ''}`} />
                  <span>Nạp lại gốc</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <textarea
                data-testid="tts-script-textarea"
                value={scriptContent}
                onChange={(e) => setScriptContent(e.target.value)}
                disabled={isTaskProcessing}
                placeholder="Nhập hoặc dán nội dung kịch bản cần chuyển thành giọng nói tại đây..."
                rows={7}
                className="w-full bg-studio-950 border border-studio-700 rounded-xl p-3.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors font-mono leading-relaxed disabled:opacity-60 resize-y"
              />
            </div>

            {/* Script Counter & Estimate */}
            <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
              <div className="flex items-center gap-3">
                <span>
                  Ký tự: <strong className="text-slate-200">{charCount}</strong>
                </span>
                <span>
                  Số từ: <strong className="text-slate-200">{wordCount}</strong>
                </span>
              </div>
              <div className="flex items-center gap-1 text-slate-400">
                <Clock className="w-3 h-3 text-slate-500" />
                <span>
                  Thời lượng ước tính: ~<strong>{estimatedSeconds}s</strong> ({Math.round(estimatedSeconds / 60)} phút)
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Cấu hình TTS (Model, Speaker, Pause) - Chỉ hiển thị khi TTS Service đang chạy */}
          {isTtsOnline && (
            <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                <span>Cấu hình mô hình giọng đọc & Khoảng nghỉ</span>
              </div>

              {isLoadingModels ? (
                <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                  <span>Đang tải danh sách mô hình & giọng đọc từ TTS Service...</span>
                </div>
              ) : models.length === 0 ? (
                <div className="py-2 text-xs text-amber-400">
                  Chưa tải được danh sách mô hình từ TTS Service.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Model Selection */}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Mô hình Voice (Model)
                    </label>
                    <select
                      data-testid="tts-model-select"
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      disabled={isTaskProcessing}
                      className="w-full bg-studio-900 border border-studio-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {models.map((m) => (
                        <option key={m.name} value={m.name}>
                          {m.name.split('/').pop()?.toUpperCase()} ({m.description})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Speaker Selection */}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Giọng đọc (Speaker ID)
                    </label>
                    {currentModelMeta?.is_multi_speaker ? (
                      isLoadingSpeakers ? (
                        <div className="flex items-center gap-1.5 bg-studio-900/60 border border-studio-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-400">
                          <RefreshCw className="w-3 h-3 animate-spin text-indigo-400" />
                          <span>Đang tải giọng đọc...</span>
                        </div>
                      ) : speakersData.length === 0 ? (
                        <div className="bg-studio-900/60 border border-studio-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-500">
                          Chưa có danh sách giọng đọc
                        </div>
                      ) : (
                        <select
                          data-testid="tts-speaker-select"
                          value={selectedSpeaker}
                          onChange={(e) => setSelectedSpeaker(e.target.value)}
                          disabled={isTaskProcessing}
                          className="w-full bg-studio-900 border border-studio-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {speakersData.map((spk) => (
                            <option key={spk} value={spk}>
                              Giọng: {spk} {spk === 'p225' ? '(Nữ chuẩn Anh)' : spk === 'p226' ? '(Nam chuẩn Anh)' : ''}
                            </option>
                          ))}
                        </select>
                      )
                    ) : (
                      <div className="bg-studio-900/60 border border-studio-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-500">
                        Đơn giọng (Mặc định)
                      </div>
                    )}
                  </div>

                  {/* Pause Duration */}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Khoảng nghỉ giữa các câu ({pauseDuration}s)
                    </label>
                    <input
                      type="range"
                      min="0.1"
                      max="0.8"
                      step="0.05"
                      value={pauseDuration}
                      onChange={(e) => setPauseDuration(parseFloat(e.target.value))}
                      disabled={isTaskProcessing}
                      className="w-full h-2 bg-studio-800 rounded-lg appearance-none cursor-pointer accent-indigo-500 disabled:opacity-50 mt-1"
                    />
                  </div>
                </div>
              )}

            {/* Loudness Normalization Option */}
            <TtsLoudnessControl
              enabled={enableLoudness}
              targetLufs={targetLufs}
              disabled={isTaskProcessing}
              onToggle={setEnableLoudness}
              onChangeLufs={setTargetLufs}
            />

            {/* Chunking / Batching Options */}
            <div className="p-3 bg-studio-900/60 rounded-xl border border-studio-800 space-y-2 mt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-start sm:items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enableChunking}
                    onChange={(e) => setEnableChunking(e.target.checked)}
                    disabled={isTaskProcessing}
                    className="w-4 h-4 rounded border-studio-700 bg-studio-950 text-indigo-600 focus:ring-indigo-500 cursor-pointer mt-0.5 sm:mt-0"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-200">
                      Tự động chia nhỏ kịch bản (Chunking) & Xuất MP3
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      Tự lưu checkpoint từng phần; tránh mất dữ liệu nếu gặp sự cố, tự ghép thành 1 file MP3 tổng nhẹ (~75MB).
                    </span>
                  </div>
                </label>

                {enableChunking && (
                  <div className="flex items-center gap-2 pl-6 sm:pl-0">
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">Độ dài phần:</span>
                    <select
                      value={chunkSizeWords}
                      onChange={(e) => setChunkSizeWords(Number(e.target.value))}
                      disabled={isTaskProcessing}
                      className="bg-studio-950 border border-studio-700 rounded-lg px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                    >
                      <option value={1500}>~1.500 từ (~6-7 phút)</option>
                      <option value={2500}>~2.500 từ (~10-12 phút - Khuyên dùng)</option>
                      <option value={4000}>~4.000 từ (~16-18 phút)</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
            </div>
          )}

          {/* Section 3: Tiến trình chạy (Realtime Progress) */}
          {activeTask && (
            <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {isTaskProcessing && <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />}
                  {isTaskCompleted && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                  {isTaskFailed && <XCircle className="w-4 h-4 text-rose-400" />}
                  {isTaskCancelled && <AlertTriangle className="w-4 h-4 text-slate-400" />}

                  <span className="text-xs font-semibold text-slate-200">
                    {isTaskProcessing
                      ? `Đang đọc câu ${activeTask.currentSentence} / ${activeTask.totalSentences || '...'}`
                      : isTaskCompleted
                      ? 'Đã hoàn tất tổng hợp âm thanh & xuất file phụ đề!'
                      : isTaskCancelled
                      ? 'Tác vụ đã bị hủy.'
                      : 'Xử lý thất bại.'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {activeTask.totalChunks && activeTask.totalChunks > 1 && (
                    <span className="text-[11px] font-mono text-indigo-300 bg-indigo-950/80 px-2 py-0.5 rounded border border-indigo-500/20">
                      Phần: {activeTask.currentChunk || 1}/{activeTask.totalChunks}
                    </span>
                  )}

                  <span className="font-mono text-xs font-bold text-indigo-400">
                    {activeTask.progress}%
                  </span>

                  {isTaskProcessing && (
                    <button
                      type="button"
                      onClick={handleCancelTask}
                      disabled={isCancelling}
                      className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-500/30 text-rose-300 text-[11px] font-medium transition-colors disabled:opacity-50"
                    >
                      {isCancelling ? 'Đang hủy...' : 'Hủy tiến trình'}
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-studio-900 rounded-full h-2 overflow-hidden border border-studio-800">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    isTaskCompleted
                      ? 'bg-emerald-500'
                      : isTaskFailed || isTaskCancelled
                      ? 'bg-rose-500'
                      : 'bg-gradient-to-r from-indigo-500 to-sky-400 animate-pulse'
                  }`}
                  style={{ width: `${Math.max(activeTask.progress, 3)}%` }}
                />
              </div>

              {isTaskProcessing && (
                <p className="text-[11px] text-slate-400 italic">
                  💡 Bạn có thể đóng cửa sổ này bất cứ lúc nào; hệ thống sẽ tiếp tục chạy ngầm và lưu checkpoint từng phần.
                </p>
              )}

              {isTaskFailed && activeTask.error && (
                <p className="text-[11px] text-rose-400 font-mono">{activeTask.error}</p>
              )}
            </div>
          )}

          {/* Section 4: Review Player & Subtitles Preview (Khi hoàn thành) */}
          {isTaskCompleted && activeTask?.taskId && (
            <div className="p-4 bg-emerald-950/20 rounded-xl border border-emerald-500/30 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                  <Volume2 className="w-4 h-4" />
                  <span>Nghe thử kết quả âm thanh (Audio Preview)</span>
                </div>
                {activeTask.durationSeconds && (
                  <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/20">
                    Thời lượng: {activeTask.durationSeconds}s (~{Math.round(activeTask.durationSeconds / 60)} phút)
                  </span>
                )}
              </div>

              {/* Interactive Audio Streaming Player (MP3 range stream, zero RAM) */}
              <AudioWaveformPlayer
                src={getTTSStreamUrl(activeTask.taskId, 'mp3')}
                initialDuration={activeTask.durationSeconds}
              />

              {/* Subtitle Preview Box */}
              {srtPreviewText && (
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400 block">
                    Xem trước phụ đề SRT đồng bộ:
                  </span>
                  <div className="max-h-28 overflow-y-auto bg-studio-950 rounded-lg p-2.5 text-[11px] text-slate-300 font-mono border border-studio-800 leading-relaxed whitespace-pre-wrap">
                    {srtPreviewText}
                  </div>
                </div>
              )}

              {/* Download buttons for backup */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={getTTSStreamUrl(activeTask.taskId, 'mp3')}
                  download={`audio_${projectId}.mp3`}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file .mp3 (Siêu nhẹ)</span>
                </a>
                <a
                  href={getTTSStreamUrl(activeTask.taskId, 'wav')}
                  download={`audio_${projectId}.wav`}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white transition-colors border border-studio-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file .wav</span>
                </a>
                <a
                  href={getTTSStreamUrl(activeTask.taskId, 'srt')}
                  download={`subtitles_${projectId}.srt`}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white transition-colors border border-studio-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file .srt</span>
                </a>
              </div>

              {/* Individual Chunks Download List if multi-chunk */}
              {activeTask.chunksInfo && activeTask.chunksInfo.length > 1 && (
                <div className="pt-2 border-t border-studio-800/80">
                  <span className="text-[11px] font-semibold text-slate-400 block mb-1.5">
                    Tải riêng từng phân đoạn MP3:
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {activeTask.chunksInfo.map((chunk) => (
                      <a
                        key={chunk.chunk_index}
                        href={chunk.mp3_url || getTTSStreamUrl(activeTask.taskId, 'mp3')}
                        download={`audio_${projectId}_part${chunk.chunk_index}.mp3`}
                        className="px-2 py-1 rounded bg-studio-900 hover:bg-studio-850 text-slate-300 hover:text-white text-[11px] border border-studio-800 transition-colors flex items-center gap-1"
                      >
                        <span>Phần {chunk.chunk_index}</span>
                        {chunk.duration_seconds && (
                          <span className="text-slate-500 text-[10px]">
                            (~{Math.round(chunk.duration_seconds / 60)}p)
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-studio-800 bg-studio-950/60">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-studio-800 transition-colors"
          >
            {isTaskProcessing ? 'Đóng (Chạy ngầm)' : 'Đóng'}
          </button>

          <div className="flex items-center gap-3">
            {isTaskCompleted ? (
              <>
                <button
                  type="button"
                  data-testid="tts-run-btn"
                  onClick={handleStartSynthesis}
                  disabled={isStartingProcess || isTaskProcessing || !ttsStatus?.online || !scriptContent.trim()}
                  title="Tạo lại âm thanh với Model, Giọng đọc hoặc Kịch bản đã chọn"
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-studio-800 hover:bg-studio-700 text-indigo-300 hover:text-white border border-indigo-500/30 transition-all shadow-sm disabled:opacity-50"
                >
                  {isStartingProcess ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4 text-indigo-400" />
                  )}
                  <span>Tạo Lại Audio (Process)</span>
                </button>

                <button
                  type="button"
                  data-testid="tts-save-btn"
                  onClick={handleApplyToProject}
                  disabled={isApplying}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow-md shadow-emerald-600/30 disabled:opacity-50"
                >
                  {isApplying ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Lưu Audio & SRT vào Dự Án</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="tts-run-btn"
                onClick={handleStartSynthesis}
                disabled={isStartingProcess || isTaskProcessing || !ttsStatus?.online || !scriptContent.trim()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shadow-md shadow-indigo-600/30 disabled:opacity-50"
              >
                {isStartingProcess ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>Bắt Đầu Tạo Audio (Process)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
