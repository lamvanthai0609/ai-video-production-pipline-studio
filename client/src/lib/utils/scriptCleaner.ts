/**
 * Utility for converting HTML scripts to clean text and unmasking censored keywords (e.g. c.h.ặ.t -> chặt)
 */

export interface ScriptCleanResult {
  text: string;
  paragraphCount: number;
  fixedWordsCount: number;
}

// Regex to detect censored words written with dots/hyphens/underscores between individual letters
// e.g., c.h.ặ.t, g.i.ế.t, c.h.ế.t, m.á.u, đ.á.n.h, c-h-ặ-t, c_h_ặ_t
const CENSORED_DOT_WORD_REGEX = /\b[\p{L}](?:[._\-][\p{L}])+\b/gu;

// Common watermark, donation, copyright, and promotional patterns in Vietnamese story websites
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
  /like\s*fanpage/i,
  /bản\s*quyền\s*thuộc\s*về/i,
  /mọi\s*ý\s*kiến\s*đóng\s*góp/i,
  /cấm\s*sao\s*chép/i,
  /chia\s*sẻ\s*tại/i,
  /link\s*tải/i,
];

/**
 * Checks if a string contains promotional or watermark phrases
 */
export function isPromotionalText(text: string): boolean {
  if (!text) return false;
  return PROMOTIONAL_WATERMARK_PATTERNS.some((pattern) => pattern.test(text));
}

const STANDALONE_NUMBER_REGEX = /^[(\[—–\-*\s]*\d{1,4}[.)\]—–\-*\s]*$/;
const CHAPTER_HEADING_REGEX =
  /^(?:chương|chuong|chapter|hồi|hoi|phần|phan|quyển|quyen)\s+\d+(?:\s*[:.\-–—].*)?$/i;

export function isChapterHeadingOrNumber(text: string): boolean {
  const trimmed = text?.trim();
  if (!trimmed) return false;
  if (STANDALONE_NUMBER_REGEX.test(trimmed)) return true;
  if (trimmed.length <= 160 && CHAPTER_HEADING_REGEX.test(trimmed)) return true;
  return false;
}

/**
 * Decensors words with dots/hyphens/underscores between single letters (e.g., "c.h.ặ.t" -> "chặt")
 * Does not affect standard sentence punctuation (e.g., "...vô lăng. Từ nhỏ...")
 * Does not affect decimals (e.g., 3.14, 5.5)
 */
export function decensorText(input: string): { text: string; fixedCount: number } {
  let fixedCount = 0;

  const result = input.replace(CENSORED_DOT_WORD_REGEX, (match) => {
    // If the token contains dots, underscores, or hyphens between single letters, remove them
    const unmasked = match.replace(/[._\-]/g, '');
    if (unmasked !== match) {
      fixedCount++;
      return unmasked;
    }
    return match;
  });

  return { text: result, fixedCount };
}

/**
 * Converts HTML markup to clean script text:
 * 1. Strips out advertising containers, <a> links, and wrapper tags (e.g., <p><em>Ủng hộ tác giả... <a>...</a></em></p>)
 * 2. Removes watermarks, donation CTAs, and copyright notices
 * 3. Extracts clean text exclusively from valid story <p> paragraphs
 * 4. Applies word decensoring (e.g., c.h.ặ.t -> chặt)
 * 5. Normalizes whitespace and paragraph breaks
 */
export function cleanHtmlToScriptText(rawInput: string): ScriptCleanResult {
  if (!rawInput || !rawInput.trim()) {
    return { text: '', paragraphCount: 0, fixedWordsCount: 0 };
  }

  const isHtml = /<[a-z][\s\S]*>/i.test(rawInput);
  let paragraphs: string[] = [];

  if (isHtml && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawInput, 'text/html');

      // 1. Remove non-content technical elements
      const technicalSelectors = ['script', 'style', 'noscript', 'iframe', 'button', 'input', 'form', 'svg', 'canvas'];
      technicalSelectors.forEach((sel) => {
        doc.querySelectorAll(sel).forEach((el) => el.remove());
      });

      // 2. Handle <a> links and their enclosing promotional wrappers (e.g., <p><em>Ủng hộ tác giả... <a>Link</a></em></p>)
      const allLinks = Array.from(doc.querySelectorAll('a'));
      allLinks.forEach((linkEl) => {
        // Check if the link is nested inside promotional containers (em, strong, b, span, blockquote)
        const wrapper = linkEl.closest('em, strong, b, blockquote, font');
        const pParent = linkEl.closest('p');

        if (wrapper) {
          // If the wrapper contains promotional text or link, remove the entire wrapper
          wrapper.remove();
        } else {
          linkEl.remove();
        }

        // If the parent <p> is now empty or consists purely of promotional leftover words, remove the whole <p>
        if (pParent) {
          const remainingText = pParent.textContent?.trim() || '';
          if (!remainingText || isPromotionalText(remainingText) || remainingText.length < 5) {
            pParent.remove();
          }
        }
      });

      // 3. Remove any remaining elements (em, strong, b, p, div) that match promotional / watermark patterns
      const suspectElements = Array.from(doc.querySelectorAll('em, strong, b, blockquote, p, div, span'));
      suspectElements.forEach((el) => {
        const text = el.textContent?.trim() || '';
        if (isPromotionalText(text)) {
          el.remove();
        }
      });

      // 4. Extract story text strictly from remaining <p> tags
      const pElements = Array.from(doc.querySelectorAll('p'));
      if (pElements.length > 0) {
        pElements.forEach((p) => {
          const text = p.textContent?.trim();
          if (text && !isPromotionalText(text)) {
            paragraphs.push(text);
          }
        });
      } else {
        // Fallback: If no <p> tags exist, use line breaks
        doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        const bodyText = doc.body.textContent || '';
        paragraphs = bodyText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && !isPromotionalText(line));
      }
    } catch (err) {
      console.warn('[cleanHtmlToScriptText] DOMParser failed, using fallback regex:', err);
      // Fallback regex if parser fails
      const stripped = rawInput
        .replace(/<(script|style|a|strong|em|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<[^>]+>/g, '\n');
      paragraphs = stripped
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !isPromotionalText(s));
    }
  } else {
    // Input is already plain text, split into paragraphs
    paragraphs = rawInput
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && !isPromotionalText(p));

    if (paragraphs.length === 1 && paragraphs[0].includes('\n')) {
      paragraphs = paragraphs[0]
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !isPromotionalText(s));
    }
  }

  // 5. Decensor words in each paragraph and normalize spaces
  let totalFixedWords = 0;
  const processedParagraphs = paragraphs.map((para) => {
    // 1. Decensor words like c.h.ặ.t -> chặt
    const { text: decensored, fixedCount } = decensorText(para);
    totalFixedWords += fixedCount;

    // 2. Normalize multiple spaces within the paragraph
    return decensored.replace(/[ \t]+/g, ' ').trim();
  });

  // Filter out any empty paragraphs, chapter headings, or standalone numbers
  const cleanList = processedParagraphs.filter(
    (para) => Boolean(para) && !isChapterHeadingOrNumber(para)
  );

  return {
    text: cleanList.join('\n\n'),
    paragraphCount: cleanList.length,
    fixedWordsCount: totalFixedWords,
  };
}
