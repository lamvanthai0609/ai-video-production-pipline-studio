import * as cheerio from 'cheerio';
import {
  FetchedChapterResult,
  StoryChapterItem,
  StoryInspectResult,
  StorySiteAdapter,
} from '../types.js';
import { cleanChapterContainer, countWords, fetchHtmlDocument } from '../htmlCleaner.js';

const MAX_LIST_PAGES = 50;

export class TruyenFullLiveAdapter implements StorySiteAdapter {
  readonly name = 'TruyenFull.live';
  readonly domains = ['truyenfull.live'];

  canHandle(url: URL): boolean {
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    return host === 'truyenfull.live';
  }

  async inspectStory(storyUrl: string): Promise<StoryInspectResult> {
    const normalizedUrl = this.normalizeStoryUrl(storyUrl);
    const firstHtml = await fetchHtmlDocument(normalizedUrl);
    const $ = cheerio.load(firstHtml);

    const title =
      $('h3.title').first().text().trim() ||
      $('h1').first().text().trim() ||
      $('meta[property="og:title"]').attr('content')?.split(' - ')[0]?.trim() ||
      'Truyện chưa rõ tên';

    const author = $('.info a[itemprop="author"]').first().text().trim() || undefined;

    const chapters: StoryChapterItem[] = [];
    const seenUrls = new Set<string>();

    const collectChaptersFromDoc = (doc: cheerio.CheerioAPI) => {
      doc('#list-chapter .list-chapter li a').each((_idx, el) => {
        const href = doc(el).attr('href');
        const chTitle = doc(el).text().replace(/\s+/g, ' ').trim();
        if (!href) return;
        const absUrl = new URL(href, normalizedUrl).toString();
        if (seenUrls.has(absUrl)) return;
        seenUrls.add(absUrl);
        chapters.push({
          index: chapters.length + 1,
          title: chTitle || `Chương ${chapters.length + 1}`,
          url: absUrl,
        });
      });
    };

    collectChaptersFromDoc($);

    // Handle paginated chapter list (e.g. /slug/trang-2/#list-chapter)
    const maxPage = this.detectMaxPage($, normalizedUrl);
    if (maxPage > 1) {
      const basePath = normalizedUrl.endsWith('/') ? normalizedUrl : `${normalizedUrl}/`;
      const limit = Math.min(maxPage, MAX_LIST_PAGES);
      for (let page = 2; page <= limit; page++) {
        const pageUrl = `${basePath}trang-${page}/`;
        const pageHtml = await fetchHtmlDocument(pageUrl);
        collectChaptersFromDoc(cheerio.load(pageHtml));
      }
    }

    if (chapters.length === 0) {
      throw new Error('Không tìm thấy danh sách chương nào trên trang truyện này.');
    }

    return {
      sourceName: this.name,
      url: normalizedUrl,
      title,
      author,
      totalChapters: chapters.length,
      chapters,
    };
  }

  async fetchChapter(chapter: StoryChapterItem): Promise<FetchedChapterResult> {
    const html = await fetchHtmlDocument(chapter.url);
    const $ = cheerio.load(html);

    const pageTitle =
      $('.chapter-title').first().text().replace(/\s+/g, ' ').trim() ||
      $('h2').first().text().replace(/\s+/g, ' ').trim() ||
      chapter.title;

    const contentEl = $('#chapter-c').length > 0 ? $('#chapter-c').first() : $('.chapter-c').first();
    if (contentEl.length === 0) {
      throw new Error(`Không tìm thấy nội dung chương tại ${chapter.url}`);
    }

    const content = cleanChapterContainer($, contentEl);
    return {
      index: chapter.index,
      title: pageTitle,
      url: chapter.url,
      content,
      wordCount: countWords(content),
    };
  }

  private normalizeStoryUrl(rawUrl: string): string {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    // If user pasted a chapter URL (.../chuong-1/), trim back to story root (/slug/)
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && /^chuong-\d+/i.test(parts[parts.length - 1])) {
      parsed.pathname = `/${parts[0]}/`;
    }
    return parsed.toString();
  }

  private detectMaxPage($: cheerio.CheerioAPI, baseUrl: string): number {
    let maxPage = 1;
    $('#list-chapter .pagination a').each((_idx, el) => {
      const href = $(el).attr('href') || '';
      const abs = new URL(href, baseUrl).toString();
      const match = abs.match(/trang-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!Number.isNaN(num) && num > maxPage) {
          maxPage = num;
        }
      }
    });
    return maxPage;
  }
}
