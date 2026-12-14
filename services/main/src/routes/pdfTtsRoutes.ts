import { Router, Request, Response } from 'express';
import { execFile } from 'child_process';
import {
  analyzePdf,
  extractChapterText,
  IPdfTextCleanOptions,
} from '../services/pdfChapterService.js';
import {
  cancelPdfBatchExportJob,
  checkExportedChapters,
  getPdfBatchExportJob,
  startPdfBatchExportJob,
} from '../services/pdfTtsExportService.js';

const router = Router();

function runPowerShellDialog(script: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-EncodedCommand', encoded],
      { windowsHide: true },
      (err, stdout) => {
        if (err) return reject(err);
        const trimmed = stdout.trim();
        resolve(trimmed.length > 0 ? trimmed : null);
      }
    );
  });
}

// POST /api/pdf-tts/browse-file - Chọn file PDF bằng Windows Dialog
router.post('/browse-file', async (_req: Request, res: Response) => {
  try {
    const script = `
      Add-Type -AssemblyName System.Windows.Forms
      $dialog = New-Object System.Windows.Forms.OpenFileDialog
      $dialog.Filter = "PDF Files (*.pdf)|*.pdf|All Files (*.*)|*.*"
      $dialog.Title = "Chọn file PDF truyện"
      if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        Write-Output $dialog.FileName
      }
    `;
    const filePath = await runPowerShellDialog(script);
    res.json({ filePath });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể mở hộp thoại chọn file' });
  }
});

// POST /api/pdf-tts/browse-folder - Chọn thư mục xuất audio bằng Windows Dialog
router.post('/browse-folder', async (_req: Request, res: Response) => {
  try {
    const script = `
      Add-Type -AssemblyName System.Windows.Forms
      $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
      $dialog.Description = "Chọn thư mục lưu file audio TTS"
      if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        Write-Output $dialog.SelectedPath
      }
    `;
    const folderPath = await runPowerShellDialog(script);
    res.json({ folderPath });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể mở hộp thoại chọn thư mục' });
  }
});

// POST /api/pdf-tts/analyze - Đọc metadata và đánh chỉ mục chương của file PDF
router.post('/analyze', async (req: Request, res: Response) => {
  try {
    const { filePath, detectionMode, customRegex, forceRefresh } = req.body;
    if (!filePath || typeof filePath !== 'string') {
      return res.status(400).json({ error: 'Vui lòng cung cấp đường dẫn file PDF' });
    }

    const result = await analyzePdf(filePath, {
      detectionMode,
      customRegex,
      forceRefresh: Boolean(forceRefresh),
    });
    res.json(result);
  } catch (err: any) {
    console.error('[PDF Analyze Error]:', err);
    res.status(500).json({ error: err.message || 'Lỗi khi phân tích file PDF' });
  }
});

// POST /api/pdf-tts/chapter-text - Trích xuất text của 1 chương theo startPage/endPage + cleanOptions
router.post('/chapter-text', async (req: Request, res: Response) => {
  try {
    const { filePath, startPage, endPage, startLineIndex, endLineIndex, cleanOptions } = req.body as {
      filePath: string;
      startPage: number;
      endPage: number;
      startLineIndex?: number;
      endLineIndex?: number;
      cleanOptions?: IPdfTextCleanOptions;
    };

    if (!filePath || !startPage || !endPage) {
      return res.status(400).json({ error: 'Thiếu filePath, startPage hoặc endPage' });
    }

    const result = await extractChapterText(
      filePath,
      Number(startPage),
      Number(endPage),
      cleanOptions || {},
      typeof startLineIndex === 'number' ? startLineIndex : undefined,
      typeof endLineIndex === 'number' ? endLineIndex : undefined
    );
    res.json(result);
  } catch (err: any) {
    console.error('[PDF Chapter Text Error]:', err);
    res.status(500).json({ error: err.message || 'Lỗi khi đọc nội dung chương từ PDF' });
  }
});

// POST /api/pdf-tts/check-exported - Kiểm tra các chương đã có file output trong thư mục
router.post('/check-exported', (req: Request, res: Response) => {
  try {
    const { outputDir, chapters, outputFormat } = req.body;
    if (!outputDir || !Array.isArray(chapters)) {
      return res.status(400).json({ error: 'Thiếu outputDir hoặc danh sách chapters' });
    }
    const exportedMap = checkExportedChapters(
      outputDir,
      chapters,
      outputFormat === 'wav' ? 'wav' : 'mp3'
    );
    res.json({ exportedMap });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi kiểm tra file đã export' });
  }
});

// POST /api/pdf-tts/export - Bắt đầu job Batch TTS Export
router.post('/export', (req: Request, res: Response) => {
  try {
    const {
      filePath,
      chapters,
      outputDir,
      cleanOptions,
      ttsConfig,
      skipExisting,
      mergeIntoSingleFile,
      mergedFileName,
      editedTexts,
    } = req.body;

    if (!filePath || !Array.isArray(chapters) || chapters.length === 0 || !outputDir) {
      return res.status(400).json({
        error: 'Vui lòng chọn file PDF, ít nhất 1 chương và thư mục lưu output',
      });
    }

    const job = startPdfBatchExportJob({
      filePath,
      chapters,
      outputDir,
      cleanOptions: cleanOptions || {},
      ttsConfig: {
        model: ttsConfig?.model || 'vieneu/v3-turbo',
        speaker: ttsConfig?.speaker || undefined,
        language: ttsConfig?.language || undefined,
        pauseDuration: ttsConfig?.pauseDuration ?? 0.25,
        targetLufs: ttsConfig?.targetLufs ?? null,
        outputFormat: ttsConfig?.outputFormat === 'wav' ? 'wav' : 'mp3',
        chunkSizeWords: ttsConfig?.chunkSizeWords || 80,
        exportSrt: Boolean(ttsConfig?.exportSrt),
      },
      skipExisting: Boolean(skipExisting),
      mergeIntoSingleFile: Boolean(mergeIntoSingleFile),
      mergedFileName,
      editedTexts,
    });

    res.json(job);
  } catch (err: any) {
    console.error('[PDF Batch Export Error]:', err);
    res.status(500).json({ error: err.message || 'Không thể khởi tạo job export TTS' });
  }
});

// GET /api/pdf-tts/export/:jobId - Lấy tiến độ job Batch Export
router.get('/export/:jobId', (req: Request, res: Response) => {
  const job = getPdfBatchExportJob(String(req.params.jobId));
  if (!job) {
    return res.status(404).json({ error: 'Không tìm thấy job export' });
  }
  res.json(job);
});

// POST /api/pdf-tts/export/:jobId/cancel - Hủy job Batch Export
router.post('/export/:jobId/cancel', async (req: Request, res: Response) => {
  const ok = await cancelPdfBatchExportJob(String(req.params.jobId));
  if (!ok) {
    return res.status(404).json({ error: 'Không tìm thấy job để hủy' });
  }
  res.json({ success: true });
});

export default router;
