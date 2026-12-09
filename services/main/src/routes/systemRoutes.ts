import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { getBinaries } from '../services/ffmpegService.js';
import { getProjectsRootDir, folderExists, openInExplorer } from '../services/fileSystemService.js';
import { AppSettings } from '../models/AppSettings.js';
import { getActiveGeminiModel } from '../services/geminiService.js';
import { CONFIG } from '../config.js';

const router = Router();

// GET /api/system/status
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const binaries = getBinaries();
    const rootDir = await getProjectsRootDir();
    const currentModel = await getActiveGeminiModel();
    const mongoConnected = mongoose.connection.readyState === 1;
    const rootDirExists = folderExists(rootDir);

    res.json({
      ...binaries,
      mongoConnected,
      projectsRootDir: rootDir,
      rootDirExists,
      currentModel,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/system/settings
router.get('/settings', async (_req: Request, res: Response) => {
  try {
    let settings = await AppSettings.findOne();
    if (!settings) {
      settings = await AppSettings.create({
        projectsRootDir: CONFIG.DEFAULT_PROJECTS_ROOT_DIR,
        geminiModel: CONFIG.DEFAULT_GEMINI_MODEL,
        geminiApiKey: CONFIG.GEMINI_API_KEY,
      });
    }
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/system/settings
router.put('/settings', async (req: Request, res: Response) => {
  try {
    const { projectsRootDir, geminiModel, geminiApiKey, imageProvider, flowUrl, flowModelName } = req.body;
    let settings = await AppSettings.findOne();

    if (!settings) {
      settings = new AppSettings({
        projectsRootDir: projectsRootDir || CONFIG.DEFAULT_PROJECTS_ROOT_DIR,
        geminiModel: geminiModel || CONFIG.DEFAULT_GEMINI_MODEL,
        geminiApiKey: geminiApiKey || '',
        imageProvider: imageProvider || 'google_flow',
        flowUrl: flowUrl || 'https://flow.google.com/',
        flowModelName: flowModelName || '',
      });
    } else {
      if (projectsRootDir !== undefined) settings.projectsRootDir = projectsRootDir;
      if (geminiModel !== undefined) settings.geminiModel = geminiModel;
      if (geminiApiKey !== undefined) settings.geminiApiKey = geminiApiKey;
      if (imageProvider !== undefined) settings.imageProvider = imageProvider;
      if (flowUrl !== undefined) settings.flowUrl = flowUrl;
      if (flowModelName !== undefined) settings.flowModelName = flowModelName;
    }

    await settings.save();
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/system/open-folder
router.post('/open-folder', async (req: Request, res: Response) => {
  try {
    const { folderPath } = req.body;
    if (!folderPath) {
      return res.status(400).json({ error: 'folderPath is required' });
    }

    const opened = await openInExplorer(folderPath);
    res.json({ success: opened });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
