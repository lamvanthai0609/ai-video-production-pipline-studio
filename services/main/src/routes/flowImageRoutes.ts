import { Router, Request, Response } from 'express';
import {
  clearFlowLogs,
  closeFlowAuthWindow,
  getFlowImageStatus,
  getFlowLogs,
  openFlowAuthWindow,
  startFlowImageService,
  stopFlowImageService,
} from '../services/flowImageManagerService.js';
import { CONFIG } from '../config.js';
import { VideoProject } from '../models/VideoProject.js';
import { AppSettings } from '../models/AppSettings.js';

const router = Router();

// GET /api/flow-image/status
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const status = await getFlowImageStatus();
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi kiểm tra trạng thái Flow Image' });
  }
});

// POST /api/flow-image/start
router.post('/start', async (req: Request, res: Response) => {
  try {
    const { projectId, flowUrl } = (req.body || {}) as { projectId?: string; flowUrl?: string };
    const settings = await AppSettings.findOne();
    const defaultFlowUrl = settings?.flowUrl || 'https://flow.google.com/';
    let startupFlowUrl = flowUrl || defaultFlowUrl;

    if (projectId) {
      const project = await VideoProject.findById(projectId);
      if (project?.flowProjectUrl) {
        startupFlowUrl = project.flowProjectUrl;
      } else if (project?.flowProjectId) {
        startupFlowUrl = `${defaultFlowUrl.replace(/\/+$/, '')}/project/${project.flowProjectId}`;
      }
    }

    const result = await startFlowImageService({
      startupFlowUrl,
      defaultFlowUrl,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi khởi động Flow Image Service' });
  }
});

// POST /api/flow-image/stop
router.post('/stop', async (_req: Request, res: Response) => {
  try {
    const result = await stopFlowImageService();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi dừng Flow Image Service' });
  }
});

// POST /api/flow-image/auth/open
router.post('/auth/open', async (req: Request, res: Response) => {
  try {
    const { flowUrl } = req.body || {};
    const result = await openFlowAuthWindow(flowUrl);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể mở cửa sổ Chrome đăng nhập' });
  }
});

// POST /api/flow-image/auth/close
router.post('/auth/close', async (_req: Request, res: Response) => {
  try {
    const result = await closeFlowAuthWindow();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể đóng cửa sổ Chrome đăng nhập' });
  }
});

// GET /api/flow-image/jobs/:jobId
router.get('/jobs/:jobId', async (req: Request, res: Response) => {
  try {
    const baseUrl = CONFIG.FLOW_IMAGE_SERVICE_URL.replace(/\/+$/, '');
    const upstream = await fetch(`${baseUrl}/jobs/${req.params.jobId}`, {
      signal: AbortSignal.timeout(5000),
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể kiểm tra trạng thái job' });
  }
});

// GET /api/flow-image/logs
router.get('/logs', (_req: Request, res: Response) => {
  res.json({ logs: getFlowLogs() });
});

// POST /api/flow-image/logs/clear
router.post('/logs/clear', (_req: Request, res: Response) => {
  clearFlowLogs();
  res.json({ success: true });
});

export default router;
