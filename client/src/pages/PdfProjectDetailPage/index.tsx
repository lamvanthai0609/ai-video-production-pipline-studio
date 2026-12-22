import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  FolderOpen,
  Search,
  CheckSquare,
  Square,
  Volume2,
  Play,
  Square as StopIcon,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Sparkles,
  ChevronRight,
  RotateCcw,
  Layers,
  Film,
  Save,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  getPdfProjectById,
  updatePdfProject,
  analyzePdfFile,
  getPdfChapterText,
  checkPdfExportedChapters,
  startPdfBatchExport,
  getPdfBatchExportStatus,
  cancelPdfBatchExport,
  mergePdfProjectChapters,
  createVideoProjectFromPdfMerged,
  getPdfProjectStreamAudioUrl,
  openFolderInExplorer,
  IPdfProject,
  IPdfAnalyzeResult,
  IPdfChapterItem,
  IPdfTextCleanOptions,
  IPdfBatchExportJob,
  IPdfProjectTtsConfig,
} from '../../lib/service/api.js';
import {
  useTTSStatusQuery,
  useStartTTSMutation,
  useTTSModelsQuery,
  useTTSSpeakersQuery,
} from '../../lib/hook/queries/index.js';
import { TtsLoudnessControl } from '../../components/TtsLoudnessControl/index.js';
import { TtsProviderSwitcher } from '../../components/TtsProviderSwitcher/index.js';

