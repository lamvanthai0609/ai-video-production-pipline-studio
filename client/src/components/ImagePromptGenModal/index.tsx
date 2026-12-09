import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  FileText,
  Save,
  Copy,
  Check,
  RefreshCw,
  Subtitles,
  ScrollText,
  RotateCcw,
  Layers,
  Download,
  PartyPopper,
} from 'lucide-react';
import {
  usePromptsQuery,
  useGenerateImagePromptsMutation,
  useContinueImagePromptsMutation,
  useImagePromptsSessionQuery,
  useProjectFileContentQuery,
  useSaveProjectFileContentMutation,
} from '../../lib/hook/queries/index.js';
import {
  getGenerateImagePromptsStreamUrl,
  IBatchInfo,
} from '../../lib/service/api.js';

interface ImagePromptGenModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectTitle: string;
  onSuccess: () => void;
}

export const ImagePromptGenModal: React.FC<ImagePromptGenModalProps> = ({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  onSuccess,
}) => {
  // 1. Local states
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [modelName, setModelName] = useState('gemini-3.5-flash');
  const [customPrompt, setCustomPrompt] = useState('');
  const [generatedContent, setGeneratedContent] = useState('');
  const [continuationInput, setContinuationInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSavedNotice, setIsSavedNotice] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamStatusMsg, setStreamStatusMsg] = useState<string | null>(null);
  const [batchInfo, setBatchInfo] = useState<IBatchInfo>({
    currentBatch: 0,
    totalBatches: 0,
    timestampsInfo: '',
    isFinished: false,
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // 2. Query & Mutation hooks
  const { data: templates = [] } = usePromptsQuery();
  const generatePromptsMutation = useGenerateImagePromptsMutation();
  const continuePromptsMutation = useContinueImagePromptsMutation();
  const saveProjectFileContentMutation = useSaveProjectFileContentMutation();

  // Load existing session state (if available)
  const { data: sessionData } = useImagePromptsSessionQuery(isOpen && projectId ? projectId : null);

  // Read existing files for context display
  const { data: existingPrompts } = useProjectFileContentQuery(
    isOpen && projectId ? projectId : null,
    'image_prompts.txt'
  );
  const { data: scriptFile } = useProjectFileContentQuery(
    isOpen && projectId ? projectId : null,
    'script.txt'
  );
  const { data: srtFile } = useProjectFileContentQuery(
    isOpen && projectId ? projectId : null,
    'subtitles.srt'
  );

  // 3. Effects: auto-select template
  useEffect(() => {
    if (templates.length > 0 && !selectedTemplateId) {
      const imgTemplate = templates.find((p) => p.category === 'IMAGE_PROMPT');
      if (imgTemplate) {
        setSelectedTemplateId(imgTemplate._id);
      } else {
        setSelectedTemplateId(templates[0]._id);
      }
    }
  }, [templates, selectedTemplateId]);

  // Restore session data when modal opens
  useEffect(() => {
    if (sessionData?.exists && sessionData.content) {
      setGeneratedContent(sessionData.content);
      if (sessionData.batchInfo) {
        setBatchInfo(sessionData.batchInfo);
      }
    } else if (existingPrompts?.content && !generatedContent) {
      setGeneratedContent(existingPrompts.content);
    }
  }, [sessionData, existingPrompts?.content]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setIsSavedNotice(false);
    }
  }, [isOpen]);

  // 4. Parse scenes from generatedContent
  const parsedScenes = useMemo(() => {
    if (!generatedContent) return [];
    const regex = /(\d+)_\[?(\d{4})\]?-([^\s:]+)\.(jpg|jpeg|png|webp)(?::|\s+-|\s+)?(.*)/gi;
    const scenes: { index: string; timestamp: string; filename: string; prompt: string }[] = [];
    let match;
    while ((match = regex.exec(generatedContent)) !== null) {
      scenes.push({
        index: match[1],
        timestamp: match[2],
        filename: `${match[1]}_[${match[2]}]-${match[3]}.${match[4]}`,
        prompt: match[5] || '',
      });
    }
    return scenes;
  }, [generatedContent]);

  const totalScenesCount = parsedScenes.length;
  const lastScene = totalScenesCount > 0 ? parsedScenes[totalScenesCount - 1] : null;

  // 5. Handlers
  const handleGenerateAllBatches = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isStreaming) return;

    setErrorMsg(null);
    setIsSavedNotice(false);
    setIsStreaming(true);
    setStreamStatusMsg('Đang phân tích SRT và khởi tạo các batch...');
    setBatchInfo({ currentBatch: 0, totalBatches: 0, timestampsInfo: '', isFinished: false });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(getGenerateImagePromptsStreamUrl(projectId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptTemplateId: selectedTemplateId || undefined,
          customPrompt: customPrompt.trim() || undefined,
          modelName,
          batchSize: 20,
        }),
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
          const evt = JSON.parse(line.slice(5).trim());

          if (evt.type === 'start') {
            setStreamStatusMsg(evt.message || `Đang xử lý ${evt.totalBatches} batch...`);
            setBatchInfo((prev) => ({
              ...prev,
              totalBatches: evt.totalBatches || 0,
            }));
          } else if (evt.type === 'progress') {
            if (typeof evt.content === 'string') {
              setGeneratedContent(evt.content);
            }
            setBatchInfo({
              currentBatch: evt.currentBatch || 0,
              totalBatches: evt.totalBatches || 0,
              timestampsInfo: evt.timestampsInfo || '',
              isFinished: false,
            });
            setStreamStatusMsg(
              evt.message || `Batch ${evt.currentBatch}/${evt.totalBatches} (${evt.totalScenes} phân cảnh)`
            );
            setTimeout(() => {
              if (textareaRef.current) {
                textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
              }
            }, 50);
          } else if (evt.type === 'done') {
            if (typeof evt.content === 'string') {
              setGeneratedContent(evt.content);
            }
            if (evt.batchInfo) {
              setBatchInfo(evt.batchInfo);
            }
            setStreamStatusMsg(evt.message || 'Hoàn tất toàn bộ các batch!');
            setIsSavedNotice(true);
            onSuccess();
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'Lỗi khi tạo prompt ảnh từ SRT');
          }
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg(err?.message || 'Lỗi khi tạo prompt ảnh từ SRT');
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleNextBatch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (continuePromptsMutation.isPending) return;

    try {
      setErrorMsg(null);
      setIsSavedNotice(false);
      const userMessage = continuationInput.trim() || 'next';

      const res = await continuePromptsMutation.mutateAsync({
        projectId,
        data: {
          message: userMessage,
          modelName,
        },
      });

      setGeneratedContent(res.content);
      if (res.batchInfo) {
        setBatchInfo(res.batchInfo);
      }
      setContinuationInput('');
      setIsSavedNotice(true);
      onSuccess();

      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
        }
      }, 100);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi render batch tiếp theo');
    }
  };

  const handleReset = () => {
    if (window.confirm('Bạn có chắc muốn xóa phiên chat hiện tại và bắt đầu render lại từ Batch 1 (Cảnh 001) không?')) {
      setGeneratedContent('');
      setBatchInfo({
        currentBatch: 0,
        totalBatches: 0,
        timestampsInfo: '',
        isFinished: false,
      });
      setErrorMsg(null);
      setIsSavedNotice(false);
    }
  };

  const handleManualSave = async () => {
    if (!generatedContent.trim()) {
      setErrorMsg('Nội dung prompts đang trống');
      return;
    }
    try {
      setErrorMsg(null);
      await saveProjectFileContentMutation.mutateAsync({
        projectId,
        filename: 'image_prompts.txt',
        content: generatedContent.trim(),
      });
      setIsSavedNotice(true);
      onSuccess();
      setTimeout(() => setIsSavedNotice(false), 4000);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi lưu image_prompts.txt');
    }
  };

  const handleDownloadTxt = () => {
    if (!generatedContent.trim()) return;
    const blob = new Blob([generatedContent.trim()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `image_prompts_${projectTitle.replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1EA0-\u1EF9]+/g, '_')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopy = () => {
    if (!generatedContent) return;
    navigator.clipboard.writeText(generatedContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen) return null;

  const isGenerating = isStreaming || generatePromptsMutation.isPending;
  const isContinuing = continuePromptsMutation.isPending;
  const isSaving = saveProjectFileContentMutation.isPending;

  const hasScript = Boolean(scriptFile?.content?.trim());
  const hasSrt = Boolean(srtFile?.content?.trim());

  const currentBatchNum = batchInfo.currentBatch || (totalScenesCount > 0 ? Math.ceil(totalScenesCount / 20) : 0);
  const totalBatchesNum = batchInfo.totalBatches || 0;
  const nextBatchNum = currentBatchNum + 1;
  const isAllDelivered = batchInfo.isFinished || (totalBatchesNum > 0 && currentBatchNum >= totalBatchesNum);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-5xl shadow-2xl flex flex-col h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800 bg-studio-950/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-purple-600/25">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 bg-purple-950/60 px-2 py-0.5 rounded border border-purple-500/20">
                  Bước 4
                </span>
                <h3 className="text-sm font-semibold text-white">
                  Render Prompt Ảnh Theo Từng Đợt (Batch 20 Khung Hình)
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Dự án: <span className="text-slate-200 font-medium">{projectTitle}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="bg-studio-900 border border-studio-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-purple-500 font-mono"
            >
              <option value="gemini-3.5-flash">Gemini 3.5 Flash (Khuyên dùng)</option>
              <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
              <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
            </select>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body: Two Columns */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden divide-y md:divide-y-0 md:divide-x divide-studio-800">
          {/* Left Column: Context, Batch Controls & Prompts */}
          <div className="flex-1 flex flex-col h-full overflow-y-auto p-5 space-y-4 bg-studio-950/30">
            {errorMsg && (
              <div className="p-3 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs text-rose-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Context Verification Card */}
            <div className="p-3.5 bg-studio-900/80 rounded-xl border border-studio-800 space-y-2">
              <span className="text-[11px] font-semibold text-slate-300 block">
                Ngữ cảnh tự động nạp từ các bước trước:
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div
                  className={`p-2 rounded-lg border flex items-center gap-2 ${
                    hasScript
                      ? 'bg-indigo-950/40 border-indigo-500/30 text-indigo-300'
                      : 'bg-studio-950 border-studio-800 text-slate-500'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5 shrink-0" />
                  <div className="truncate text-[11px]">
                    <span className="font-semibold">Bước 1 (script.txt):</span>{' '}
                    {hasScript ? 'Đã có kịch bản gốc' : 'Chưa có kịch bản'}
                  </div>
                </div>

                <div
                  className={`p-2 rounded-lg border flex items-center gap-2 ${
                    hasSrt
                      ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                      : 'bg-studio-950 border-studio-800 text-rose-400'
                  }`}
                >
                  <Subtitles className="w-3.5 h-3.5 shrink-0" />
                  <div className="truncate text-[11px]">
                    <span className="font-semibold">Bước 3 (subtitles.srt):</span>{' '}
                    {hasSrt ? 'Đã có timecode SRT' : 'Chưa có SRT!'}
                  </div>
                </div>
              </div>
            </div>

            {/* Prompt Template & Style Setting */}
            <div className="bg-studio-900/60 p-4 rounded-xl border border-studio-800 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Mẫu Prompt Sinh Ảnh (Part 2 - Nhớ Context):
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  disabled={isGenerating || isContinuing}
                  className="w-full bg-studio-950 border border-studio-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  {templates
                    .filter((t) => t.category === 'IMAGE_PROMPT' || t.category === 'GENERAL')
                    .map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Yêu cầu phong cách nghệ thuật / Bổ sung (Tùy chọn):
                </label>
                <textarea
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  placeholder="Ví dụ: Phong cách tả thực điện ảnh (Cinematic realism), ánh sáng tự nhiên kịch tính, tỉ lệ 16:9, phong cách tiền sử hoang dã..."
                  rows={2}
                  disabled={isGenerating || isContinuing}
                  className="w-full bg-studio-950 border border-studio-800 rounded-lg p-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>
            </div>

            {/* BATCH RENDER WORKFLOW CONTROLLER */}
            <div className="bg-gradient-to-b from-studio-900/90 to-studio-950/80 p-4 rounded-xl border border-purple-500/20 shadow-md space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-purple-400" />
                  <span className="text-xs font-semibold text-white">
                    Tiến Trình Phiên Chat & Render Theo Đợt
                  </span>
                </div>
                {totalScenesCount > 0 && (
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={isGenerating || isContinuing}
                    className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-400 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Làm lại từ Batch 1</span>
                  </button>
                )}
              </div>

              {/* Status Display Card */}
              {isStreaming ? (
                <div
                  data-testid="image-prompts-batch-progress"
                  className="p-3.5 bg-purple-950/30 rounded-xl border border-purple-500/40 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-purple-300 font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        Đang chạy Batch {batchInfo.currentBatch}/{batchInfo.totalBatches || '?'}
                      </span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-200 border border-purple-500/30">
                      {totalScenesCount} phân cảnh
                    </span>
                  </div>
                  {batchInfo.totalBatches > 0 && (
                    <div className="w-full h-1.5 bg-studio-900 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round((batchInfo.currentBatch / batchInfo.totalBatches) * 100))}%`,
                        }}
                      />
                    </div>
                  )}
                  {streamStatusMsg && (
                    <p className="text-[11px] text-slate-300">{streamStatusMsg}</p>
                  )}
                </div>
              ) : totalScenesCount === 0 ? (
                <div className="p-3 bg-studio-950/60 rounded-xl border border-studio-800 text-xs text-slate-300 space-y-1">
                  <div className="flex items-center gap-1.5 text-purple-300 font-medium">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Sẵn sàng phân tích SRT</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Hệ thống sẽ tách SRT thành từng <b>batch 20 cues</b>, gọi Gemini theo chuẩn JSON có kiểm tra khớp 1–1 và tự động chạy nối tiếp toàn bộ các batch.
                  </p>
                </div>
              ) : isAllDelivered ? (
                /* Completion Card */
                <div
                  data-testid="image-prompts-completed-status"
                  className="p-3.5 bg-emerald-950/40 rounded-xl border border-emerald-500/40 text-xs space-y-2"
                >
                  <div className="flex items-center gap-2 text-emerald-300 font-semibold text-xs">
                    <PartyPopper className="w-4 h-4 text-emerald-400" />
                    <span>Đã hoàn thành toàn bộ phân cảnh cho video!</span>
                  </div>
                  <p className="text-[11px] text-emerald-200/80">
                    Tất cả các mốc thời gian từ đầu đến cuối SRT đã được phủ sóng đầy đủ ({totalScenesCount} phân cảnh qua {currentBatchNum} batch).
                  </p>
                </div>
              ) : (
                /* In-Progress Card */
                <div
                  data-testid="image-prompts-batch-progress"
                  className="p-3 bg-studio-950/70 rounded-xl border border-purple-500/30 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-300 font-medium">
                      Tiến độ:{' '}
                      <b className="text-purple-300">
                        Batch {currentBatchNum} {totalBatchesNum > 0 ? `of ${totalBatchesNum}` : ''}
                      </b>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      {totalScenesCount} phân cảnh
                    </span>
                  </div>
                  {batchInfo.timestampsInfo && (
                    <div className="text-[11px] text-slate-400">
                      Mốc thời gian đợt vừa qua: <span className="text-slate-200 font-mono">{batchInfo.timestampsInfo}</span>
                    </div>
                  )}
                  {lastScene && (
                    <div className="text-[11px] text-slate-300 bg-studio-900/80 p-2 rounded-lg border border-studio-800 font-mono truncate">
                      <span className="text-purple-400 font-semibold">Cảnh cuối:</span> {lastScene.filename}
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              {totalScenesCount === 0 || isStreaming ? (
                <button
                  type="button"
                  data-testid="image-prompts-generate-btn"
                  onClick={() => handleGenerateAllBatches()}
                  disabled={isGenerating || isContinuing || !hasSrt}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-lg shadow-purple-600/30 disabled:opacity-50 transition-all hover:scale-[1.01]"
                >
                  {isGenerating ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {isGenerating
                      ? `Đang Render Batch ${batchInfo.currentBatch}/${batchInfo.totalBatches || '?'}...`
                      : '✨ Tự Động Render Toàn Bộ Prompts Từ SRT (Batch 20)'}
                  </span>
                </button>
              ) : isAllDelivered ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="image-prompts-save-btn"
                    onClick={handleManualSave}
                    disabled={isSaving}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/25 transition-all hover:scale-[1.01]"
                  >
                    {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>📦 Gom Lại & Lưu Toàn Bộ Prompts (image_prompts.txt)</span>
                  </button>

                  <button
                    type="button"
                    data-testid="image-prompts-generate-btn"
                    onClick={() => handleGenerateAllBatches()}
                    disabled={isGenerating || !hasSrt}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-purple-300 hover:text-white bg-purple-950/30 hover:bg-purple-900/40 border border-purple-500/30 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Render Lại Toàn Bộ Từ SRT</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadTxt}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-studio-800 hover:bg-studio-700 border border-studio-700 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Tải File .txt Về Máy</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => handleNextBatch()}
                    disabled={isGenerating || isContinuing}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white shadow-lg shadow-emerald-600/25 disabled:opacity-50 transition-all hover:scale-[1.01]"
                  >
                    {isContinuing ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                    <span>
                      {isContinuing
                        ? `Gemini Đang Render Batch ${nextBatchNum}...`
                        : `➡️ Next (Batch ${nextBatchNum}${totalBatchesNum > 0 ? ' of ' + totalBatchesNum : ''})`}
                    </span>
                  </button>

                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-400">
                      Ghi chú thêm cho đợt tiếp theo (Tùy chọn, để trống sẽ gửi "next"):
                    </label>
                    <input
                      type="text"
                      value={continuationInput}
                      onChange={(e) => setContinuationInput(e.target.value)}
                      placeholder="Ví dụ: 'Tập trung vào biểu cảm căng thẳng', 'Bổ sung cận cảnh'..."
                      disabled={isContinuing}
                      className="w-full bg-studio-950 border border-studio-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Clean Accumulated Preview & Result */}
          <div className="flex-1 flex flex-col h-full overflow-hidden bg-studio-900/40">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-studio-800/80 bg-studio-900/80">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Nội dung image_prompts.txt (Đã gom sạch)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/10 text-purple-300 border border-purple-500/20">
                  Tổng: {totalScenesCount} phân cảnh
                </span>
              </div>

              <div className="flex items-center gap-2">
                {isSavedNotice && (
                  <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3 h-3" /> Đã lưu
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  disabled={!generatedContent.trim()}
                  title="Tải file text về máy"
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white bg-studio-800 hover:bg-studio-700 rounded-lg border border-studio-700 transition-colors disabled:opacity-40"
                >
                  <Download className="w-3 h-3" />
                  <span>Tải .txt</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!generatedContent}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white bg-studio-800 hover:bg-studio-700 rounded-lg border border-studio-700 transition-colors disabled:opacity-40"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Đã copy' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Textarea */}
            <div className="flex-1 p-4 overflow-hidden flex flex-col">
              <textarea
                ref={textareaRef}
                value={generatedContent}
                onChange={(e) => setGeneratedContent(e.target.value)}
                placeholder="Danh sách prompt ảnh chuẩn 001_[MMSS]-ten-file.jpg sẽ xuất hiện tại đây sau khi sinh..."
                className="w-full flex-1 bg-studio-950 border border-studio-800 rounded-xl p-3.5 text-xs text-slate-100 font-mono leading-relaxed placeholder-slate-600 focus:outline-none focus:border-purple-500 resize-none overflow-y-auto"
              />
            </div>

            {/* Note & Regex guide */}
            <div className="px-4 py-2 border-t border-studio-800/80 bg-studio-950/40 text-[11px] text-slate-400 flex items-center justify-between">
              <div>
                💡 Định dạng chuẩn: <code className="text-purple-300 font-mono font-semibold">001_[0000]-name.jpg: [Prompt chi tiết]</code>
              </div>
              {currentBatchNum > 0 && (
                <span className="text-slate-400 text-[10px]">
                  {isAllDelivered ? 'Đã hoàn tất toàn bộ' : `Đang ở Batch ${currentBatchNum}${totalBatchesNum > 0 ? '/' + totalBatchesNum : ''}`}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-studio-800 bg-studio-950">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
          >
            Đóng
          </button>

          <div className="flex items-center gap-3">
            {totalScenesCount > 0 && (
              <span className="text-xs text-slate-400 hidden sm:inline">
                Sẵn sàng lưu <b className="text-white">{totalScenesCount}</b> phân cảnh vào dự án
              </span>
            )}
            <button
              type="button"
              onClick={handleManualSave}
              disabled={isSaving || !generatedContent.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-600/30 transition-all disabled:opacity-50"
            >
              {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSaving ? 'Đang Lưu...' : '💾 Lưu Prompts Vào Dự Án (image_prompts.txt)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
