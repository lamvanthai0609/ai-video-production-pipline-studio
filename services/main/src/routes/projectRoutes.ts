import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { VideoProject } from '../models/VideoProject.js';
import { ProjectType } from '../models/ProjectType.js';
import {
  slugifyVietnamese,
  getProjectsRootDir,
  createProjectFolderStructure,
  syncProjectWithDisk,
  folderExists,
} from '../services/fileSystemService.js';

const router = Router();

// GET /api/projects - List all projects
router.get('/', async (_req: Request, res: Response) => {
  try {
    const projects = await VideoProject.find().populate('projectTypeId').sort({ updatedAt: -1 });
    res.json(projects);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/projects - Create project manually
router.post('/', async (req: Request, res: Response) => {
  try {
    const { title, customSlug, projectTypeId } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const rootDir = await getProjectsRootDir();
    const slug = customSlug ? slugifyVietnamese(customSlug) : slugifyVietnamese(title);

    let finalSlug = slug;
    let counter = 1;
    while (await VideoProject.findOne({ slug: finalSlug })) {
      finalSlug = `${slug}-${counter++}`;
    }

    const folderPath = path.join(rootDir, finalSlug);
    createProjectFolderStructure(folderPath);

    let resolvedTypeId = projectTypeId;
    if (!resolvedTypeId) {
      const defaultType =
        (await ProjectType.findOne({ isDefault: true, code: 'ai_stickman' })) ||
        (await ProjectType.findOne());
      if (defaultType) resolvedTypeId = defaultType._id;
    }

    const project = await VideoProject.create({
      title,
      slug: finalSlug,
      folderPath,
      projectTypeId: resolvedTypeId,
    });

    const populatedProject = await VideoProject.findById(project._id).populate('projectTypeId');
    res.status(201).json(populatedProject || project);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/projects/:id - Get project with automatic disk sync
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const syncRes = await syncProjectWithDisk(id);

    if (syncRes.folderMissing) {
      return res.json({
        project: syncRes.project,
        folderMissing: true,
        message: syncRes.error,
      });
    }

    if (!syncRes.project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    res.json({
      project: syncRes.project,
      folderMissing: false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/projects/:id/sync - Manual Sync Button
router.post('/:id/sync', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const syncRes = await syncProjectWithDisk(id);

    res.json({
      success: !syncRes.folderMissing,
      project: syncRes.project,
      folderMissing: syncRes.folderMissing,
      message: syncRes.error,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/projects/:id/recreate-folder - Broken folder recovery: recreate
router.post('/:id/recreate-folder', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const createRes = createProjectFolderStructure(project.folderPath);
    if (!createRes.success) {
      return res.status(500).json({ error: createRes.error });
    }

    const syncRes = await syncProjectWithDisk(id);
    res.json({
      success: true,
      project: syncRes.project,
      folderMissing: false,
      message: 'Đã tạo lại cấu trúc thư mục thành công!',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/projects/:id/update-folder - Broken folder recovery: change path
router.put('/:id/update-folder', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { newFolderPath } = req.body;
    if (!newFolderPath) return res.status(400).json({ error: 'newFolderPath is required' });

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    project.folderPath = path.resolve(newFolderPath);
    if (!folderExists(project.folderPath)) {
      createProjectFolderStructure(project.folderPath);
    }

    await project.save();
    const syncRes = await syncProjectWithDisk(id);

    res.json({
      success: true,
      project: syncRes.project,
      folderMissing: syncRes.folderMissing,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/projects/:id/type - Update project type
router.put('/:id/type', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { projectTypeId } = req.body;
    if (!projectTypeId) {
      return res.status(400).json({ error: 'projectTypeId is required' });
    }

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    project.projectTypeId = projectTypeId;
    await project.save();
    await project.populate('projectTypeId');

    res.json(project);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/projects/:id/step-verify - Toggle user verification checkbox
router.put('/:id/step-verify', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { stepKey, verified } = req.body;

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    if ((project.steps as any)[stepKey]) {
      (project.steps as any)[stepKey].verifiedByUser = !!verified;
      await project.save();
    }

    res.json(project);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/projects/:id - Delete project
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { deleteFolder } = req.query;
    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    if (deleteFolder === 'true' && fs.existsSync(project.folderPath)) {
      try {
        fs.rmSync(project.folderPath, { recursive: true, force: true });
      } catch (rmErr) {
        console.warn('Folder deletion warning:', rmErr);
      }
    }

    await VideoProject.findByIdAndDelete(id);
    res.json({ success: true, message: 'Project deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/projects/:id/file-content - Read text file content (script.txt, etc.)
router.get('/:id/file-content', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { filename } = req.query;
    if (!filename) return res.status(400).json({ error: 'filename is required' });

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const filePath = path.join(project.folderPath, String(filename));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File does not exist on disk' });
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    res.json({ filename, content });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/projects/:id/file-content - Save text file content
router.put('/:id/file-content', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { filename, content } = req.body;
    if (!filename) return res.status(400).json({ error: 'filename is required' });

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    if (!folderExists(project.folderPath)) {
      createProjectFolderStructure(project.folderPath);
    }

    const filePath = path.join(project.folderPath, String(filename));
    fs.writeFileSync(filePath, content || '', 'utf-8');

    // Trigger sync
    await syncProjectWithDisk(id);

    res.json({ success: true, message: `Saved ${filename}` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/projects/:id/media/:filename - Stream media with HTTP Range support
router.get('/:id/media/:filename', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const filename = String(req.params.filename);

    const project = await VideoProject.findById(id);
    if (!project) return res.status(404).send('Project not found');

    let filePath = path.join(project.folderPath, filename);
    // Also check scenes subfolder if looking for scene image
    if (!fs.existsSync(filePath)) {
      const scenePath = path.join(project.folderPath, 'scenes', filename);
      if (fs.existsSync(scenePath)) {
        filePath = scenePath;
      } else {
        return res.status(404).send('File not found');
      }
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    const ext = path.extname(filePath).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.mp3') contentType = 'audio/mpeg';
    else if (ext === '.mp4') contentType = 'video/mp4';
    else if (ext === '.wav') contentType = 'audio/wav';
    else if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.webp') contentType = 'image/webp';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const file = fs.createReadStream(filePath, { start, end });
      const head = {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': contentType,
      };
      res.writeHead(206, head);
      file.pipe(res);
    } else {
      const head = {
        'Content-Length': fileSize,
        'Content-Type': contentType,
      };
      res.writeHead(200, head);
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err: any) {
    res.status(500).send(err.message);
  }
});

export default router;
