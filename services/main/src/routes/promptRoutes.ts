import { Router, Request, Response } from 'express';
import { PromptTemplate } from '../models/PromptTemplate.js';
import { VideoProject } from '../models/VideoProject.js';

const router = Router();

// GET /api/prompts
router.get('/', async (req: Request, res: Response) => {
  try {
    const { category } = req.query;
    const filter: any = {};
    if (category) filter.category = category;

    const templates = await PromptTemplate.find(filter).sort({ updatedAt: -1 });
    res.json(templates);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/prompts
router.post('/', async (req: Request, res: Response) => {
  try {
    const { title, category, content } = req.body;
    if (!title || !content) {
      return res.status(400).json({ error: 'Title and content are required' });
    }

    const template = await PromptTemplate.create({
      title,
      category: category || 'GENERAL',
      content,
    });
    res.status(201).json(template);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/prompts/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const template = await PromptTemplate.findById(req.params.id);
    if (!template) return res.status(404).json({ error: 'Prompt template not found' });
    res.json(template);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/prompts/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { title, category, content } = req.body;
    const template = await PromptTemplate.findById(req.params.id);
    if (!template) return res.status(404).json({ error: 'Prompt template not found' });

    if (title !== undefined) template.title = title;
    if (category !== undefined) template.category = category;
    if (content !== undefined) template.content = content;

    await template.save();
    res.json(template);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/prompts/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const template = await PromptTemplate.findByIdAndDelete(req.params.id);
    if (!template) return res.status(404).json({ error: 'Prompt template not found' });
    await VideoProject.updateMany(
      { scriptPromptTemplateId: template._id },
      { $set: { scriptPromptTemplateId: null } }
    );
    res.json({ success: true, message: 'Template deleted' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/prompts/:id/duplicate
router.post('/:id/duplicate', async (req: Request, res: Response) => {
  try {
    const original = await PromptTemplate.findById(req.params.id);
    if (!original) return res.status(404).json({ error: 'Original template not found' });

    const duplicate = await PromptTemplate.create({
      title: `${original.title} (Bản sao)`,
      category: original.category,
      content: original.content,
    });
    res.status(201).json(duplicate);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
