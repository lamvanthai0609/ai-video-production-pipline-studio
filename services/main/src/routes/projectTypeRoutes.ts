import { Router, Request, Response } from 'express';
import { ProjectType, AVAILABLE_PIPELINE_STEPS } from '../models/ProjectType.js';
import { VideoProject } from '../models/VideoProject.js';
import { slugifyVietnamese } from '../services/fileSystemService.js';

const router = Router();

// GET /api/project-types - List all project types
router.get('/', async (_req: Request, res: Response) => {
  try {
    const types = await ProjectType.find().sort({ isDefault: -1, createdAt: 1 });
    res.json(types);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/project-types/available-steps - List of standard steps available to configure
router.get('/available-steps', (_req: Request, res: Response) => {
  res.json(AVAILABLE_PIPELINE_STEPS);
});

// POST /api/project-types - Create new project type
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, code, description, steps } = req.body;
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Tên loại dự án là bắt buộc' });
    }

    const finalCode = (code && typeof code === 'string' && code.trim())
      ? code.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_')
      : slugifyVietnamese(name).replace(/-/g, '_');

    const existing = await ProjectType.findOne({ code: finalCode });
    if (existing) {
      return res.status(400).json({ error: `Mã loại dự án '${finalCode}' đã tồn tại` });
    }

    const validatedSteps = Array.isArray(steps) && steps.length > 0
      ? steps.map((s: any, idx: number) => ({
          key: s.key,
          name: s.name || s.key,
          order: idx + 1,
          description: s.description || '',
          fileName: s.fileName || '',
          isRequired: Boolean(s.isRequired),
        }))
      : AVAILABLE_PIPELINE_STEPS;

    const projectType = await ProjectType.create({
      name: name.trim(),
      code: finalCode,
      description: description || '',
      isDefault: false,
      steps: validatedSteps,
    });

    res.status(201).json(projectType);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/project-types/:id - Update project type
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, steps } = req.body;

    const projectType = await ProjectType.findById(id);
    if (!projectType) {
      return res.status(404).json({ error: 'Không tìm thấy loại dự án' });
    }

    if (name && typeof name === 'string') {
      projectType.name = name.trim();
    }
    if (description !== undefined) {
      projectType.description = description;
    }
    if (Array.isArray(steps) && steps.length > 0) {
      projectType.steps = steps.map((s: any, idx: number) => ({
        key: s.key,
        name: s.name || s.key,
        order: idx + 1,
        description: s.description || '',
        fileName: s.fileName || '',
        isRequired: Boolean(s.isRequired),
      }));
    }

    await projectType.save();
    res.json(projectType);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/project-types/:id - Delete project type
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const projectType = await ProjectType.findById(id);
    if (!projectType) {
      return res.status(404).json({ error: 'Không tìm thấy loại dự án' });
    }

    if (projectType.isDefault) {
      return res.status(400).json({ error: 'Không thể xóa loại dự án mặc định của hệ thống' });
    }

    // Check if any project is using this projectType
    const inUse = await VideoProject.countDocuments({ projectTypeId: id });
    if (inUse > 0) {
      return res.status(400).json({
        error: `Không thể xóa loại dự án này vì đang có ${inUse} dự án sử dụng. Hãy chuyển đổi loại dự án trước.`,
      });
    }

    await ProjectType.findByIdAndDelete(id);
    res.json({ success: true, message: 'Đã xóa loại dự án thành công' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
