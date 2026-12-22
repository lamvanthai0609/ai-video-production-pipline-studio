import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api.js';

export interface IPdfTextCleanOptions {
  removeStandalonePageNumbers?: boolean;
  removeCustomPatterns?: string[];
  mergeBrokenLines?: boolean;
  collapseBlankLines?: boolean;
  removeDecorativeLines?: boolean;
  removeCommas?: boolean;
  fixSplitConsonants?: boolean;
}

export interface IPdfChapterItem {
  index: number;
  title: string;
  startPage: number;
  endPage: number;
  startLineIndex?: number;
  endLineIndex?: number;
  level: number;
}

export interface IPdfAnalyzeResult {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  numPages: number;
  metadata: {
    title?: string;
    author?: string;
    subject?: string;
  };
  detectionMethod: 'outline' | 'regex';
  hasOutline: boolean;
  chapters: IPdfChapterItem[];
  suggestedHeaderFooters: string[];
  cached: boolean;
}

export interface IPdfChapterTextResult {
  rawText: string;
  cleanedText: string;
  charCount: number;
  wordCount: number;
  pageCount: number;
}

export interface IAnalyzePdfOptions {
  detectionMode?: 'auto' | 'outline' | 'regex';
  customRegex?: string;
  forceRefresh?: boolean;
}

const DEFAULT_CHAPTER_REGEX =
  '^(?:Quyển\\s+\\d+\\s*[-–:]\\s*)?(?:Chương|Hồi|Phần)\\s+\\d+(?:\\s*[:.\\-–].*)?$';

function getCacheFilePath(filePath: string): string {
  const hash = crypto.createHash('md5').update(path.resolve(filePath)).digest('hex');
  const cacheDir = path.join(os.tmpdir(), 'ai-video-studio-pdf-cache');
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }
  return path.join(cacheDir, `${hash}.json`);
}

/**
 * Reconstructs readable lines from a PDF page's text items using Y-coordinates and hasEOL.
 */
async function extractPageLines(pdfDoc: PDFDocumentProxy, pageNum: number): Promise<string[]> {
  const page = await pdfDoc.getPage(pageNum);
  const textContent = await page.getTextContent();
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    const textItem = item as { str: string; hasEOL?: boolean; transform?: number[] };
    const y = textItem.transform ? Math.round(textItem.transform[5]) : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
      if (currentLine.trim().length > 0 || lines.length > 0) {
        lines.push(currentLine.trimEnd());
      }
      currentLine = textItem.str;
    } else {
      if (currentLine.length > 0 && textItem.str.length > 0 && !currentLine.endsWith(' ') && !textItem.str.startsWith(' ')) {
        currentLine += textItem.str;
      } else {
        currentLine += textItem.str;
      }
    }

    lastY = y;

    if (textItem.hasEOL) {
      lines.push(currentLine.trimEnd());
      currentLine = '';
      lastY = null;
    }
  }

  if (currentLine.trim().length > 0) {
    lines.push(currentLine.trimEnd());
  }

  return lines;
}

/**
 * Resolves a PDF outline destination to a 1-based page number.
 */
async function resolveDestToPageNumber(
  pdfDoc: PDFDocumentProxy,
  dest: string | Array<unknown> | null
): Promise<number | null> {
  try {
    if (!dest) return null;
    let resolvedDest: Array<unknown> | null = null;
    if (typeof dest === 'string') {
      resolvedDest = (await pdfDoc.getDestination(dest)) as Array<unknown> | null;
    } else if (Array.isArray(dest)) {
      resolvedDest = dest;
    }

    if (!resolvedDest || resolvedDest.length === 0) return null;
    const ref = resolvedDest[0];
    if (typeof ref === 'number') {
      return ref + 1;
    }
    if (ref && typeof ref === 'object') {
      const pageIndex = await pdfDoc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return pageIndex + 1;
    }
    return null;
  } catch {
    return null;
  }
}

