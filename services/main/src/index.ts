import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { CONFIG } from './config.js';
import { seedDefaultPrompts } from './models/PromptTemplate.js';
import { seedDefaultProjectTypes } from './models/ProjectType.js';
import { AppSettings } from './models/AppSettings.js';
import { getBinaries } from './services/ffmpegService.js';

import systemRoutes from './routes/systemRoutes.js';
import promptRoutes from './routes/promptRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import projectRoutes from './routes/projectRoutes.js';
import pipelineRoutes from './routes/pipelineRoutes.js';
import toolRoutes from './routes/toolRoutes.js';
import ttsRoutes from './routes/ttsRoutes.js';
import flowImageRoutes from './routes/flowImageRoutes.js';
import projectTypeRoutes from './routes/projectTypeRoutes.js';
import projectLabelRoutes from './routes/projectLabelRoutes.js';
import storyRoutes from './routes/storyRoutes.js';
import pdfTtsRoutes from './routes/pdfTtsRoutes.js';
import pdfProjectRoutes from './routes/pdfProjectRoutes.js';

const app = express();

// Middleware
app.use(
  cors({
    origin: [
      CONFIG.CLIENT_URL,
      `http://localhost:${CONFIG.CLIENT_PORT}`,
      `http://127.0.0.1:${CONFIG.CLIENT_PORT}`,
    ],
    credentials: true,
  })
);
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health Check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'AI Video Production Pipeline Studio API',
  });
});

// Mount Routes
app.use('/api/system', systemRoutes);
app.use('/api/prompts', promptRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/project-types', projectTypeRoutes);
app.use('/api/project-labels', projectLabelRoutes);
app.use('/api/pipeline', pipelineRoutes);
app.use('/api/tools', toolRoutes);
app.use('/api/tts', ttsRoutes);
app.use('/api/flow-image', flowImageRoutes);
app.use('/api/story', storyRoutes);
app.use('/api/pdf-tts', pdfTtsRoutes);
app.use('/api/pdf-projects', pdfProjectRoutes);

// Serve built client static files when running inside packaged Electron app
const clientDistDir = process.env.CLIENT_DIST_DIR;
if (clientDistDir && fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

// Global Error Handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Global Error Handler]:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
  });
});

// Initialize database and start server
async function startServer() {
  try {
    console.log(`Connecting to MongoDB at ${CONFIG.MONGODB_URI}...`);
    await mongoose.connect(CONFIG.MONGODB_URI);
    console.log('MongoDB connected successfully.');

    // Seed default AppSettings if not present
    const existingSettings = await AppSettings.findOne();
    if (!existingSettings) {
      await AppSettings.create({
        projectsRootDir: CONFIG.DEFAULT_PROJECTS_ROOT_DIR,
        geminiModel: CONFIG.DEFAULT_GEMINI_MODEL,
        geminiApiKey: CONFIG.GEMINI_API_KEY,
      });
      console.log('Initialized AppSettings singleton document.');
    }

    // Seed default Prompts
    await seedDefaultPrompts();

    // Seed default Project Types
    await seedDefaultProjectTypes();

    // Check binaries
    const binaries = getBinaries();
    console.log('FFmpeg status:', binaries.ffmpegAvailable ? `Found at ${binaries.ffmpegPath}` : 'NOT FOUND');
    console.log('FFprobe status:', binaries.ffprobeAvailable ? `Found at ${binaries.ffprobePath}` : 'NOT FOUND');

    app.listen(CONFIG.PORT, () => {
      console.log(`AI Video Studio Backend is running on http://localhost:${CONFIG.PORT}`);
    });
  } catch (error) {
    console.error('Fatal error starting backend server:', error);
    process.exit(1);
  }
}

startServer();
