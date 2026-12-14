import { TruyenFullLiveAdapter } from './adapters/truyenfullLiveAdapter.js';
import { countWords } from './htmlCleaner.js';
import {
  FetchedChapterResult,
  FetchChaptersProgress,
  StoryChapterItem,
  StoryInspectResult,
  StorySiteAdapter,
} from './types.js';

const adapters: StorySiteAdapter[] = [
  new TruyenFullLiveAdapter(),
];

function resolveAdapter(rawUrl: string): StorySiteAdapter {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Đường dẫn URL không hợp lệ. Vui lòng kiểm tra lại.');
  }

  const adapter = adapters.find((item) => item.canHandle(parsed));
  if (!adapter) {
    const supported = adapters.flatMap((item) => item.domains).join(', ');
    throw new Error(
      `Trang web "${parsed.hostname}" chưa được hỗ trợ. Hiện tại hỗ trợ: ${supported}.`
    );
  }

  return adapter;
}

export function getSupportedStorySites(): Array<{ name: string; domains: string[] }> {
  return adapters.map((adapter) => ({
    name: adapter.name,
    domains: adapter.domains,
  }));
}

export async function inspectStoryUrl(url: string): Promise<StoryInspectResult> {
  const adapter = resolveAdapter(url);
  return adapter.inspectStory(url);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchStoryChapters(
  storyUrl: string,
  chapters: StoryChapterItem[],
  options?: {
    concurrency?: number;
    delayMs?: number;
    onProgress?: (progress: FetchChaptersProgress) => void;
    signal?: AbortSignal;
  }
): Promise<{
  chapters: FetchedChapterResult[];
  combinedText: string;
  totalWords: number;
  failedCount: number;
}> {
  const adapter = resolveAdapter(storyUrl);
  const concurrency = Math.max(1, Math.min(options?.concurrency ?? 3, 5));
  const delayMs = options?.delayMs ?? 120;
  const results: FetchedChapterResult[] = new Array(chapters.length);

  let nextIdx = 0;
  let completed = 0;

  async function worker() {
    while (nextIdx < chapters.length) {
      if (options?.signal?.aborted) {
        return;
      }

      const currentIdx = nextIdx++;
      const chapter = chapters[currentIdx];

      try {
        results[currentIdx] = await adapter.fetchChapter(chapter);
      } catch (err: any) {
        results[currentIdx] = {
          index: chapter.index,
          title: chapter.title,
          url: chapter.url,
          content: '',
          wordCount: 0,
          error: err?.message || 'Lỗi tải chương',
        };
      }

      completed++;
      options?.onProgress?.({
        current: completed,
        total: chapters.length,
        chapterTitle: chapter.title,
      });

      if (delayMs > 0 && nextIdx < chapters.length) {
        await sleep(delayMs);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, chapters.length) }, () => worker());
  await Promise.all(workers);

  const validResults = results.filter(Boolean);
  const failedCount = validResults.filter((r) => Boolean(r.error)).length;

  const combinedText = validResults
    .filter((r) => r.content.trim().length > 0)
    .map((r) => r.content)
    .join('\n\n');

  return {
    chapters: validResults,
    combinedText,
    totalWords: countWords(combinedText),
    failedCount,
  };
}