interface OutlineNode {
  title: string;
  dest: string | Array<unknown> | null;
  items?: OutlineNode[];
}

async function flattenOutlineChapters(
  pdfDoc: PDFDocumentProxy,
  outline: OutlineNode[]
): Promise<IPdfChapterItem[]> {
  const flatItems: Array<{ title: string; startPage: number; level: number }> = [];

  async function traverse(nodes: OutlineNode[], level: number) {
    for (const node of nodes) {
      const title = (node.title || '').replace(/\s+/g, ' ').trim();
      const pageNum = await resolveDestToPageNumber(pdfDoc, node.dest);
      if (title && pageNum !== null && pageNum >= 1 && pageNum <= pdfDoc.numPages) {
        flatItems.push({ title, startPage: pageNum, level });
      }
      if (node.items && node.items.length > 0) {
        await traverse(node.items, level + 1);
      }
    }
  }

  await traverse(outline, 0);

  if (flatItems.length === 0) return [];

  // Sort by startPage while preserving document order for same-page items
  flatItems.sort((a, b) => a.startPage - b.startPage);

  return flatItems.map((item, idx) => {
    const nextItem = flatItems[idx + 1];
    const endPage = nextItem
      ? Math.max(item.startPage, nextItem.startPage > item.startPage ? nextItem.startPage - 1 : item.startPage)
      : pdfDoc.numPages;

    return {
      index: idx + 1,
      title: item.title,
      startPage: item.startPage,
      endPage,
      level: item.level,
    };
  });
}

async function scanChaptersByRegex(
  pdfDoc: PDFDocumentProxy,
  regexStr: string
): Promise<IPdfChapterItem[]> {
  let regex: RegExp;
  try {
    regex = new RegExp(regexStr, 'i');
  } catch {
    regex = new RegExp(DEFAULT_CHAPTER_REGEX, 'i');
  }

  const hits: Array<{ title: string; startPage: number; startLineIndex: number }> = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const lines = await extractPageLines(pdfDoc, p);
    const pageMatches: Array<{ title: string; lineIndex: number }> = [];
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const trimmed = lines[lineIdx].trim();
      if (trimmed.length > 0 && trimmed.length <= 120 && regex.test(trimmed)) {
        pageMatches.push({ title: trimmed, lineIndex: lineIdx });
      }
    }
    // Skip Table of Contents pages (typically 4+ chapter headings listed on one page)
    if (pageMatches.length >= 1 && pageMatches.length <= 3) {
      for (const m of pageMatches) {
        hits.push({ title: m.title, startPage: p, startLineIndex: m.lineIndex });
      }
    }
  }

  if (hits.length === 0) {
    return [
      {
        index: 1,
        title: `Toàn bộ tài liệu (Trang 1 - ${pdfDoc.numPages})`,
        startPage: 1,
        endPage: pdfDoc.numPages,
        level: 0,
      },
    ];
  }

  return hits.map((hit, idx) => {
    const nextHit = hits[idx + 1];
    if (!nextHit) {
      return {
        index: idx + 1,
        title: hit.title,
        startPage: hit.startPage,
        endPage: pdfDoc.numPages,
        startLineIndex: hit.startLineIndex,
        level: 0,
      };
    }

    if (nextHit.startLineIndex > 0) {
      return {
        index: idx + 1,
        title: hit.title,
        startPage: hit.startPage,
        endPage: nextHit.startPage,
        startLineIndex: hit.startLineIndex,
        endLineIndex: nextHit.startLineIndex,
        level: 0,
      };
    }

    return {
      index: idx + 1,
      title: hit.title,
      startPage: hit.startPage,
      endPage: Math.max(hit.startPage, nextHit.startPage - 1),
      startLineIndex: hit.startLineIndex,
      level: 0,
    };
  });
}

/**
 * Samples pages to detect repeated header/footer lines so the user can opt-in to remove them.
 */
