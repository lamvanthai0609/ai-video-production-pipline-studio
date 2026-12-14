export interface StoryChapterItem {
  index: number;
  title: string;
  url: string;
}

export interface StoryInspectResult {
  sourceName: string;
  url: string;
  title: string;
  author?: string;
  totalChapters: number;
  chapters: StoryChapterItem[];
}

export interface FetchedChapterResult {
  index: number;
  title: string;
  url: string;
  content: string;
  wordCount: number;
  error?: string;
}

export interface FetchChaptersProgress {
  current: number;
  total: number;
  chapterTitle: string;
}

export interface StorySiteAdapter {
  readonly name: string;
  readonly domains: string[];
  canHandle(url: URL): boolean;
  inspectStory(url: string): Promise<StoryInspectResult>;
  fetchChapter(chapter: StoryChapterItem): Promise<FetchedChapterResult>;
}