const CHAPTERS_PAGE_SIZE = 150;

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PdfProjectDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<IPdfProject | null>(null);
  const [isLoadingProject, setIsLoadingProject] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const hydratedRef = useRef(false);

  // Config states (hydrated from DB & auto-saved)
  const [detectionMode, setDetectionMode] = useState<'auto' | 'outline' | 'regex'>('auto');
  const [customRegex, setCustomRegex] = useState('');
  const [cleanOptions, setCleanOptions] = useState<IPdfTextCleanOptions>({});
  const [ttsConfig, setTtsConfig] = useState<IPdfProjectTtsConfig>({
    model: 'vieneu/v3-turbo',
    speaker: '',
    pauseDuration: 0.25,
    enableLoudness: false,
    targetLufs: -14,
    outputFormat: 'mp3',
    exportSrt: false,
  });
  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});

  // PDF Analysis
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [pdfInfo, setPdfInfo] = useState<IPdfAnalyzeResult | null>(null);

  // Chapters & Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(CHAPTERS_PAGE_SIZE);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState('10');
  const [nextBatchCount, setNextBatchCount] = useState('10');
  const [hideExported, setHideExported] = useState(false);
  const [exportedMap, setExportedMap] = useState<Record<number, string>>({});

  // Active Chapter Preview
  const [activeChapter, setActiveChapter] = useState<IPdfChapterItem | null>(null);
  const [isLoadingText, setIsLoadingText] = useState(false);
  const [chapterText, setChapterText] = useState('');
  const [chapterStats, setChapterStats] = useState({ words: 0, chars: 0, pages: 0 });
  const [customPatternInput, setCustomPatternInput] = useState('');

  // TTS & Batch Export
  const { data: ttsStatus, refetch: refetchTtsStatus } = useTTSStatusQuery({ refetchInterval: 5000 });
  const startTtsMutation = useStartTTSMutation();
  const { data: serverModels = [] } = useTTSModelsQuery();
  const { data: speakerList = [] } = useTTSSpeakersQuery(ttsConfig.model);

  const [activeJob, setActiveJob] = useState<IPdfBatchExportJob | null>(null);
  const [isStartingExport, setIsStartingExport] = useState(false);

  // Merge Audio & Video Project Creation
  const [mergeName, setMergeName] = useState('Tap_01');
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [creatingVideoForId, setCreatingVideoForId] = useState<string | null>(null);

  const chaptersOutputDir = project ? `${project.folderPath}\\pdf_chapters` : '';

  // Load project from DB on mount
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const load = async () => {
      try {
        setIsLoadingProject(true);
        const res = await getPdfProjectById(id);
        if (cancelled) return;
        const p = res.data;
        setProject(p);
        setDetectionMode(p.detectionMode || 'auto');
        setCustomRegex(p.customRegex || '');
        setCleanOptions(p.cleanOptions || {});
        setTtsConfig(p.ttsConfig);
        setEditedTexts(p.editedTexts || {});
        hydratedRef.current = true;

        // Auto-analyze PDF
        setIsAnalyzing(true);
        const analyzeRes = await analyzePdfFile({
          filePath: p.pdfPath,
          detectionMode: p.detectionMode || 'auto',
          customRegex: p.customRegex,
          forceRefresh: false,
        });
        if (cancelled) return;
        setPdfInfo(analyzeRes.data);
        if (analyzeRes.data.chapters.length > 0) {
          setActiveChapter(analyzeRes.data.chapters[0]);
        }
      } catch (err: any) {
        if (!cancelled) {
          setAnalyzeError(err?.response?.data?.error || err?.message || 'Lỗi tải dự án PDF');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingProject(false);
          setIsAnalyzing(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Auto-save config changes (debounced)
  useEffect(() => {
    if (!id || !hydratedRef.current) return;
    setSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        await updatePdfProject(id, {
          detectionMode,
          customRegex,
          cleanOptions,
          ttsConfig,
        });
        setSaveState('saved');
      } catch {
        setSaveState('idle');
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [id, detectionMode, customRegex, cleanOptions, ttsConfig]);

  // Sync default speaker
  useEffect(() => {
    if (speakerList && speakerList.length > 0) {
      if (!ttsConfig.speaker || !speakerList.includes(ttsConfig.speaker)) {
        setTtsConfig((prev) => ({ ...prev, speaker: speakerList[0] }));
      }
    }
  }, [speakerList]);

  // Check exported chapters
  const refreshExportedMap = async (
    targetChapters?: IPdfChapterItem[],
    format?: 'mp3' | 'wav'
  ) => {
    if (!chaptersOutputDir || !(targetChapters || pdfInfo?.chapters)) return;
    try {
      const res = await checkPdfExportedChapters({
        outputDir: chaptersOutputDir,
        chapters: targetChapters || pdfInfo!.chapters,
        outputFormat: format || ttsConfig.outputFormat,
      });
      setExportedMap(res.data.exportedMap);
    } catch {
      setExportedMap({});
    }
  };

  useEffect(() => {
    if (pdfInfo && chaptersOutputDir) {
      void refreshExportedMap(pdfInfo.chapters, ttsConfig.outputFormat);
    }
  }, [pdfInfo, chaptersOutputDir, ttsConfig.outputFormat]);

  // Poll batch export job
  useEffect(() => {
    if (!activeJob?.jobId) return;
    if (activeJob.status !== 'pending' && activeJob.status !== 'processing') return;

    const timer = setInterval(async () => {
      try {
        const res = await getPdfBatchExportStatus(activeJob.jobId);
        setActiveJob(res.data);
        if (
          res.data.status === 'completed' ||
          res.data.status === 'failed' ||
          res.data.status === 'cancelled'
        ) {
          await refreshExportedMap();
        }
      } catch (err) {
        console.error('Export poll error:', err);
      }
    }, 1200);

    return () => clearInterval(timer);
  }, [activeJob?.jobId, activeJob?.status]);

  // Load active chapter text
  useEffect(() => {
    if (!pdfInfo || !activeChapter) return;
    let cancelled = false;

    const loadText = async () => {
      try {
        setIsLoadingText(true);
        const res = await getPdfChapterText({
          filePath: pdfInfo.filePath,
          startPage: activeChapter.startPage,
          endPage: activeChapter.endPage,
          startLineIndex: activeChapter.startLineIndex,
          endLineIndex: activeChapter.endLineIndex,
          cleanOptions,
        });
        if (cancelled) return;
        const savedEdit = editedTexts[String(activeChapter.index)];
        setChapterText(savedEdit !== undefined ? savedEdit : res.data.cleanedText);
        setChapterStats({
          words: res.data.wordCount,
          chars: res.data.charCount,
          pages: res.data.pageCount,
        });
      } catch (err: any) {
        if (!cancelled) {
          setChapterText(`Lỗi đọc chương: ${err?.message || 'Không xác định'}`);
        }
      } finally {
        if (!cancelled) setIsLoadingText(false);
      }
    };

    void loadText();
    return () => {
      cancelled = true;
    };
  }, [pdfInfo, activeChapter, cleanOptions]);

  const handleReanalyze = async () => {
    if (!project) return;
    try {
      setIsAnalyzing(true);
      setAnalyzeError(null);
      const res = await analyzePdfFile({
        filePath: project.pdfPath,
        detectionMode,
        customRegex,
        forceRefresh: true,
      });
      setPdfInfo(res.data);
      if (res.data.chapters.length > 0) {
        setActiveChapter(res.data.chapters[0]);
      }
    } catch (err: any) {
      setAnalyzeError(err?.response?.data?.error || 'Lỗi phân tích lại PDF');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const exportedCount = useMemo(() => {
    if (!pdfInfo) return 0;
    return pdfInfo.chapters.filter((ch) => Boolean(exportedMap[ch.index])).length;
  }, [pdfInfo, exportedMap]);

  const filteredChapters = useMemo(() => {
    if (!pdfInfo) return [];
    const q = searchQuery.trim().toLowerCase();
    return pdfInfo.chapters.filter((ch) => {
      if (hideExported && exportedMap[ch.index]) return false;
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        String(ch.index).includes(q) ||
        String(ch.startPage).includes(q)
      );
    });
  }, [pdfInfo, searchQuery, hideExported, exportedMap]);

  const visibleChapters = useMemo(
    () => filteredChapters.slice(0, visibleLimit),
    [filteredChapters, visibleLimit]
  );

  const toggleChapterSelection = (idx: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleSelectRange = () => {
    if (!pdfInfo) return;
    const from = Math.max(1, Number(rangeFrom) || 1);
    const to = Math.min(pdfInfo.chapters.length, Number(rangeTo) || from);
    const next = new Set(selectedIndices);
    for (const ch of pdfInfo.chapters) {
      if (ch.index >= from && ch.index <= to) next.add(ch.index);
    }
    setSelectedIndices(next);
  };

  const handleSelectNextUnexported = () => {
    if (!pdfInfo) return;
    const count = Math.max(1, Number(nextBatchCount) || 10);
    const unexported = pdfInfo.chapters.filter((ch) => !exportedMap[ch.index]);
    const next = new Set<number>();
    for (const ch of unexported.slice(0, count)) next.add(ch.index);
    setSelectedIndices(next);
  };

  const handleEditChapterText = (val: string) => {
    setChapterText(val);
    if (!activeChapter || !id) return;
    const key = String(activeChapter.index);
    setEditedTexts((prev) => ({ ...prev, [key]: val }));
    setSaveState('saving');
    void updatePdfProject(id, { editedTextUpdates: { [key]: val } }).then(() =>
      setSaveState('saved')
    );
  };

  const handleRestoreChapterText = async () => {
    if (!pdfInfo || !activeChapter || !id) return;
    const key = String(activeChapter.index);
    setEditedTexts((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    await updatePdfProject(id, { editedTextUpdates: { [key]: null } });
    const res = await getPdfChapterText({
      filePath: pdfInfo.filePath,
      startPage: activeChapter.startPage,
      endPage: activeChapter.endPage,
      startLineIndex: activeChapter.startLineIndex,
      endLineIndex: activeChapter.endLineIndex,
      cleanOptions,
    });
    setChapterText(res.data.cleanedText);
  };

  const exportChaptersList = async (chaptersToExport: IPdfChapterItem[], skipExisting = true) => {
    if (!pdfInfo || !chaptersOutputDir) return;
    if (!ttsStatus?.online) {
      alert('TTS Service chưa khởi động. Vui lòng bật TTS Service trước.');
      return;
    }

    const numericEditedTexts: Record<number, string> = {};
    for (const [k, v] of Object.entries(editedTexts)) {
      numericEditedTexts[Number(k)] = v;
    }

    try {
      setIsStartingExport(true);
      const res = await startPdfBatchExport({
        filePath: pdfInfo.filePath,
        chapters: chaptersToExport,
        outputDir: chaptersOutputDir,
        cleanOptions,
        ttsConfig: {
          model: ttsConfig.model,
          speaker: ttsConfig.speaker || undefined,
          pauseDuration: ttsConfig.pauseDuration,
          targetLufs: ttsConfig.enableLoudness ? ttsConfig.targetLufs : null,
          outputFormat: ttsConfig.outputFormat,
          exportSrt: ttsConfig.exportSrt,
        },
        skipExisting,
        mergeIntoSingleFile: false,
        editedTexts: numericEditedTexts,
      });
      setActiveJob(res.data);
    } catch (err: any) {
      alert(err?.response?.data?.error || 'Lỗi khởi tạo Export TTS');
    } finally {
      setIsStartingExport(false);
    }
  };

  const handleMergeSelected = async () => {
    if (!id || !pdfInfo) return;
    const selected = pdfInfo.chapters.filter((ch) => selectedIndices.has(ch.index));
    if (selected.length === 0) {
      setMergeError('Vui lòng chọn các chương đã export để ghép');
      return;
    }

    try {
      setIsMerging(true);
      setMergeError(null);
      const res = await mergePdfProjectChapters(id, {
        chapters: selected.map((c) => ({ index: c.index, title: c.title })),
        outputName: mergeName.trim() || `Tap_${selected[0].index}_${selected[selected.length - 1].index}`,
        outputFormat: ttsConfig.outputFormat,
      });
      setProject((prev) =>
        prev
          ? {
              ...prev,
              mergedAudios: [{ ...res.data, exists: true }, ...(prev.mergedAudios || [])],
            }
          : prev
      );
      setPreviewAudioUrl(getPdfProjectStreamAudioUrl(id, res.data.filePath));
    } catch (err: any) {
      setMergeError(err?.response?.data?.error || err?.message || 'Lỗi ghép audio');
    } finally {
      setIsMerging(false);
    }
  };

  const handleCreateVideoProject = async (mergedId: string) => {
    if (!id) return;
    try {
      setCreatingVideoForId(mergedId);
      const res = await createVideoProjectFromPdfMerged(id, { mergedAudioId: mergedId });
      navigate(`/project/detail/${res.data._id}`);
    } catch (err: any) {
      alert(err?.response?.data?.error || 'Không thể tạo dự án Video');
    } finally {
      setCreatingVideoForId(null);
    }
  };

  const togglePattern = (pattern: string) => {
    setCleanOptions((prev) => {
      const curr = prev.removeCustomPatterns || [];
      return {
        ...prev,
        removeCustomPatterns: curr.includes(pattern)
          ? curr.filter((p) => p !== pattern)
          : [...curr, pattern],
      };
    });
  };

  const addCustomPattern = () => {
    const val = customPatternInput.trim();
    if (!val) return;
    setCleanOptions((prev) => {
      const curr = prev.removeCustomPatterns || [];
      if (curr.includes(val)) return prev;
      return { ...prev, removeCustomPatterns: [...curr, val] };
    });
    setCustomPatternInput('');
  };

  if (isLoadingProject) {
    return (
      <div className="max-w-7xl mx-auto p-6 text-sm text-slate-400">
        Đang tải dự án PDF và cấu hình đã lưu...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="max-w-7xl mx-auto p-6 text-sm text-rose-400">
        Không tìm thấy dự án PDF.
      </div>
    );
  }

  const isJobRunning = activeJob?.status === 'pending' || activeJob?.status === 'processing';
  const selectedExportedCount = Array.from(selectedIndices).filter((idx) => exportedMap[idx]).length;

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-5">
      {/* Header */}
      <div className="bg-studio-900 border border-studio-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/pdf-projects')}
              className="p-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-indigo-400" />
                {project.title}
              </h1>
              <div className="text-[11px] text-slate-400 truncate max-w-2xl" title={project.pdfPath}>
                {project.pdfPath}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-800 text-slate-400 flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5 text-emerald-400" />
              {saveState === 'saving' ? 'Đang lưu...' : 'Đã lưu tự động'}
            </span>
            <button
              onClick={() => openFolderInExplorer(project.folderPath)}
              className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-slate-200 font-medium flex items-center gap-1.5"
            >
              <FolderOpen className="w-4 h-4 text-indigo-400" />
              Mở thư mục
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-studio-800/80">
          <select
            value={detectionMode}
            onChange={(e) => setDetectionMode(e.target.value as 'auto' | 'outline' | 'regex')}
            className="bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-slate-200"
          >
            <option value="auto">Tự động (Ưu tiên Mục lục)</option>
            <option value="outline">Chỉ dùng Mục lục (Bookmarks)</option>
            <option value="regex">Quét theo Regex</option>
          </select>

          {detectionMode === 'regex' && (
            <input
              type="text"
              value={customRegex}
              onChange={(e) => setCustomRegex(e.target.value)}
              className="flex-1 min-w-[260px] bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs font-mono text-indigo-300"
            />
          )}

          <button
            onClick={handleReanalyze}
            disabled={isAnalyzing}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
            {isAnalyzing ? 'Đang quét PDF...' : 'Quét lại PDF'}
          </button>

          {pdfInfo && (
            <div className="ml-auto flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-800 text-slate-300">
                {formatFileSize(pdfInfo.fileSizeBytes)} · {pdfInfo.numPages.toLocaleString()} trang
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-800 text-indigo-300 font-semibold">
                {pdfInfo.chapters.length.toLocaleString()} chương
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-800 text-emerald-400 font-semibold">
                {Object.keys(exportedMap).length} đã export
              </span>
            </div>
          )}
        </div>

        {analyzeError && (
          <div className="flex items-center gap-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{analyzeError}</span>
          </div>
        )}
      </div>

      {/* Main Content */}
      {pdfInfo && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* LEFT: Chapter List */}
          <div className="xl:col-span-5 bg-studio-900 border border-studio-800 rounded-2xl p-4 flex flex-col h-[820px]">
            <div className="space-y-3 pb-3 border-b border-studio-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-400" />
                  Danh sách chương ({selectedIndices.size} đã chọn)
                </h3>
                {selectedIndices.size > 0 && (
                  <button
                    onClick={() => setSelectedIndices(new Set())}
                    className="text-xs text-slate-400 hover:text-rose-400"
                  >
                    Bỏ chọn hết
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleLimit(CHAPTERS_PAGE_SIZE);
                  }}
                  placeholder="Tìm tên chương hoặc số chương..."
                  className="w-full bg-studio-950 border border-studio-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400">Từ:</span>
                <input
                  type="number"
                  min={1}
                  max={pdfInfo.chapters.length}
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(e.target.value)}
                  className="w-16 bg-studio-950 border border-studio-800 rounded-lg px-2 py-1 text-white text-center"
                />
                <span className="text-slate-400">Đến:</span>
                <input
                  type="number"
                  min={1}
                  max={pdfInfo.chapters.length}
                  value={rangeTo}
                  onChange={(e) => setRangeTo(e.target.value)}
                  className="w-16 bg-studio-950 border border-studio-800 rounded-lg px-2 py-1 text-white text-center"
                />
                <button
                  onClick={handleSelectRange}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 font-medium"
                >
                  Chọn khoảng
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400">Chọn nhanh:</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={nextBatchCount}
                  onChange={(e) => setNextBatchCount(e.target.value)}
                  className="w-14 bg-studio-950 border border-studio-800 rounded-lg px-2 py-1 text-white text-center"
                />
                <button
                  onClick={handleSelectNextUnexported}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 font-medium"
                >
                  Chương chưa export tiếp theo
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setHideExported((prev) => !prev);
                    setVisibleLimit(CHAPTERS_PAGE_SIZE);
                  }}
                  aria-pressed={hideExported}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                    hideExported
                      ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
                      : 'bg-studio-950 hover:bg-studio-800 text-slate-300 border-studio-800'
                  }`}
                >
                  {hideExported ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  {hideExported
                    ? `Đang ẩn chương đã export (${exportedCount})`
                    : `Ẩn chương đã export (${exportedCount})`}
                </button>
                <span className="text-[11px] text-slate-500">
                  Hiển thị {filteredChapters.length}/{pdfInfo.chapters.length}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto mt-3 space-y-1 pr-1">
              {visibleChapters.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-500">
                  {hideExported && !searchQuery.trim()
                    ? 'Tất cả các chương đều đã export.'
                    : 'Không tìm thấy chương phù hợp.'}
                </div>
              )}
              {visibleChapters.map((ch) => {
                const isSelected = selectedIndices.has(ch.index);
                const isActive = activeChapter?.index === ch.index;
                const exportedPath = exportedMap[ch.index];

                return (
                  <div
                    key={ch.index}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600/15 border-indigo-500/40 text-white'
                        : 'bg-studio-950/40 border-transparent hover:bg-studio-800/60 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleChapterSelection(ch.index);
                      }}
                      className="text-slate-400 hover:text-indigo-400 shrink-0"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-indigo-400" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <div
                      onClick={() => setActiveChapter(ch)}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate" title={ch.title}>
                          <span className="text-slate-500 mr-1.5">#{ch.index}</span>
                          {ch.title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Trang {ch.startPage}–{ch.endPage}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {exportedPath ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewAudioUrl(
                                getPdfProjectStreamAudioUrl(project._id, exportedPath)
                              );
                            }}
                            title="Nghe thử chương đã export"
                            className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30"
                          >
                            ▶ Đã export
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isJobRunning || isStartingExport}
                            onClick={(e) => {
                              e.stopPropagation();
                              void exportChaptersList([ch], false);
                            }}
                            title="Export riêng chương này"
                            className="text-[10px] px-2 py-0.5 rounded bg-studio-800 hover:bg-indigo-600 text-slate-300 hover:text-white transition-colors"
                          >
                            Export
                          </button>
                        )}
                        {isActive && <ChevronRight className="w-3.5 h-3.5 text-indigo-400" />}
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredChapters.length > visibleLimit && (
                <button
                  onClick={() => setVisibleLimit((prev) => prev + CHAPTERS_PAGE_SIZE)}
                  className="w-full py-2 mt-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-indigo-300 font-medium"
                >
                  Hiển thị thêm ({filteredChapters.length - visibleLimit} chương còn lại)
                </button>
              )}
            </div>
          </div>

          {/* RIGHT: Cleaning + Preview + Export + Merge */}
          <div className="xl:col-span-7 space-y-5">
            {/* Cleaning Options */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-400" />
                Tùy chọn làm sạch văn bản (Tự động lưu theo dự án)
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {[
                  ['removeStandalonePageNumbers', 'Xóa số trang đứng riêng (đầu/cuối trang)'],
                  ['mergeBrokenLines', 'Nối dòng bị ngắt giữa câu'],
                  ['collapseBlankLines', 'Gom dòng trống thừa'],
                  ['removeDecorativeLines', 'Xóa dòng trang trí (***, ---, ===)'],
                  ['removeCommas', 'Xóa tất cả dấu phẩy (,)'],
                  ['fixSplitConsonants', 'Ghép phụ âm bị tách khoảng trắng (VD: T rên → Trên)'],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean((cleanOptions as Record<string, unknown>)[key])}
                      onChange={(e) =>
                        setCleanOptions((p) => ({ ...p, [key]: e.target.checked }))
                      }
                      className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="pt-2 border-t border-studio-800/70 space-y-2">
                {pdfInfo.suggestedHeaderFooters.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {pdfInfo.suggestedHeaderFooters.map((item) => {
                      const active = (cleanOptions.removeCustomPatterns || []).includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => togglePattern(item)}
                          className={`text-[11px] px-2.5 py-1 rounded-lg border transition-colors ${
                            active
                              ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                              : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {active ? '✕ Đang xóa: ' : '+ Gợi ý: '}
                          {item}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customPatternInput}
                    onChange={(e) => setCustomPatternInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addCustomPattern();
                    }}
                    placeholder="Nhập chuỗi header/footer muốn xóa..."
                    className="flex-1 bg-studio-950 border border-studio-800 rounded-lg px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={addCustomPattern}
                    className="px-3 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-xs text-white font-medium"
                  >
                    Thêm
                  </button>
                </div>

                {(cleanOptions.removeCustomPatterns || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(cleanOptions.removeCustomPatterns || []).map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30"
                      >
                        {p}
                        <button type="button" onClick={() => togglePattern(p)} className="hover:text-white">
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Chapter Preview */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {activeChapter ? activeChapter.title : 'Chọn 1 chương'}
                  </h3>
                  {activeChapter && (
                    <div className="text-[11px] text-slate-400">
                      Trang {activeChapter.startPage}–{activeChapter.endPage} ·{' '}
                      {chapterStats.words.toLocaleString()} từ ·{' '}
                      {chapterStats.chars.toLocaleString()} ký tự
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {activeChapter && editedTexts[String(activeChapter.index)] !== undefined && (
                    <button
                      type="button"
                      onClick={handleRestoreChapterText}
                      className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Khôi phục theo bộ lọc
                    </button>
                  )}
                  {activeChapter && (
                    <button
                      type="button"
                      disabled={isJobRunning || isStartingExport}
                      onClick={() => void exportChaptersList([activeChapter], false)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      Export chương này
                    </button>
                  )}
                </div>
              </div>

              <textarea
                value={isLoadingText ? 'Đang trích xuất nội dung chương từ PDF...' : chapterText}
                onChange={(e) => handleEditChapterText(e.target.value)}
                rows={10}
                disabled={!activeChapter || isLoadingText}
                className="w-full bg-studio-950 border border-studio-800 rounded-xl p-3 text-xs leading-relaxed text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* TTS Config & Batch Export */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-indigo-400" />
                  Cấu hình TTS & Export từng chương
                </h3>
                {ttsStatus?.online ? (
                  <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {ttsStatus?.provider === 'colab' ? 'Colab TTS Online' : 'TTS Online'}
                  </span>
                ) : ttsStatus?.provider !== 'colab' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await startTtsMutation.mutateAsync('bat');
                      await refetchTtsStatus();
                    }}
                    disabled={startTtsMutation.isPending}
                    className="text-xs px-3 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {startTtsMutation.isPending ? 'Đang bật TTS...' : 'Khởi động TTS Service'}
                  </button>
                ) : null}
              </div>

              <TtsProviderSwitcher compact />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Model TTS</label>
                  <select
                    value={ttsConfig.model}
                    onChange={(e) => setTtsConfig((p) => ({ ...p, model: e.target.value }))}
                    className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-white"
                  >
                    {(serverModels.length > 0
                      ? serverModels
                      : [{ name: 'vieneu/v3-turbo' }]
                    ).map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Giọng đọc (Speaker)</label>
                  <select
                    value={ttsConfig.speaker}
                    onChange={(e) => setTtsConfig((p) => ({ ...p, speaker: e.target.value }))}
                    disabled={speakerList.length === 0}
                    className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-white disabled:opacity-50"
                  >
                    {speakerList.length === 0 ? (
                      <option value="">Mặc định</option>
                    ) : (
                      speakerList.map((sp) => (
                        <option key={sp} value={sp}>
                          {sp}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Định dạng & Nghỉ câu (s)</label>
                  <div className="flex gap-2">
                    <select
                      value={ttsConfig.outputFormat}
                      onChange={(e) =>
                        setTtsConfig((p) => ({
                          ...p,
                          outputFormat: e.target.value as 'mp3' | 'wav',
                        }))
                      }
                      className="w-24 bg-studio-950 border border-studio-800 rounded-xl px-2.5 py-2 text-white"
                    >
                      <option value="mp3">MP3</option>
                      <option value="wav">WAV</option>
                    </select>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="2"
                      value={ttsConfig.pauseDuration}
                      onChange={(e) =>
                        setTtsConfig((p) => ({ ...p, pauseDuration: Number(e.target.value) }))
                      }
                      className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                </div>
              </div>

              <TtsLoudnessControl
                enabled={ttsConfig.enableLoudness}
                targetLufs={ttsConfig.targetLufs}
                onToggle={(val) => setTtsConfig((p) => ({ ...p, enableLoudness: val }))}
                onChangeLufs={(val) => setTtsConfig((p) => ({ ...p, targetLufs: val }))}
              />

              <div className="flex items-center gap-3">
                {!isJobRunning ? (
                  <button
                    type="button"
                    onClick={() => {
                      const list = pdfInfo.chapters.filter((ch) => selectedIndices.has(ch.index));
                      void exportChaptersList(list, true);
                    }}
                    disabled={isStartingExport || selectedIndices.size === 0}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2"
                  >
                    <Play className="w-4 h-4" />
                    Export các chương đã chọn ({selectedIndices.size})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => activeJob && void cancelPdfBatchExport(activeJob.jobId)}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2"
                  >
                    <StopIcon className="w-4 h-4" />
                    Hủy Export
                  </button>
                )}
              </div>

              {activeJob && (() => {
                const currentChapter =
                  activeJob.chapters.find((c) => c.chapterIndex === activeJob.currentChapterIndex) ||
                  activeJob.chapters.find((c) => c.status === 'processing');
                const chapterPct = Math.max(0, Math.min(100, Math.round(currentChapter?.ttsProgress ?? 0)));
                const failedChapters = activeJob.chapters.filter((c) => c.status === 'failed');
                const unfinishedChapters = activeJob.chapters.filter(
                  (c) => c.status !== 'completed' && c.status !== 'skipped'
                );
                const canResume = !isJobRunning && unfinishedChapters.length > 0;
                const overallPct =
                  activeJob.totalChapters > 0
                    ? Math.min(
                        100,
                        Math.round(
                          ((activeJob.completedChapters +
                            (currentChapter?.status === 'processing' ? chapterPct / 100 : 0)) /
                            activeJob.totalChapters) *
                            100
                        )
                      )
                    : 0;
                const hasSentenceCounts =
                  typeof currentChapter?.totalSentences === 'number' && currentChapter.totalSentences > 0;

                return (
                  <div className="bg-studio-950 border border-studio-800 rounded-xl p-3 space-y-2.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-white font-semibold">
                        Tổng: {activeJob.completedChapters}/{activeJob.totalChapters} chương ({overallPct}%)
                        {failedChapters.length > 0 && (
                          <span className="ml-2 text-rose-400 font-medium">· {failedChapters.length} lỗi</span>
                        )}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                          activeJob.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : activeJob.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-400'
                              : activeJob.status === 'cancelled' || activeJob.status === 'paused'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-indigo-500/15 text-indigo-300'
                        }`}
                      >
                        {activeJob.status}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-studio-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 transition-all duration-300"
                        style={{ width: `${overallPct}%` }}
                      />
                    </div>

                    {currentChapter && currentChapter.status === 'processing' && (
                      <div className="pt-1 space-y-1.5 border-t border-studio-800/70">
                        <div className="flex justify-between gap-2 text-[11px]">
                          <span className="text-slate-300 truncate">
                            {currentChapter.title}
                          </span>
                          <span className="text-amber-300 font-semibold font-mono shrink-0">
                            {chapterPct}%
                            {hasSentenceCounts
                              ? ` (${currentChapter.currentSentence ?? 0}/${currentChapter.totalSentences} câu)`
                              : ''}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-studio-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-400 transition-all duration-300"
                            style={{ width: `${chapterPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {failedChapters.length > 0 && (
                      <div className="text-[11px] text-rose-400 truncate">
                        Lỗi gần nhất ({failedChapters[failedChapters.length - 1].title}):{' '}
                        {failedChapters[failedChapters.length - 1].error || 'Lỗi không xác định'}
                      </div>
                    )}

                    {(activeJob.pauseReason || activeJob.error) && (
                      <div
                        className={`text-xs ${
                          activeJob.status === 'paused' ? 'text-amber-300' : 'text-rose-400'
                        }`}
                      >
                        {activeJob.pauseReason || activeJob.error}
                      </div>
                    )}

                    {canResume && (
                      <button
                        type="button"
                        onClick={() => {
                          const unfinishedSet = new Set(
                            unfinishedChapters.map((c) => c.chapterIndex)
                          );
                          const list = pdfInfo.chapters.filter((ch) =>
                            unfinishedSet.has(ch.index)
                          );
                          void exportChaptersList(list, true);
                        }}
                        disabled={isStartingExport}
                        className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                      >
                        Tiếp tục các chương chưa xong ({unfinishedChapters.length})
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Merge Chapters into Single Audio */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                Ghép nhiều chương đã export thành 1 Audio duy nhất
              </h3>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={mergeName}
                  onChange={(e) => setMergeName(e.target.value)}
                  placeholder="Tên tập (VD: Tap_01_C1-10)"
                  className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={isMerging || selectedExportedCount === 0}
                  onClick={handleMergeSelected}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                >
                  {isMerging
                    ? 'Đang ghép...'
                    : `Ghép ${selectedExportedCount}/${selectedIndices.size} chương đã export`}
                </button>
              </div>

              {mergeError && (
                <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                  {mergeError}
                </div>
              )}

              {previewAudioUrl && (
                <audio controls src={previewAudioUrl} className="w-full h-10" />
              )}

              {project.mergedAudios && project.mergedAudios.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-studio-800/80">
                  <div className="text-xs font-medium text-slate-400">
                    Các tập audio đã ghép ({project.mergedAudios.length}):
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {project.mergedAudios.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{m.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {m.chapterIndices.length} chương · {m.outputFormat.toUpperCase()}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAudioUrl(getPdfProjectStreamAudioUrl(project._id, m.filePath))
                            }
                            className="px-2.5 py-1 rounded-lg bg-studio-800 hover:bg-studio-700 text-emerald-400 font-medium"
                          >
                            ▶ Nghe
                          </button>
                          <button
                            type="button"
                            disabled={creatingVideoForId === m.id}
                            onClick={() => handleCreateVideoProject(m.id)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border border-indigo-500/30 font-medium flex items-center gap-1"
                          >
                            <Film className="w-3.5 h-3.5" />
                            {creatingVideoForId === m.id ? 'Đang tạo...' : 'Tạo Dự Án Video'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PdfProjectDetailPage;
