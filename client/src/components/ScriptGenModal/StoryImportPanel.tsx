import React, { useState, useRef } from 'react';
import {
  Globe,
  Search,
  RefreshCw,
  CheckSquare,
  Square,
  Download,
  FileText,
  Sparkles,
  AlertCircle,
  X,
  BookOpen,
} from 'lucide-react';
import {
  inspectStoryUrl,
  getFetchStoryChaptersStreamUrl,
  IStoryInspectResult,
  IStoryFetchResult,
} from '../../lib/service/api.js';

interface StoryImportPanelProps {
  onApplyToScript: (content: string, storyTitle: string) => void;
  onSendToGemini: (content: string, storyTitle: string) => void;
  onClose: () => void;
}

export const StoryImportPanel: React.FC<StoryImportPanelProps> = ({
  onApplyToScript,
  onSendToGemini,
  onClose,
}) => {
  const [url, setUrl] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [storyInfo, setStoryInfo] = useState<IStoryInspectResult | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [rangeFrom, setRangeFrom] = useState<number>(1);
  const [rangeTo, setRangeTo] = useState<number>(1);

  const [isFetchingChapters, setIsFetchingChapters] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; chapterTitle: string } | null>(null);
  const [fetchResult, setFetchResult] = useState<IStoryFetchResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isInspecting) return;

    setIsInspecting(true);
    setErrorMsg(null);
    setStoryInfo(null);
    setFetchResult(null);

    try {
      const { data } = await inspectStoryUrl(url.trim());
      setStoryInfo(data);
      const allIndices = new Set(data.chapters.map((c) => c.index));
      setSelectedIndices(allIndices);
      setRangeFrom(1);
      setRangeTo(data.totalChapters);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'Không thể quét danh sách chương.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleApplyRange = () => {
    if (!storyInfo) return;
    const from = Math.max(1, Math.min(rangeFrom, storyInfo.totalChapters));
    const to = Math.max(from, Math.min(rangeTo, storyInfo.totalChapters));
    const next = new Set<number>();
    for (const ch of storyInfo.chapters) {
      if (ch.index >= from && ch.index <= to) {
        next.add(ch.index);
      }
    }
    setSelectedIndices(next);
  };

  const toggleChapter = (index: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const selectAll = () => {
    if (!storyInfo) return;
    setSelectedIndices(new Set(storyInfo.chapters.map((c) => c.index)));
  };

  const clearAll = () => {
    setSelectedIndices(new Set());
  };

  const handleFetchSelected = async () => {
    if (!storyInfo || selectedIndices.size === 0 || isFetchingChapters) return;

    const targetChapters = storyInfo.chapters.filter((c) => selectedIndices.has(c.index));
    const controller = new AbortController();
    abortRef.current = controller;

    setIsFetchingChapters(true);
    setErrorMsg(null);
    setFetchResult(null);
    setProgress({ current: 0, total: targetChapters.length, chapterTitle: targetChapters[0]?.title || '' });

    try {
      const response = await fetch(getFetchStoryChaptersStreamUrl(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          url: storyInfo.url,
          chapters: targetChapters,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status} khi tải chương`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const rawData = line.slice(5).trim();
            if (!rawData) continue;
            const parsed = JSON.parse(rawData);

            if (currentEvent === 'progress') {
              setProgress(parsed);
            } else if (currentEvent === 'done') {
              setFetchResult(parsed);
            } else if (currentEvent === 'error') {
              throw new Error(parsed.error || 'Lỗi khi tải nội dung chương');
            }
          } else if (line.trim() === '') {
            currentEvent = 'message';
          }
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg(err?.message || 'Lỗi khi tải nội dung chương.');
      }
    } finally {
      setIsFetchingChapters(false);
      abortRef.current = null;
    }
  };

  const handleCancelFetch = () => {
    abortRef.current?.abort();
    setIsFetchingChapters(false);
    setProgress(null);
  };

  const estimatedMinutes = fetchResult
    ? Math.max(1, Math.round(fetchResult.totalWords / 140))
    : 0;

  return (
    <div className="border-b border-studio-800 bg-studio-950/90 p-3.5 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold text-white">Lấy Truyện Từ Web</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25">
            truyenfull.live
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-studio-800"
          title="Đóng bảng nhập truyện"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* URL Input */}
      <form onSubmit={handleInspect} className="flex gap-2">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Dán link truyện (vd: https://truyenfull.live/sau-nam-lam-vo-doi-lai-mot-cau-khong-quen/)"
          disabled={isInspecting || isFetchingChapters}
          className="flex-1 bg-studio-900 border border-studio-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-500"
        />
        <button
          type="submit"
          disabled={!url.trim() || isInspecting || isFetchingChapters}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium shrink-0 transition-colors"
        >
          {isInspecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>{isInspecting ? 'Đang quét...' : 'Fetch Truyện'}</span>
        </button>
      </form>

      {errorMsg && (
        <div className="p-2.5 bg-rose-950/40 border border-rose-500/30 rounded-lg text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Chapter Picker */}
      {storyInfo && (
        <div className="bg-studio-900/90 border border-studio-800 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="text-xs font-semibold text-white truncate">{storyInfo.title}</span>
              {storyInfo.author && (
                <span className="text-[11px] text-slate-400 shrink-0">• {storyInfo.author}</span>
              )}
            </div>
            <span className="text-[11px] text-slate-300 font-mono">
              Đã chọn: <strong className="text-sky-300">{selectedIndices.size}</strong>/{storyInfo.totalChapters} chương
            </span>
          </div>

          {/* Range & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Từ</span>
              <input
                type="number"
                min={1}
                max={storyInfo.totalChapters}
                value={rangeFrom}
                onChange={(e) => setRangeFrom(Number(e.target.value) || 1)}
                className="w-14 bg-studio-950 border border-studio-700 rounded px-1.5 py-0.5 text-center text-slate-200"
              />
              <span className="text-slate-400">đến</span>
              <input
                type="number"
                min={1}
                max={storyInfo.totalChapters}
                value={rangeTo}
                onChange={(e) => setRangeTo(Number(e.target.value) || storyInfo.totalChapters)}
                className="w-14 bg-studio-950 border border-studio-700 rounded px-1.5 py-0.5 text-center text-slate-200"
              />
              <button
                type="button"
                onClick={handleApplyRange}
                className="px-2 py-0.5 rounded bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700"
              >
                Chọn khoảng
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" onClick={selectAll} className="text-sky-400 hover:underline">
                Chọn tất cả
              </button>
              <span className="text-slate-600">|</span>
              <button type="button" onClick={clearAll} className="text-slate-400 hover:text-slate-200">
                Bỏ chọn
              </button>
            </div>
          </div>

          {/* Scrollable Chapter Checkboxes */}
          <div className="max-h-36 overflow-y-auto border border-studio-800 rounded-lg bg-studio-950/70 divide-y divide-studio-800/60">
            {storyInfo.chapters.map((ch) => {
              const checked = selectedIndices.has(ch.index);
              return (
                <button
                  key={ch.index}
                  type="button"
                  onClick={() => toggleChapter(ch.index)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-studio-800/50 transition-colors"
                >
                  {checked ? (
                    <CheckSquare className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  )}
                  <span className={checked ? 'text-slate-200 truncate' : 'text-slate-500 truncate'}>
                    {ch.title}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Download Action / Progress */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {isFetchingChapters && progress ? (
              <div className="flex-1 flex items-center gap-2">
                <div className="flex-1">
                  <div className="flex justify-between text-[11px] text-sky-300 mb-1">
                    <span className="truncate">Đang tải: {progress.chapterTitle}</span>
                    <span className="font-mono shrink-0">{progress.current}/{progress.total}</span>
                  </div>
                  <div className="w-full h-1.5 bg-studio-950 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-500 transition-all duration-200"
                      style={{ width: `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelFetch}
                  className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-[11px]"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleFetchSelected}
                disabled={selectedIndices.size === 0}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải {selectedIndices.size} chương đã chọn</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Result & Destination Choice */}
      {fetchResult && (
        <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-emerald-200">
            <span>
              Đã tải <strong>{fetchResult.chapters.length - fetchResult.failedCount}</strong> chương •{' '}
              <strong>{fetchResult.totalWords.toLocaleString()}</strong> từ • ~<strong>{estimatedMinutes} phút</strong> đọc
            </span>
            {fetchResult.failedCount > 0 && (
              <span className="text-amber-300 ml-2">({fetchResult.failedCount} chương lỗi)</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyToScript(fetchResult.combinedText, storyInfo?.title || '')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Đưa vào script.txt</span>
            </button>
            <button
              type="button"
              onClick={() => onSendToGemini(fetchResult.combinedText, storyInfo?.title || '')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Gửi cho Gemini AI</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
