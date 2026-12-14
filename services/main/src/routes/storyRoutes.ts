import { Router, Request, Response } from 'express';
import {
  fetchStoryChapters,
  getSupportedStorySites,
  inspectStoryUrl,
} from '../services/storyScraper/storyScraperService.js';
import { StoryChapterItem } from '../services/storyScraper/types.js';

const router = Router();

// GET /api/story/supported-sites
router.get('/supported-sites', (_req: Request, res: Response) => {
  res.json({ sites: getSupportedStorySites() });
});

// POST /api/story/inspect
router.post('/inspect', async (req: Request, res: Response) => {
  try {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'Vui lòng nhập đường dẫn truyện (URL).' });
    }

    const result = await inspectStoryUrl(url);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Không thể quét danh sách chương từ URL này.' });
  }
});

// POST /api/story/fetch-chapters
// Supports SSE progress streaming when stream=true query param is passed
router.post('/fetch-chapters', async (req: Request, res: Response) => {
  const { url, chapters } = req.body as { url?: string; chapters?: StoryChapterItem[] };

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Thiếu đường dẫn truyện (url).' });
  }
  if (!Array.isArray(chapters) || chapters.length === 0) {
    return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 chương để tải.' });
  }

  const useSse = req.query.stream === 'true' || req.headers.accept?.includes('text/event-stream');
  const abortController = new AbortController();

  res.on('close', () => {
    if (!res.writableFinished) {
      abortController.abort();
    }
  });

  if (useSse) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const result = await fetchStoryChapters(url, chapters, {
        signal: abortController.signal,
        onProgress: (progress) => {
          sendEvent('progress', progress);
        },
      });

      if (!abortController.signal.aborted) {
        sendEvent('done', result);
      }
    } catch (err: any) {
      sendEvent('error', { error: err?.message || 'Lỗi khi tải nội dung chương.' });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }

  try {
    const result = await fetchStoryChapters(url, chapters, {
      signal: abortController.signal,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Lỗi khi tải nội dung chương.' });
  }
});

export default router;
