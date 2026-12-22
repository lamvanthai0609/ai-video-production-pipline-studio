import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAtom } from 'jotai';
import { activeProjectIdAtom } from '../../atoms/index.js';
import {
  Film,
  Volume2,
  Scissors,
  Sparkles,
  Download,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Clock,
  RefreshCw,
  Eraser,
} from 'lucide-react';
import { TabVideoTools } from '../../components/TabVideoTools/index.js';
import { TabWatermarkRemover } from '../../components/TabWatermarkRemover/index.js';
import { TabPdfTts } from '../../components/TabPdfTts/index.js';
import { AudioWaveformPlayer } from '../../components/AudioWaveformPlayer/index.js';
import { TtsLoudnessControl } from '../../components/TtsLoudnessControl/index.js';
import { TtsProviderSwitcher } from '../../components/TtsProviderSwitcher/index.js';
import { CapCutEditorModal } from '../../components/CapCutEditorModal/index.js';
import {
  useTTSStatusQuery,
  useStartTTSMutation,
  useTTSModelsQuery,
  useTTSSpeakersQuery,
  useProjectsQuery,
} from '../../lib/hook/queries/index.js';
import {
  synthesizeTTS,
  getTTSTaskStatus,
  getTTSStreamUrl,
  getTTSSrtText,
} from '../../lib/service/api.js';
import { IActiveTtsTask, ITTSModelItem } from '../../lib/interface/index.js';

const DEFAULT_MODELS: ITTSModelItem[] = [
  {
    name: 'vieneu/v3-turbo',
    description: 'VieNeu-TTS v3 Turbo - 48kHz Tiếng Việt tự nhiên (25+ giọng: Ngọc Huyền, Hải Đăng, Mai Anh...)',
    is_multi_speaker: true,
    is_multi_lingual: false,
  },
  {
    name: 'tts_models/en/vctk/vits',
    description: 'VITS (109 giọng nam/nữ tiếng Anh chất lượng cao)',
    is_multi_speaker: true,
    is_multi_lingual: false,
  },
  {
    name: 'tts_models/en/ljspeech/vits',
    description: 'VITS (Giọng nữ tiếng Anh đơn giọng - nhẹ, nhanh)',
    is_multi_speaker: false,
    is_multi_lingual: false,
  },
  {
    name: 'tts_models/multilingual/multi-dataset/xtts_v2',
    description: 'XTTS_V2 (Mô hình XTTS v2 cao cấp nhất - 16+ ngôn ngữ, Voice Cloning)',
    is_multi_speaker: true,
    is_multi_lingual: true,
  },
];