async function detectRepeatedHeaderFooters(pdfDoc: PDFDocumentProxy): Promise<string[]> {
  const sampleCount = Math.min(24, pdfDoc.numPages);
  if (sampleCount < 4) return [];

  const step = Math.max(1, Math.floor(pdfDoc.numPages / sampleCount));
  const lineFreq = new Map<string, number>();
  let sampledPages = 0;

  for (let p = 1; p <= pdfDoc.numPages && sampledPages < sampleCount; p += step) {
    const lines = await extractPageLines(pdfDoc, p);
    const nonEmpty = lines.map((l) => l.trim()).filter((l) => l.length > 0);
    if (nonEmpty.length === 0) continue;

    sampledPages++;
    const edgeLines = new Set<string>([
      ...nonEmpty.slice(0, 2),
      ...nonEmpty.slice(-2),
    ]);

    for (const line of edgeLines) {
      if (/^\d+$/.test(line)) continue; // Standalone page numbers handled by dedicated option
      if (line.length > 80) continue;
      lineFreq.set(line, (lineFreq.get(line) || 0) + 1);
    }
  }

  const threshold = Math.max(3, Math.floor(sampledPages * 0.4));
  return Array.from(lineFreq.entries())
    .filter(([, count]) => count >= threshold)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([line]) => line);
}

async function openPdfDocument(filePath: string): Promise<PDFDocumentProxy> {
  const data = new Uint8Array(fs.readFileSync(filePath));
  const loadingTask = getDocument({
    data,
    verbosity: 0,
    disableFontFace: true,
  });
  return loadingTask.promise;
}

async function destroyPdfDoc(pdfDoc: PDFDocumentProxy): Promise<void> {
  const docWithDestroy = pdfDoc as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
  if (typeof docWithDestroy.destroy === 'function') {
    await docWithDestroy.destroy();
  } else if (typeof docWithDestroy.cleanup === 'function') {
    await docWithDestroy.cleanup();
  }
}

