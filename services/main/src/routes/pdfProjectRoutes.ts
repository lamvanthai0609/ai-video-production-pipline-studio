import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  createPdfProject,
  createVideoProjectFromMergedAudio,
  deletePdfProject,
  getPdfProjectById,
  listPdfProjects,
  mergeProjectChapters,
  updatePdfProject,
} from '../services/pdfProjectService.js';

const router = Router();

// GET /api/pdf-projects
router.get('/', async (_req: Request, res: Response) => {
  try {
    const projects = await listPdfProjects();
    res.json(projects);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi lấy danh sách dự án PDF' });
  }
});

// POST /api/pdf-projects
router.post('/', async (req: Request, res: Response) => {
  try {
    const { title, pdfPath, customFolderPath } = req.body;
    const project = await createPdfProject({ title, pdfPath, customFolderPath });
    res.status(201).json(project);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Không thể tạo dự án PDF' });
  }
});

// GET /api/pdf-projects/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const project = await getPdfProjectById(String(req.params.id));
    if (!project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án PDF' });
    }
    res.json(project);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi lấy chi tiết dự án PDF' });
  }
});

// PATCH /api/pdf-projects/:id
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const updated = await updatePdfProject(String(req.params.id), req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Không tìm thấy dự án PDF' });
    }
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Lỗi cập nhật cấu hình dự án PDF' });
  }
});

// DELETE /api/pdf-projects/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const deleteFiles = req.query.deleteFiles === 'true';
    const ok = await deletePdfProject(String(req.params.id), deleteFiles);
    if (!ok) {
      return res.status(404).json({ error: 'Không tìm thấy dự án PDF' });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi xóa dự án PDF' });
  }
});

// POST /api/pdf-projects/:id/merge - Ghép nhiều chương đã export thành 1 file audio duy nhất
router.post('/:id/merge', async (req: Request, res: Response) => {
  try {
    const { chapters, outputName, outputFormat } = req.body;
    const mergedItem = await mergeProjectChapters(String(req.params.id), {
      chapters,
      outputName,
      outputFormat: outputFormat === 'wav' ? 'wav' : 'mp3',
    });
    res.json(mergedItem);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Lỗi khi ghép audio các chương' });
  }
});

// POST /api/pdf-projects/:id/create-video-project - Tạo dự án Video từ bản audio đã ghép
router.post('/:id/create-video-project', async (req: Request, res: Response) => {
  try {
    const { mergedAudioId, videoTitle } = req.body;
    if (!mergedAudioId) {
      return res.status(400).json({ error: 'Thiếu mergedAudioId' });
    }
    const videoProject = await createVideoProjectFromMergedAudio(
      String(req.params.id),
      String(mergedAudioId),
      videoTitle
    );
    res.status(201).json(videoProject);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Không thể tạo dự án Video từ bản ghép' });
  }
});

// GET /api/pdf-projects/:id/stream-audio?filePath=... - Stream file audio trong thư mục dự án
router.get('/:id/stream-audio', async (req: Request, res: Response) => {
  try {
    const project = await getPdfProjectById(String(req.params.id));
    if (!project) {
      return res.status(404).send('Không tìm thấy dự án');
    }
    const rawFilePath = String(req.query.filePath || '');
    if (!rawFilePath) {
      return res.status(400).send('Thiếu filePath');
    }

    const resolvedTarget = path.resolve(rawFilePath);
    const resolvedRoot = path.resolve(project.folderPath);
    if (!resolvedTarget.startsWith(resolvedRoot)) {
      return res.status(403).send('Không có quyền truy cập file ngoài thư mục dự án');
    }
    if (!fs.existsSync(resolvedTarget)) {
      return res.status(404).send('File audio không tồn tại');
    }

    const ext = path.extname(resolvedTarget).toLowerCase();
    res.setHeader('Content-Type', ext === '.wav' ? 'audio/wav' : 'audio/mpeg');
    fs.createReadStream(resolvedTarget).pipe(res);
  } catch (err: any) {
    res.status(500).send(err.message || 'Lỗi stream audio');
  }
});

export default router;
