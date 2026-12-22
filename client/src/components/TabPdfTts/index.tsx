import React, { useState, useEffect, useMemo } from 'react';
import {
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
} from 'lucide-react';
import {
  browsePdfFile,
  browsePdfOutputFolder,
  analyzePdfFile,
  getPdfChapterText,
  checkPdfExportedChapters,
  startPdfBatchExport,
  getPdfBatchExportStatus,
  cancelPdfBatchExport,
  openFolderInExplorer,
  IPdfAnalyzeResult,
  IPdfChapterItem,
  IPdfTextCleanOptions,
  IPdfBatchExportJob,
} from '../../lib/service/api.js';
import {
  useTTSStatusQuery,
  useStartTTSMutation,
  useTTSModelsQuery,
  useTTSSpeakersQuery,
} from '../../lib/hook/queries/index.js';
import { TtsLoudnessControl } from '../TtsLoudnessControl/index.js';
import { TtsProviderSwitcher } from '../TtsProviderSwitcher/index.js';

const CHAPTERS_PAGE_SIZE = 150;

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const TabPdfTts: React.FC = () => {
  // PDF source & analysis state
  const [pdfPath, setPdfPath] = useState('');
  const [detectionMode, setDetectionMode] = useState<'auto' | 'outline' | 'regex'>('auto');
  const [customRegex, setCustomRegex] = useState(
    '^(?:Quyển\\s+\\d+\\s*[-–:]\\s*)?(?:Chương|Hồi|Phần)\\s+\\d+(?:\\s*[:.\\-–].*)?$'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [pdfInfo, setPdfInfo] = useState<IPdfAnalyzeResult | null>(null);

  // Chapter list & selection state
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(CHAPTERS_PAGE_SIZE);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState('10');
  const [nextBatchCount, setNextBatchCount] = useState('10');
  const [exportedMap, setExportedMap] = useState<Record<number, string>>({});

  // Active chapter preview & opt-in cleaning options
  const [activeChapter, setActiveChapter] = useState<IPdfChapterItem | null>(null);
  const [isLoadingText, setIsLoadingText] = useState(false);
  const [chapterText, setChapterText] = useState('');
  const [chapterStats, setChapterStats] = useState<{ words: number; chars: number; pages: number }>({
    words: 0,
    chars: 0,
    pages: 0,
  });
  const [editedTexts, setEditedTexts] = useState<Record<number, string>>({});
  const [cleanOptions, setCleanOptions] = useState<IPdfTextCleanOptions>({
    removeStandalonePageNumbers: false,
    removeCustomPatterns: [],
    mergeBrokenLines: false,
    collapseBlankLines: false,
    removeDecorativeLines: false,
    removeCommas: false,
    fixSplitConsonants: false,
  });
  const [customPatternInput, setCustomPatternInput] = useState('');

  // TTS & Export settings
  const { data: ttsStatus, refetch: refetchTtsStatus } = useTTSStatusQuery({ refetchInterval: 5000 });
  const startTtsMutation = useStartTTSMutation();
  const { data: serverModels = [] } = useTTSModelsQuery();

  const [selectedModel, setSelectedModel] = useState('vieneu/v3-turbo');
  const { data: speakerList = [] } = useTTSSpeakersQuery(selectedModel);
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const [pauseDuration, setPauseDuration] = useState(0.25);
  const [enableLoudness, setEnableLoudness] = useState(false);
  const [targetLufs, setTargetLufs] = useState(-14);
  const [outputFormat, setOutputFormat] = useState<'mp3' | 'wav'>('mp3');
  const [exportSrt, setExportSrt] = useState(false);
  const [outputDir, setOutputDir] = useState('');
  const [skipExisting, setSkipExisting] = useState(true);
  const [mergeIntoSingleFile, setMergeIntoSingleFile] = useState(false);

  // Batch export job tracking
  const [activeJob, setActiveJob] = useState<IPdfBatchExportJob | null>(null);
  const [isStartingExport, setIsStartingExport] = useState(false);

  useEffect(() => {
    if (speakerList && speakerList.length > 0) {
      if (!selectedSpeaker || !speakerList.includes(selectedSpeaker)) {
        setSelectedSpeaker(speakerList[0]);
      }
    } else {
      setSelectedSpeaker('');
    }
  }, [speakerList, selectedSpeaker]);

  // Poll active batch export job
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
          if (pdfInfo && outputDir) {
            const checkRes = await checkPdfExportedChapters({
              outputDir,
              chapters: pdfInfo.chapters,
              outputFormat,
            });
            setExportedMap(checkRes.data.exportedMap);
          }
        }
      } catch (err) {
        console.error('[PDF Export Poll Error]:', err);
      }
    }, 1200);

    return () => clearInterval(timer);
  }, [activeJob?.jobId, activeJob?.status, pdfInfo, outputDir, outputFormat]);

  // Refresh exported badges when outputDir or outputFormat changes
  useEffect(() => {
    if (!pdfInfo || !outputDir.trim()) {
      setExportedMap({});
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await checkPdfExportedChapters({
          outputDir: outputDir.trim(),
          chapters: pdfInfo.chapters,
          outputFormat,
        });
        setExportedMap(res.data.exportedMap);
      } catch {
        setExportedMap({});
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [pdfInfo, outputDir, outputFormat]);

  // Reload active chapter text whenever activeChapter or cleanOptions changes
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
        const customEdited = editedTexts[activeChapter.index];
        setChapterText(customEdited !== undefined ? customEdited : res.data.cleanedText);
        setChapterStats({
          words: res.data.wordCount,
          chars: res.data.charCount,
          pages: res.data.pageCount,
        });
      } catch (err: any) {
        if (!cancelled) {
          setChapterText(`Lỗi trích xuất nội dung: ${err?.message || 'Không xác định'}`);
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

  const handleBrowsePdf = async () => {
    try {
      const res = await browsePdfFile();
      if (res.data.filePath) {
        setPdfPath(res.data.filePath);
        await handleAnalyze(res.data.filePath, false);
      }
    } catch (err: any) {
      setAnalyzeError(err?.response?.data?.error || err?.message || 'Lỗi chọn file PDF');
    }
  };

  const handleBrowseOutputFolder = async () => {
    try {
      const res = await browsePdfOutputFolder();
      if (res.data.folderPath) {
        setOutputDir(res.data.folderPath);
      }
    } catch (err: any) {
      alert(err?.response?.data?.error || 'Không thể mở hộp thoại chọn thư mục');
    }
  };

  const handleAnalyze = async (targetPath?: string, forceRefresh = false) => {
    const pathToUse = (targetPath ?? pdfPath).trim();
    if (!pathToUse) {
      setAnalyzeError('Vui lòng chọn hoặc nhập đường dẫn file PDF');
      return;
    }

    try {
      setIsAnalyzing(true);
      setAnalyzeError(null);
      const res = await analyzePdfFile({
        filePath: pathToUse,
        detectionMode,
        customRegex,
        forceRefresh,
      });

      setPdfInfo(res.data);
      setVisibleLimit(CHAPTERS_PAGE_SIZE);
      setSelectedIndices(new Set());
      setEditedTexts({});

      if (!outputDir.trim()) {
        const lastSep = Math.max(pathToUse.lastIndexOf('\\'), pathToUse.lastIndexOf('/'));
        const parentDir = lastSep > 0 ? pathToUse.slice(0, lastSep) : '';
        const baseName = res.data.fileName.replace(/\.pdf$/i, '');
        if (parentDir) {
          setOutputDir(`${parentDir}\\${baseName}_audio`);
        }
      }

      if (res.data.chapters.length > 0) {
        setActiveChapter(res.data.chapters[0]);
      } else {
        setActiveChapter(null);
      }
    } catch (err: any) {
      setAnalyzeError(err?.response?.data?.error || err?.message || 'Lỗi khi phân tích file PDF');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const filteredChapters = useMemo(() => {
    if (!pdfInfo) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return pdfInfo.chapters;
    return pdfInfo.chapters.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        String(ch.index).includes(q) ||
        String(ch.startPage).includes(q)
    );
  }, [pdfInfo, searchQuery]);

  const visibleChapters = useMemo(
    () => filteredChapters.slice(0, visibleLimit),
    [filteredChapters, visibleLimit]
  );

  const toggleChapterSelection = (chapterIndex: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(chapterIndex)) {
        next.delete(chapterIndex);
      } else {
        next.add(chapterIndex);
      }
      return next;
    });
  };

  const handleSelectRange = () => {
    if (!pdfInfo) return;
    const from = Math.max(1, Number(rangeFrom) || 1);
    const to = Math.min(pdfInfo.chapters.length, Number(rangeTo) || from);
    const next = new Set(selectedIndices);
    for (const ch of pdfInfo.chapters) {
      if (ch.index >= from && ch.index <= to) {
        next.add(ch.index);
      }
    }
    setSelectedIndices(next);
  };

  const handleSelectNextUnexported = () => {
    if (!pdfInfo) return;
    const count = Math.max(1, Number(nextBatchCount) || 10);
    const unexported = pdfInfo.chapters.filter((ch) => !exportedMap[ch.index]);
    const next = new Set<number>();
    for (const ch of unexported.slice(0, count)) {
      next.add(ch.index);
    }
    setSelectedIndices(next);
  };

  const toggleSuggestedPattern = (pattern: string) => {
    setCleanOptions((prev) => {
      const current = prev.removeCustomPatterns || [];
      const exists = current.includes(pattern);
      return {
        ...prev,
        removeCustomPatterns: exists
          ? current.filter((p) => p !== pattern)
          : [...current, pattern],
      };
    });
  };

  const handleAddCustomPattern = () => {
    const val = customPatternInput.trim();
    if (!val) return;
    setCleanOptions((prev) => {
      const current = prev.removeCustomPatterns || [];
      if (current.includes(val)) return prev;
      return { ...prev, removeCustomPatterns: [...current, val] };
    });
    setCustomPatternInput('');
  };

  const handleStartBatchExport = async () => {
    if (!pdfInfo) return;
    if (selectedIndices.size === 0) {
      alert('Vui lòng chọn ít nhất 1 chương để export TTS');
      return;
    }
    if (!outputDir.trim()) {
      alert('Vui lòng chọn thư mục lưu file audio');
      return;
    }
    if (!ttsStatus?.online) {
      alert('TTS Service chưa khởi động. Vui lòng bật TTS Service trước.');
      return;
    }

    const chaptersToExport = pdfInfo.chapters.filter((ch) => selectedIndices.has(ch.index));
    try {
      setIsStartingExport(true);
      const res = await startPdfBatchExport({
        filePath: pdfInfo.filePath,
        chapters: chaptersToExport,
        outputDir: outputDir.trim(),
        cleanOptions,
        ttsConfig: {
          model: selectedModel,
          speaker: selectedSpeaker || undefined,
          pauseDuration,
          targetLufs: enableLoudness ? targetLufs : null,
          outputFormat,
          exportSrt,
        },
        skipExisting,
        mergeIntoSingleFile,
      });
      setActiveJob(res.data);
    } catch (err: any) {
      alert(err?.response?.data?.error || err?.message || 'Lỗi khởi tạo Batch TTS Export');
    } finally {
      setIsStartingExport(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob?.jobId) return;
    try {
      await cancelPdfBatchExport(activeJob.jobId);
    } catch (err) {
      console.error('Cancel job error:', err);
    }
  };

  const handleResumeUnfinished = async () => {
    if (!pdfInfo || !activeJob) return;
    if (!outputDir.trim()) {
      alert('Vui lòng chọn thư mục lưu file audio');
      return;
    }
    if (!ttsStatus?.online) {
      alert('TTS Service chưa khởi động. Vui lòng bật TTS Service hoặc dán link Colab mới trước.');
      return;
    }

    const unfinishedSet = new Set(
      activeJob.chapters
        .filter((c) => c.status !== 'completed' && c.status !== 'skipped')
        .map((c) => c.chapterIndex)
    );
    const chaptersToResume = pdfInfo.chapters.filter((ch) => unfinishedSet.has(ch.index));
    if (chaptersToResume.length === 0) return;

    try {
      setIsStartingExport(true);
      const res = await startPdfBatchExport({
        filePath: pdfInfo.filePath,
        chapters: chaptersToResume,
        outputDir: outputDir.trim(),
        cleanOptions,
        ttsConfig: {
          model: selectedModel,
          speaker: selectedSpeaker || undefined,
          pauseDuration,
          targetLufs: enableLoudness ? targetLufs : null,
          outputFormat,
          exportSrt,
        },
        skipExisting: true,
        mergeIntoSingleFile,
      });
      setActiveJob(res.data);
    } catch (err: any) {
      alert(err?.response?.data?.error || err?.message || 'Lỗi khởi tạo tiếp tục Export TTS');
    } finally {
      setIsStartingExport(false);
    }
  };

  const handleRestoreOriginalChapterText = async () => {
    if (!pdfInfo || !activeChapter) return;
    setEditedTexts((prev) => {
      const copy = { ...prev };
      delete copy[activeChapter.index];
      return copy;
    });
    setIsLoadingText(true);
    try {
      const res = await getPdfChapterText({
        filePath: pdfInfo.filePath,
        startPage: activeChapter.startPage,
        endPage: activeChapter.endPage,
        startLineIndex: activeChapter.startLineIndex,
        endLineIndex: activeChapter.endLineIndex,
        cleanOptions,
      });
      setChapterText(res.data.cleanedText);
      setChapterStats({
        words: res.data.wordCount,
        chars: res.data.charCount,
        pages: res.data.pageCount,
      });
    } finally {
      setIsLoadingText(false);
    }
  };

  const isJobRunning = activeJob?.status === 'pending' || activeJob?.status === 'processing';

  return (
    <div className="space-y-5">
      {/* Top Bar: Select PDF & Metadata */}
      <div className="bg-studio-900 border border-studio-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
          <div className="flex-1 flex gap-2">
            <input
              type="text"
              value={pdfPath}
              onChange={(e) => setPdfPath(e.target.value)}
              placeholder="Đường dẫn file PDF (VD: C:\Users\...\truyen.pdf)"
              className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <button
              onClick={handleBrowsePdf}
              className="px-4 py-2.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 text-xs font-semibold flex items-center gap-2 shrink-0 transition-colors"
            >
              <FolderOpen className="w-4 h-4 text-indigo-400" />
              Chọn PDF
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={detectionMode}
              onChange={(e) => setDetectionMode(e.target.value as 'auto' | 'outline' | 'regex')}
              className="bg-studio-950 border border-studio-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="auto">Tự động (Ưu tiên Mục lục)</option>
              <option value="outline">Chỉ dùng Mục lục (Bookmarks)</option>
              <option value="regex">Quét theo Regex</option>
            </select>

            <button
              onClick={() => handleAnalyze(undefined, true)}
              disabled={isAnalyzing || !pdfPath.trim()}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
              {isAnalyzing ? 'Đang đọc PDF...' : 'Phân tích PDF'}
            </button>
          </div>
        </div>

        {detectionMode === 'regex' && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 shrink-0">Regex tách chương:</span>
            <input
              type="text"
              value={customRegex}
              onChange={(e) => setCustomRegex(e.target.value)}
              className="flex-1 bg-studio-950 border border-studio-800 rounded-lg px-3 py-1.5 text-xs font-mono text-indigo-300 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        {analyzeError && (
          <div className="flex items-center gap-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{analyzeError}</span>
          </div>
        )}

        {pdfInfo && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-studio-800/80">
            <div className="bg-studio-950/70 rounded-xl p-3 border border-studio-800/60">
              <div className="text-[11px] text-slate-500">Tên file</div>
              <div className="text-xs font-semibold text-white truncate mt-0.5" title={pdfInfo.fileName}>
                {pdfInfo.metadata.title || pdfInfo.fileName}
              </div>
            </div>
            <div className="bg-studio-950/70 rounded-xl p-3 border border-studio-800/60">
              <div className="text-[11px] text-slate-500">Dung lượng</div>
              <div className="text-xs font-semibold text-emerald-400 mt-0.5">
                {formatFileSize(pdfInfo.fileSizeBytes)}
              </div>
            </div>
            <div className="bg-studio-950/70 rounded-xl p-3 border border-studio-800/60">
              <div className="text-[11px] text-slate-500">Tổng số trang</div>
              <div className="text-xs font-semibold text-white mt-0.5">
                {pdfInfo.numPages.toLocaleString()} trang
              </div>
            </div>
            <div className="bg-studio-950/70 rounded-xl p-3 border border-studio-800/60">
              <div className="text-[11px] text-slate-500">Số chương tìm thấy</div>
              <div className="text-xs font-semibold text-indigo-400 mt-0.5">
                {pdfInfo.chapters.length.toLocaleString()} chương
              </div>
            </div>
            <div className="bg-studio-950/70 rounded-xl p-3 border border-studio-800/60">
              <div className="text-[11px] text-slate-500">Nguồn tách chương</div>
              <div className="text-xs font-semibold text-amber-400 mt-0.5">
                {pdfInfo.detectionMethod === 'outline' ? 'Mục lục PDF (Bookmark)' : 'Regex Scan'}
                {pdfInfo.cached ? ' · Cache' : ''}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Workspace: Chapter List (Left) + Preview & TTS (Right) */}
      {pdfInfo && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* LEFT: Chapter List & Batch Selector */}
          <div className="xl:col-span-5 bg-studio-900 border border-studio-800 rounded-2xl p-4 flex flex-col h-[760px]">
            <div className="space-y-3 pb-3 border-b border-studio-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-400" />
                  Danh sách chương ({selectedIndices.size} đã chọn)
                </h3>
                {selectedIndices.size > 0 && (
                  <button
                    onClick={() => setSelectedIndices(new Set())}
                    className="text-xs text-slate-400 hover:text-rose-400 transition-colors"
                  >
                    Bỏ chọn hết
                  </button>
                )}
              </div>

              {/* Search */}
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
                  className="w-full bg-studio-950 border border-studio-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Quick Range Select */}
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

              <div className="flex items-center gap-2 text-xs">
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
            </div>

            {/* Chapter Items */}
            <div className="flex-1 overflow-y-auto mt-3 space-y-1 pr-1">
              {visibleChapters.map((ch) => {
                const isSelected = selectedIndices.has(ch.index);
                const isActive = activeChapter?.index === ch.index;
                const isExported = Boolean(exportedMap[ch.index]);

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
                          Trang {ch.startPage}–{ch.endPage} ({ch.endPage - ch.startPage + 1} trang)
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isExported && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            Đã export
                          </span>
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

          {/* RIGHT: Text Cleaning Options + Chapter Preview + Batch TTS */}
          <div className="xl:col-span-7 space-y-5">
            {/* Opt-in Cleaning Options */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  Tùy chọn làm sạch văn bản (Opt-in — mặc định giữ nguyên gốc)
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanOptions.removeStandalonePageNumbers)}
                    onChange={(e) =>
                      setCleanOptions((p) => ({
                        ...p,
                        removeStandalonePageNumbers: e.target.checked,
                      }))
                    }
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Xóa số trang đứng riêng (đầu/cuối trang)</span>
                </label>

                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanOptions.mergeBrokenLines)}
                    onChange={(e) =>
                      setCleanOptions((p) => ({ ...p, mergeBrokenLines: e.target.checked }))
                    }
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Nối dòng bị ngắt giữa câu</span>
                </label>

                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanOptions.collapseBlankLines)}
                    onChange={(e) =>
                      setCleanOptions((p) => ({ ...p, collapseBlankLines: e.target.checked }))
                    }
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Gom dòng trống thừa</span>
                </label>

                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanOptions.removeDecorativeLines)}
                    onChange={(e) =>
                      setCleanOptions((p) => ({ ...p, removeDecorativeLines: e.target.checked }))
                    }
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Xóa dòng trang trí (***, ---, ===)</span>
                </label>

                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanOptions.removeCommas)}
                    onChange={(e) =>
                      setCleanOptions((p) => ({ ...p, removeCommas: e.target.checked }))
                    }
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Xóa tất cả dấu phẩy (,)</span>
                </label>

                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanOptions.fixSplitConsonants)}
                    onChange={(e) =>
                      setCleanOptions((p) => ({ ...p, fixSplitConsonants: e.target.checked }))
                    }
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Ghép phụ âm bị tách khoảng trắng (VD: T rên → Trên)</span>
                </label>
              </div>

              {/* Header/Footer pattern removal */}
              <div className="pt-2 border-t border-studio-800/70 space-y-2">
                <div className="text-xs text-slate-400">
                  Xóa dòng Header / Footer hoặc chuỗi lặp lại (tự chọn để tránh xóa nhầm):
                </div>

                {pdfInfo.suggestedHeaderFooters.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {pdfInfo.suggestedHeaderFooters.map((item) => {
                      const active = (cleanOptions.removeCustomPatterns || []).includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleSuggestedPattern(item)}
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
                      if (e.key === 'Enter') handleAddCustomPattern();
                    }}
                    placeholder="Nhập chuỗi header/footer muốn xóa (VD: thuviensach.vn)"
                    className="flex-1 bg-studio-950 border border-studio-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomPattern}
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
                        <button
                          type="button"
                          onClick={() => toggleSuggestedPattern(p)}
                          className="hover:text-white"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Chapter Text Preview */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {activeChapter ? activeChapter.title : 'Chọn 1 chương để xem nội dung'}
                  </h3>
                  {activeChapter && (
                    <div className="text-[11px] text-slate-400">
                      Trang {activeChapter.startPage}–{activeChapter.endPage} ·{' '}
                      {chapterStats.words.toLocaleString()} từ ·{' '}
                      {chapterStats.chars.toLocaleString()} ký tự
                    </div>
                  )}
                </div>

                {activeChapter && editedTexts[activeChapter.index] !== undefined && (
                  <button
                    type="button"
                    onClick={handleRestoreOriginalChapterText}
                    className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Khôi phục theo bộ lọc
                  </button>
                )}
              </div>

              <textarea
                value={isLoadingText ? 'Đang trích xuất nội dung chương từ PDF...' : chapterText}
                onChange={(e) => {
                  const val = e.target.value;
                  setChapterText(val);
                  if (activeChapter) {
                    setEditedTexts((prev) => ({ ...prev, [activeChapter.index]: val }));
                  }
                }}
                rows={11}
                disabled={!activeChapter || isLoadingText}
                className="w-full bg-studio-950 border border-studio-800 rounded-xl p-3 text-xs leading-relaxed text-slate-200 focus:outline-none focus:border-indigo-500 font-sans"
              />
            </div>

            {/* TTS Config & Batch Export */}
            <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-indigo-400" />
                  Cấu hình TTS & Export hàng loạt
                </h3>

                <div className="flex items-center gap-2">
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
              </div>

              <TtsProviderSwitcher compact />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Model TTS</label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-white"
                  >
                    {(serverModels.length > 0
                      ? serverModels
                      : [{ name: 'vieneu/v3-turbo', description: 'VieNeu-TTS v3 Turbo' }]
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
                    value={selectedSpeaker}
                    onChange={(e) => setSelectedSpeaker(e.target.value)}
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
                      value={outputFormat}
                      onChange={(e) => setOutputFormat(e.target.value as 'mp3' | 'wav')}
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
                      value={pauseDuration}
                      onChange={(e) => setPauseDuration(Number(e.target.value))}
                      className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                </div>
              </div>

              <TtsLoudnessControl
                enabled={enableLoudness}
                targetLufs={targetLufs}
                onToggle={setEnableLoudness}
                onChangeLufs={setTargetLufs}
              />

              {/* Output Directory */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={outputDir}
                  onChange={(e) => setOutputDir(e.target.value)}
                  placeholder="Thư mục lưu file audio..."
                  className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500"
                />
                <button
                  type="button"
                  onClick={handleBrowseOutputFolder}
                  className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-slate-200 font-medium shrink-0"
                >
                  Chọn thư mục
                </button>
                {outputDir.trim() && (
                  <button
                    type="button"
                    onClick={() => openFolderInExplorer(outputDir.trim())}
                    className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-indigo-300 font-medium shrink-0"
                  >
                    Mở thư mục
                  </button>
                )}
              </div>

              {/* Export Options */}
              <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipExisting}
                    onChange={(e) => setSkipExisting(e.target.checked)}
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Bỏ qua chương đã export</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportSrt}
                    onChange={(e) => setExportSrt(e.target.checked)}
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Xuất kèm phụ đề (.srt)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergeIntoSingleFile}
                    onChange={(e) => setMergeIntoSingleFile(e.target.checked)}
                    className="rounded border-studio-700 bg-studio-950 text-indigo-500"
                  />
                  <span>Gộp các chương thành 1 file audio</span>
                </label>
              </div>

              {/* Action Button */}
              <div className="flex items-center gap-3 pt-1">
                {!isJobRunning ? (
                  <button
                    type="button"
                    onClick={handleStartBatchExport}
                    disabled={isStartingExport || selectedIndices.size === 0}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    Export TTS ({selectedIndices.size} chương đã chọn)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCancelJob}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors"
                  >
                    <StopIcon className="w-4 h-4" />
                    Hủy Batch Export
                  </button>
                )}
              </div>

              {/* Batch Job Progress */}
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
                  <div className="bg-studio-950 border border-studio-800 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white">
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
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-300 truncate">
                            Đang đọc: {currentChapter.title}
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

                    {activeJob.mergedOutputFile && (
                      <div className="text-xs text-emerald-400">
                        File gộp hoàn tất: <span className="font-mono">{activeJob.mergedOutputFile}</span>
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
                        onClick={handleResumeUnfinished}
                        disabled={isStartingExport}
                        className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                      >
                        Tiếp tục các chương chưa xong ({unfinishedChapters.length})
                      </button>
                    )}

                    <div className="max-h-36 overflow-y-auto space-y-1 text-[11px]">
                      {activeJob.chapters.map((c) => (
                        <div key={c.chapterIndex} className="flex items-center justify-between text-slate-400">
                          <span className="truncate pr-2">
                            #{c.chapterIndex} {c.title}
                          </span>
                          <span className="shrink-0 font-mono">
                            {c.status === 'processing'
                              ? `Đang chạy (${c.ttsProgress || 0}%${
                                  c.totalSentences && c.totalSentences > 0
                                    ? ` · ${c.currentSentence || 0}/${c.totalSentences} câu`
                                    : ''
                                })`
                              : c.status === 'completed'
                                ? '✓ Xong'
                                : c.status === 'skipped'
                                  ? '↷ Bỏ qua'
                                  : c.status === 'failed'
                                    ? `✕ Lỗi: ${c.error || ''}`
                                    : c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