export async function analyzePdf(
  filePath: string,
  options: IAnalyzePdfOptions = {}
): Promise<IPdfAnalyzeResult> {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Không tìm thấy file PDF: ${resolvedPath}`);
  }
  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile()) {
    throw new Error('Đường dẫn không phải là một file hợp lệ');
  }

  const detectionMode = options.detectionMode || 'auto';
  const customRegex = options.customRegex || DEFAULT_CHAPTER_REGEX;
  const cachePath = getCacheFilePath(resolvedPath);

  if (!options.forceRefresh && fs.existsSync(cachePath)) {
    try {
      const cachedRaw = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      if (
        cachedRaw.cacheVersion === 2 &&
        cachedRaw.mtimeMs === stat.mtimeMs &&
        cachedRaw.fileSizeBytes === stat.size &&
        cachedRaw.detectionMode === detectionMode &&
        cachedRaw.customRegex === customRegex
      ) {
        return {
          ...cachedRaw.result,
          cached: true,
        };
      }
    } catch {
      // Ignore corrupt cache and rebuild
    }
  }

  const pdfDoc = await openPdfDocument(resolvedPath);
  try {
    const meta = await pdfDoc.getMetadata().catch(() => null);
    const info = (meta?.info || {}) as Record<string, unknown>;
    const outline = (await pdfDoc.getOutline().catch(() => null)) as OutlineNode[] | null;

    let outlineChapters: IPdfChapterItem[] = [];
    if (outline && outline.length > 0) {
      outlineChapters = await flattenOutlineChapters(pdfDoc, outline);
    }

    const hasOutline = outlineChapters.length > 0;
    const lastOutlineSpan = hasOutline
      ? outlineChapters[outlineChapters.length - 1].endPage -
        outlineChapters[outlineChapters.length - 1].startPage
      : 0;
    const outlineLooksTruncated = hasOutline && pdfDoc.numPages > 300 && lastOutlineSpan > 200;

    let chapters: IPdfChapterItem[];
    let detectionMethod: 'outline' | 'regex';

    if (detectionMode === 'regex' || (detectionMode === 'auto' && (!hasOutline || outlineLooksTruncated))) {
      chapters = await scanChaptersByRegex(pdfDoc, customRegex);
      detectionMethod = 'regex';
    } else if (hasOutline) {
      chapters = outlineChapters;
      detectionMethod = 'outline';
    } else {
      chapters = await scanChaptersByRegex(pdfDoc, customRegex);
      detectionMethod = 'regex';
    }

    const suggestedHeaderFooters = await detectRepeatedHeaderFooters(pdfDoc);

    const result: IPdfAnalyzeResult = {
      filePath: resolvedPath,
      fileName: path.basename(resolvedPath),
      fileSizeBytes: stat.size,
      numPages: pdfDoc.numPages,
      metadata: {
        title: typeof info.Title === 'string' && info.Title.trim() ? info.Title.trim() : undefined,
        author: typeof info.Author === 'string' && info.Author.trim() ? info.Author.trim() : undefined,
        subject: typeof info.Subject === 'string' && info.Subject.trim() ? info.Subject.trim() : undefined,
      },
      detectionMethod,
      hasOutline,
      chapters,
      suggestedHeaderFooters,
      cached: false,
    };

    try {
      fs.writeFileSync(
        cachePath,
        JSON.stringify({
          cacheVersion: 2,
          mtimeMs: stat.mtimeMs,
          fileSizeBytes: stat.size,
          detectionMode,
          customRegex,
          result,
        }),
        'utf-8'
      );
    } catch {
      // Non-fatal cache write failure
    }

    return result;
  } finally {
    await destroyPdfDoc(pdfDoc);
  }
}

const VIETNAMESE_LOWER_VOWELS =
  'aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵ';
const VIETNAMESE_DIGRAPH_PREFIXES = new Set([
  'ch',
  'gh',
  'gi',
  'kh',
  'ng',
  'nh',
  'ph',
  'qu',
  'th',
  'tr',
]);

function fixSplitVietnameseConsonants(text: string): string {
  const regex =
    /(?<=^|[^\p{L}\p{N}])([BCDĐGHKLMNPQRSTVXbcdfghklmnpqrstvwxz])(?:[^\S\r\n]|[\u200B\uFEFF])+([a-zàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵđ])/gu;

  return text.replace(regex, (full, consonant: string, nextChar: string) => {
    const isVowel = VIETNAMESE_LOWER_VOWELS.includes(nextChar);
    const pair = `${consonant.toLowerCase()}${nextChar}`;
    if (isVowel || VIETNAMESE_DIGRAPH_PREFIXES.has(pair)) {
      return `${consonant}${nextChar}`;
    }
    return full;
  });
}

/**
 * Applies strictly opt-in cleaning rules to extracted PDF page lines.
 */
export function applyTextCleanOptions(
  pageLinesList: string[][],
  options: IPdfTextCleanOptions = {}
): string {
  const customPatterns = (options.removeCustomPatterns || [])
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .sort((a, b) => b.length - a.length);

  const processedPages = pageLinesList.map((lines) => {
    let filtered = [...lines];

    if (options.removeStandalonePageNumbers) {
      // Only remove standalone page numbers near top or bottom edges of a page
      if (filtered.length > 0 && /^(?:trang\s*)?[-–—[\]()]*\s*\d{1,5}\s*[-–—[\]()]*$/i.test(filtered[0].trim())) {
        filtered.shift();
      }
      if (
        filtered.length > 0 &&
        /^(?:trang\s*)?[-–—[\]()]*\s*\d{1,5}\s*[-–—[\]()]*$/i.test(filtered[filtered.length - 1].trim())
      ) {
        filtered.pop();
      }
    }

    if (customPatterns.length > 0) {
      const nextFiltered: string[] = [];
      for (const line of filtered) {
        if (!line.trim()) {
          nextFiltered.push(line);
          continue;
        }
        let nextLine = line;
        let changed = false;
        for (const pattern of customPatterns) {
          if (nextLine.includes(pattern)) {
            nextLine = nextLine.split(pattern).join('');
            changed = true;
          }
        }
        if (!changed) {
          nextFiltered.push(line);
          continue;
        }
        const cleanedLine = nextLine.replace(/[ \t]{2,}/g, ' ').trim();
        if (cleanedLine.length > 0) {
          nextFiltered.push(cleanedLine);
        }
      }
      filtered = nextFiltered;
    }

    if (options.removeDecorativeLines) {
      filtered = filtered.filter((line) => {
        const trimmed = line.trim();
        if (!trimmed) return true;
        return !/^[\s*\-=_~•·.]{3,}$/.test(trimmed);
      });
    }

    return filtered;
  });

  let allLines = processedPages.flat();

  if (options.mergeBrokenLines) {
    const merged: string[] = [];
    for (const line of allLines) {
      const trimmed = line.trim();
      if (!trimmed) {
        merged.push('');
        continue;
      }

      const prevIdx = merged.length - 1;
      if (prevIdx >= 0 && merged[prevIdx].length > 0) {
        const prev = merged[prevIdx];
        const endsWithSentencePunctuation = /[.!?…:"”»)\]]$/.test(prev);
        const isChapterHeader = /^(?:Quyển|Chương|Hồi|Phần)\s+\d+/i.test(trimmed);
        if (!endsWithSentencePunctuation && !isChapterHeader) {
          merged[prevIdx] = `${prev} ${trimmed}`;
          continue;
        }
      }
      merged.push(trimmed);
    }
    allLines = merged;
  }

  let text = allLines.join('\n');

  if (options.collapseBlankLines) {
    text = text.replace(/\n{3,}/g, '\n\n');
  }

  if (options.removeCommas) {
    text = text
      .replace(/,[^\S\n]*/g, ' ')
      .replace(/ +(?=\n)/g, '')
      .replace(/ {2,}/g, ' ');
  }

  if (options.fixSplitConsonants) {
    text = fixSplitVietnameseConsonants(text);
  }

  return text.trim();
}

export async function extractChapterText(
  filePath: string,
  startPage: number,
  endPage: number,
  cleanOptions: IPdfTextCleanOptions = {},
  startLineIndex?: number,
  endLineIndex?: number
): Promise<IPdfChapterTextResult> {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Không tìm thấy file PDF: ${resolvedPath}`);
  }

  const pdfDoc = await openPdfDocument(resolvedPath);
  try {
    const safeStart = Math.max(1, Math.min(startPage, pdfDoc.numPages));
    const safeEnd = Math.max(safeStart, Math.min(endPage, pdfDoc.numPages));

    const pageLinesList: string[][] = [];
    for (let p = safeStart; p <= safeEnd; p++) {
      let lines = await extractPageLines(pdfDoc, p);

      const sliceStart =
        p === safeStart && typeof startLineIndex === 'number' && startLineIndex > 0
          ? startLineIndex
          : 0;
      const sliceEnd =
        p === safeEnd && typeof endLineIndex === 'number' && endLineIndex >= 0
          ? endLineIndex
          : lines.length;

      if (sliceStart > 0 || sliceEnd < lines.length) {
        lines = lines.slice(sliceStart, sliceEnd);
      }

      pageLinesList.push(lines);
    }

    const rawText = pageLinesList.map((lines) => lines.join('\n')).join('\n\n').trim();
    const cleanedText = applyTextCleanOptions(pageLinesList, cleanOptions);
    const words = cleanedText ? cleanedText.split(/\s+/).filter(Boolean).length : 0;

    return {
      rawText,
      cleanedText,
      charCount: cleanedText.length,
      wordCount: words,
      pageCount: safeEnd - safeStart + 1,
    };
  } finally {
    await destroyPdfDoc(pdfDoc);
  }
}