// Quick TTS Studio Sub-component
const QuickTTSStudio: React.FC = () => {
  const { data: ttsStatus, refetch: refetchStatus } = useTTSStatusQuery({ refetchInterval: 5000 });
  const startTtsMutation = useStartTTSMutation();

  const [textInput, setTextInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('vieneu/v3-turbo');
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const [pauseDuration, setPauseDuration] = useState(0.25);
  const [enableLoudness, setEnableLoudness] = useState(false);
  const [targetLufs, setTargetLufs] = useState(-14);

  const [activeTask, setActiveTask] = useState<IActiveTtsTask | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [generatedSrt, setGeneratedSrt] = useState<string | null>(null);

  const { data: serverModels = [] } = useTTSModelsQuery();
  const models = serverModels.length > 0 ? serverModels : DEFAULT_MODELS;

  const { data: speakerList = [], isLoading: isLoadingSpeakers } = useTTSSpeakersQuery(selectedModel);

  // Set default speaker when speaker list loads
  useEffect(() => {
    if (speakerList && speakerList.length > 0) {
      if (!selectedSpeaker || !speakerList.includes(selectedSpeaker)) {
        setSelectedSpeaker(speakerList[0]);
      }
    } else {
      setSelectedSpeaker('');
    }
  }, [speakerList, selectedSpeaker]);

  // Polling active task
  useEffect(() => {
    if (!activeTask?.taskId) return;
    if (activeTask.status !== 'pending' && activeTask.status !== 'processing') return;

    const interval = setInterval(async () => {
      try {
        const res = await getTTSTaskStatus(activeTask.taskId);
        const data = res.data;
        setActiveTask((prev) => {
          if (!prev || prev.taskId !== data.task_id) return prev;
          return {
            ...prev,
            status: data.status,
            progress: data.progress,
            currentSentence: data.current_sentence,
            totalSentences: data.total_sentences,
            currentChunk: data.current_chunk,
            totalChunks: data.total_chunks,
            chunksInfo: data.chunks_info,
            mp3Url: data.mp3_url,
            durationSeconds: data.duration_seconds ?? undefined,
            error: data.error ?? undefined,
          };
        });

        if (data.status === 'completed') {
          setPreviewAudioUrl(getTTSStreamUrl(activeTask.taskId, 'mp3'));
          try {
            const srtRes = await getTTSSrtText(activeTask.taskId);
            setGeneratedSrt(srtRes.data);
          } catch {
            // SRT optional
          }
        }
      } catch (err) {
        console.error('[TTS Polling Error]:', err);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTask?.taskId, activeTask?.status]);

  const handleStartService = async () => {
    try {
      await startTtsMutation.mutateAsync('bat');
      await refetchStatus();
    } catch (err: any) {
      alert(err.message || 'Lỗi khởi động TTS Service');
    }
  };

  const handleSynthesize = async () => {
    if (!textInput.trim()) {
      alert('Vui lòng nhập văn bản cần đọc');
      return;
    }

    try {
      setIsSubmitting(true);
      setPreviewAudioUrl(null);
      setGeneratedSrt(null);

      const res = await synthesizeTTS({
        text: textInput.trim(),
        model: selectedModel,
        speaker: selectedSpeaker || undefined,
        pause_duration: pauseDuration,
        enable_chunking: textInput.trim().split(/\s+/).length > 1000,
        chunk_size_words: 2500,
        output_format: 'mp3',
        target_lufs: enableLoudness ? targetLufs : undefined,
      });

      const data = res.data;
      setActiveTask({
        projectId: 'quick-tts',
        taskId: data.task_id,
        status: 'pending',
        progress: 0,
        currentSentence: 0,
        totalSentences: 1,
      });
    } catch (err: any) {
      alert(err.response?.data?.detail || err.message || 'Lỗi khi gọi tạo âm thanh');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isServerReady = ttsStatus?.online === true;

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in duration-200">
      {/* Header Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-studio-900 border border-studio-800 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-indigo-400" />
            Ghép Audio Nhanh (Local TTS Studio)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Sinh giọng đọc và file phụ đề tự động bằng mô hình AI cục bộ lưu tại{' '}
            <code className="text-indigo-300 font-mono">D:\model\audio</code>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
              isServerReady
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-950/40 border-rose-500/30 text-rose-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isServerReady ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
              }`}
            />
            <span>{isServerReady ? 'TTS Service Sẵn Sàng' : 'TTS Chưa Khởi Động'}</span>
          </div>

          {!isServerReady && ttsStatus?.provider !== 'colab' && (
            <button
              onClick={handleStartService}
              disabled={startTtsMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${startTtsMutation.isPending ? 'animate-spin' : ''}`}
              />
              <span>{startTtsMutation.isPending ? 'Đang bật...' : 'Bật TTS'}</span>
            </button>
          )}
        </div>
      </div>

      <TtsProviderSwitcher />

      {/* Model & Voice Configuration Controls */}
      <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Mô hình Voice (Model)
            </label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={!isServerReady || isSubmitting}
              className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
            >
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.description || m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Giọng đọc (Speaker ID)
            </label>
            {isLoadingSpeakers ? (
              <div className="h-9 rounded-xl bg-studio-950 border border-studio-800 flex items-center px-3 text-xs text-slate-500">
                Đang tải danh sách giọng...
              </div>
            ) : speakerList && speakerList.length > 0 ? (
              <select
                value={selectedSpeaker}
                onChange={(e) => setSelectedSpeaker(e.target.value)}
                disabled={!isServerReady || isSubmitting}
                className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
              >
                {speakerList.map((s: string) => (
                  <option key={s} value={s}>
                    Giọng: {s}
                  </option>
                ))}
              </select>
            ) : (
              <div className="h-9 rounded-xl bg-studio-950 border border-studio-800 flex items-center px-3 text-xs text-slate-400">
                Đơn giọng (Mặc định)
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Khoảng nghỉ câu ({pauseDuration}s)
              </label>
            </div>
            <input
              type="range"
              min="0.05"
              max="1.5"
              step="0.05"
              value={pauseDuration}
              onChange={(e) => setPauseDuration(parseFloat(e.target.value))}
              disabled={!isServerReady || isSubmitting}
              className="w-full accent-indigo-500 mt-2 cursor-pointer"
            />
          </div>
        </div>

        <TtsLoudnessControl
          enabled={enableLoudness}
          targetLufs={targetLufs}
          disabled={!isServerReady || isSubmitting}
          onToggle={setEnableLoudness}
          onChangeLufs={setTargetLufs}
        />
      </div>

      {/* Textarea Input */}
      <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-300 flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-400" />
            Nội dung kịch bản văn bản cần chuyển thành giọng nói
          </label>
          <span className="text-[11px] font-mono text-slate-400">
            {textInput.length} ký tự
          </span>
        </div>

        <textarea
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder="Nhập hoặc dán nội dung văn bản tiếng Việt hoặc tiếng Anh vào đây... Ví dụ: Xin chào các bạn, chào mừng các bạn đến với kênh AI Video Studio."
          rows={7}
          disabled={!isServerReady || isSubmitting}
          className="w-full bg-studio-950 border border-studio-800 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors resize-y leading-relaxed"
        />

        <div className="flex items-center justify-between pt-2">
          <button
            onClick={() => setTextInput('')}
            disabled={!textInput || isSubmitting}
            className="px-3 py-1.5 rounded-lg text-slate-400 hover:text-white text-xs hover:bg-studio-800 transition-colors disabled:opacity-40"
          >
            Xóa nội dung
          </button>

          <button
            onClick={handleSynthesize}
            disabled={!isServerReady || isSubmitting || !textInput.trim()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-semibold text-xs shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Đang gửi tác vụ...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Tạo Âm Thanh & Phụ Đề</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Progress & Status Card */}
      {activeTask && (
        <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-400" />
              Tiến độ xử lý tác vụ: #{activeTask.taskId.slice(-8)}
            </span>
            <span
              className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
                activeTask.status === 'completed'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : activeTask.status === 'failed'
                  ? 'bg-rose-500/20 text-rose-400'
                  : 'bg-indigo-500/20 text-indigo-400 animate-pulse'
              }`}
            >
              {activeTask.status === 'completed'
                ? 'Hoàn thành 100%'
                : activeTask.status === 'failed'
                ? 'Thất bại'
                : `Đang render (${activeTask.currentSentence || 0}/${activeTask.totalSentences || 1} câu)`}
            </span>
          </div>

          <div className="w-full bg-studio-950 rounded-full h-2.5 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 rounded-full ${
                activeTask.status === 'completed'
                  ? 'bg-emerald-500'
                  : activeTask.status === 'failed'
                  ? 'bg-rose-500'
                  : 'bg-indigo-600'
              }`}
              style={{
                width: `${
                  activeTask.status === 'completed'
                    ? 100
                    : activeTask.progress ||
                      Math.round(
                        ((activeTask.currentSentence || 0) /
                          Math.max(activeTask.totalSentences || 1, 1)) *
                          100
                      )
                }%`,
              }}
            />
          </div>

          {activeTask.error && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{activeTask.error}</span>
            </div>
          )}
        </div>
      )}

      {/* Preview Player & SRT Output */}
      {previewAudioUrl && (
        <div className="p-5 rounded-2xl bg-studio-900 border border-emerald-500/30 space-y-4 shadow-lg shadow-emerald-500/5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Kết Quả Âm Thanh (Audio Preview)
            </h3>
            {activeTask?.durationSeconds && (
              <span className="text-xs font-mono text-emerald-400">
                Thời lượng: {activeTask.durationSeconds.toFixed(1)}s
              </span>
            )}
          </div>

          <AudioWaveformPlayer src={previewAudioUrl} />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <a
                href={activeTask?.taskId ? getTTSStreamUrl(activeTask.taskId, 'mp3') : previewAudioUrl}
                download={`tts_audio_${Date.now()}.mp3`}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition-colors shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải file MP3 (Siêu nhẹ)</span>
              </a>
              <a
                href={activeTask?.taskId ? getTTSStreamUrl(activeTask.taskId, 'wav') : previewAudioUrl}
                download={`tts_audio_${Date.now()}.wav`}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white font-medium text-xs transition-colors border border-studio-700"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải file WAV</span>
              </a>
            </div>

            {generatedSrt && (
              <button
                onClick={() => {
                  const blob = new Blob([generatedSrt], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `subtitle_${Date.now()}.srt`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-indigo-300 hover:text-white border border-studio-700 font-medium text-xs transition-colors shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải file Phụ đề (.srt)</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// CapCut Studio Tool Sub-component
const CapCutStudioToolView: React.FC = () => {
  const { data: projects = [], isLoading } = useProjectsQuery();
  const [globalActiveProjectId] = useAtom(activeProjectIdAtom);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(globalActiveProjectId || '');
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0]._id);
    }
  }, [projects, selectedProjectId]);

  const currentSelectedProject = projects.find((p) => p._id === selectedProjectId);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="p-8 rounded-3xl bg-studio-900 border border-studio-800 text-center select-none shadow-xl">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-xl shadow-indigo-500/20 mx-auto mb-4">
          <Film className="w-8 h-8" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold mb-3">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>CapCut Studio Sẵn Sàng</span>
        </div>

        <h2 className="text-xl font-bold text-white mb-2">Trình Dựng & Ghép Video Kiểu CapCut</h2>
        <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed mb-6">
          Chỉnh sửa video trực quan dạng multi-track timeline giống CapCut: kéo thả sắp xếp phân cảnh,
          co giãn thời lượng hiển thị từng ảnh, xem trước live canvas đồng bộ âm thanh và xuất video thành phẩm (final_video.mp4).
        </p>

        {/* Project Selector */}
        <div className="max-w-md mx-auto p-4 rounded-2xl bg-studio-950/80 border border-studio-800 mb-6 text-left space-y-3">
          <label className="text-xs font-semibold text-slate-300 block">Chọn dự án để mở trong CapCut Studio:</label>
          {isLoading ? (
            <div className="text-xs text-slate-500">Đang tải danh sách dự án...</div>
          ) : projects.length === 0 ? (
            <div className="text-xs text-amber-400">Chưa có dự án nào trong hệ thống. Hãy tạo dự án trước.</div>
          ) : (
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-studio-700 text-xs font-medium text-white focus:outline-none focus:border-indigo-500"
            >
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.title} ({p.slug})
                </option>
              ))}
            </select>
          )}

          {currentSelectedProject && (
            <div className="text-[11px] text-slate-400 pt-2 border-t border-studio-850 flex items-center justify-between">
              <span>Mã dự án: <span className="font-mono text-slate-300">{currentSelectedProject.slug}</span></span>
              <span className="text-emerald-400 font-medium">Sẵn sàng dựng</span>
            </div>
          )}
        </div>

        <button
          onClick={() => setIsEditorOpen(true)}
          disabled={!selectedProjectId}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white text-sm font-bold shadow-xl shadow-indigo-600/30 transition-all hover:scale-[1.02] disabled:opacity-50"
        >
          <Film className="w-4 h-4" />
          <span>Mở Trình Dựng Video CapCut Studio</span>
        </button>
      </div>

      {isEditorOpen && currentSelectedProject && (
        <CapCutEditorModal
          isOpen={isEditorOpen}
          onClose={() => setIsEditorOpen(false)}
          projectId={currentSelectedProject._id}
          projectTitle={currentSelectedProject.title}
          targetStep="final_video"
        />
      )}
    </div>
  );
};

export const ToolsPage: React.FC = () => {
  const { subTool } = useParams<{ subTool: string }>();
  const navigate = useNavigate();

  // Normalize active tool tab
  const activeTool = subTool || 'video-by-image';

  return (
    <div className="w-full">
      {/* Sub Navigation Bar for Tools */}
      <div className="border-b border-studio-800/80 bg-studio-950/70 px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto scrollbar-none">
          <button
            onClick={() => navigate('/tool/video-by-image')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 ${
              activeTool === 'video-by-image'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-white hover:bg-studio-800'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Video Ghép Ảnh Thô</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              Có sẵn
            </span>
          </button>

          <button
            onClick={() => navigate('/tool/tts')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 ${
              activeTool === 'tts'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-white hover:bg-studio-800'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>Ghép Audio Nhanh (TTS)</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              Có sẵn
            </span>
          </button>

          <button
            onClick={() => navigate('/tool/video-cut')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 ${
              activeTool === 'video-cut'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-white hover:bg-studio-800'
            }`}
          >
            <Scissors className="w-4 h-4" />
            <span>Cắt Nối Video (CapCut)</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              Có sẵn
            </span>
          </button>

          <button
            onClick={() => navigate('/tool/remove-watermark')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 ${
              activeTool === 'remove-watermark'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-white hover:bg-studio-800'
            }`}
          >
            <Eraser className="w-4 h-4" />
            <span>Xóa Logo AI</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              Mới
            </span>
          </button>

          <button
            onClick={() => navigate('/tool/pdf-tts')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 ${
              activeTool === 'pdf-tts'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-white hover:bg-studio-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>PDF Truyện → TTS</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              Mới
            </span>
          </button>
        </div>
      </div>

      {/* Main Tool Content */}
      <div className="p-6">
        {activeTool === 'video-by-image' && <TabVideoTools initialAction="raw-slideshow" />}
        {activeTool === 'tts' && <QuickTTSStudio />}
        {activeTool === 'video-cut' && <CapCutStudioToolView />}
        {activeTool === 'remove-watermark' && <TabWatermarkRemover />}
        {activeTool === 'pdf-tts' && <TabPdfTts />}
      </div>
    </div>
  );
};

export default ToolsPage;
