import { Router, Request, Response } from 'express';
import { ProjectLabel } from '../models/ProjectLabel.js';
import { VideoProject } from '../models/VideoProject.js';

const router = Router();

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const DEFAULT_LABEL_COLOR = '#6366f1';

function normalizeColor(color: unknown): string {
  if (typeof color === 'string' && HEX_COLOR_REGEX.test(color.trim())) {
    return color.trim();
  }
  return DEFAULT_LABEL_COLOR;
}

// GET /api/project-labels - List all project labels
router.get('/', async (_req: Request, res: Response) => {
  try {
    const labels = await ProjectLabel.find().sort({ createdAt: 1 });
    res.json(labels);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/project-labels - Create a new label
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, color } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Tên label là bắt buộc' });
    }

    const trimmedName = name.trim();
    const existing = await ProjectLabel.findOne({ name: trimmedName });
    if (existing) {
      return res.status(400).json({ error: `Label '${trimmedName}' đã tồn tại` });
    }

    const label = await ProjectLabel.create({
      name: trimmedName,
      color: normalizeColor(color),
    });

    res.status(201).json(label);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/project-labels/:id - Update a label
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, color } = req.body;

    const label = await ProjectLabel.findById(id);
    if (!label) {
      return res.status(404).json({ error: 'Không tìm thấy label' });
    }

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Tên label không hợp lệ' });
      }
      const trimmedName = name.trim();
      const duplicate = await ProjectLabel.findOne({ name: trimmedName, _id: { $ne: id } });
      if (duplicate) {
        return res.status(400).json({ error: `Label '${trimmedName}' đã tồn tại` });
      }
      label.name = trimmedName;
    }

    if (color !== undefined) {
      label.color = normalizeColor(color);
    }

    await label.save();
    res.json(label);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/project-labels/:id - Delete a label and detach from projects
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const label = await ProjectLabel.findById(id);
    if (!label) {
      return res.status(404).json({ error: 'Không tìm thấy label' });
    }

    await VideoProject.updateMany({ labelIds: id }, { $pull: { labelIds: id } });
    await ProjectLabel.findByIdAndDelete(id);

    res.json({ success: true, message: 'Đã xóa label thành công' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
