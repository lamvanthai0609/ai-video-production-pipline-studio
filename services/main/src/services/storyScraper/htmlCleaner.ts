import type { Cheerio, CheerioAPI } from 'cheerio';
import type { AnyNode } from 'domhandler';

const CENSORED_DOT_WORD_REGEX = /\b[\p{L}](?:[._\-][\p{L}])+\b/gu;

const PROMOTIONAL_WATERMARK_PATTERNS: RegExp[] = [
  /ủng\s*hộ\s*tác\s*giả/i,
  /đọc\s*truyện\s*(tại|ở)/i,
  /truyện\s*(được\s*)?đăng\s*(tại|ở|duy\s*nhất)/i,
  /truyenfull/i,
  /tangthuvien/i,
  /metruyenchu/i,
  /dtruyen/i,
  /wattpad/i,
  /nguồn\s*[:：]/i,
  /nguon\s*[:：]/i,
  /nhóm\s*dịch/i,
  /nhom\s*dich/i,
  /converter\s*[:：]?/i,
  /convert\s*by/i,
  /chúc\s*(bạn|các\s*bạn)\s*đọc\s*truyện\s*vui\s*vẻ/i,
  /theo\s*dõi\s*fanpage/i,
  /bản\s*quyền\s*thuộc\s*về/i,
  /cấm\s*sao\s*chép/i,
];

function isPromotionalLine(text: string): boolean {
  return PROMOTIONAL_WATERMARK_PATTERNS.some((pattern) => pattern.test(text));
}

const STANDALONE_NUMBER_REGEX = /^[(\[—–\-*\s]*\d{1,4}[.)\]—–\-*\s]*$/;
const CHAPTER_HEADING_REGEX =
  /^(?:chương|chuong|chapter|hồi|hoi|phần|phan|quyển|quyen)\s+\d+(?:\s*[:.\-–—].*)?$/i;

function isChapterHeadingOrNumber(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (STANDALONE_NUMBER_REGEX.test(trimmed)) return true;
  if (trimmed.length <= 160 && CHAPTER_HEADING_REGEX.test(trimmed)) return true;
  return false;
}

function decensorText(input: string): string {
  return input.replace(CENSORED_DOT_WORD_REGEX, (match) => {
    const unmasked = match.replace(/[._\-]/g, '');
    return unmasked !== match ? unmasked : match;
  });
}

/**
 * Fetches an HTML document with browser-like headers and timeout.
 */
export async function fetchHtmlDocument(url: string, timeoutMs = 20000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} khi tải ${url}`);
    }

    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracts clean narrative paragraphs from a Cheerio container element.
 */
export function cleanChapterContainer($: CheerioAPI, container: Cheerio<AnyNode>): string {
  // Remove noise elements inside chapter body
  container.find('script, style, ins, iframe, .ads, [id*="ads"], [class*="ads"]').remove();

  // Replace <br> with newline markers so paragraph breaks are preserved
  container.find('br').replaceWith('\n');

  const blocks: string[] = [];
  const pElements = container.find('p');

  if (pElements.length > 0) {
    pElements.each((_idx, el) => {
      const text = $(el).text().replace(/\u00a0/g, ' ').trim();
      if (text) {
        blocks.push(text);
      }
    });
  }

  // Fallback if content uses raw text + <br> instead of <p> tags
  if (blocks.length === 0) {
    const rawText = container.text().replace(/\u00a0/g, ' ');
    for (const line of rawText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) {
        blocks.push(trimmed);
      }
    }
  }

  const cleanedParagraphs = blocks
    .map((line) => decensorText(line.replace(/\s+/g, ' ').trim()))
    .filter((line) => line.length > 0 && !isPromotionalLine(line) && !isChapterHeadingOrNumber(line));

  return cleanedParagraphs.join('\n\n');
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}
