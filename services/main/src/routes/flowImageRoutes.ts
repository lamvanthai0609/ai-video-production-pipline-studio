import { Router, Request, Response } from 'express';
import {
  clearFlowLogs,
  closeFlowAuthWindow,
  getAllFlowImageStatuses,
  getFlowImageStatus,
  getFlowLogs,
  openFlowAuthWindow,
  startFlowImageService,
  stopFlowImageService,
} from '../services/flowImageManagerService.js';
import { resolveFlowProfile } from '../config.js';
import { VideoProject } from '../models/VideoProject.js';
import { AppSettings } from '../models/AppSettings.js';

const router = Router();

function getProfileIdFromReq(req: Request) {
  const raw =
    (typeof req.query?.profileId === 'string' && req.query.profileId) ||
    (typeof req.body?.profileId === 'string' && req.body.profileId) ||
    'profile1';
  return resolveFlowProfile(raw).id;
}

// GET /api/flow-image/profiles
router.get('/profiles', async (_req: Request, res: Response) => {
  try {
    const profiles = await getAllFlowImageStatuses();
    res.json({ profiles });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi lấy danh sách Flow Image profile' });
  }
});

// GET /api/flow-image/status?profileId=profile1|profile2
router.get('/status', async (req: Request, res: Response) => {
  try {
    const profileId = getProfileIdFromReq(req);
    const status = await getFlowImageStatus(profileId);
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi kiểm tra trạng thái Flow Image' });
  }
});

// POST /api/flow-image/start
router.post('/start', async (req: Request, res: Response) => {
  try {
    const { projectId, flowUrl, profileId } = (req.body || {}) as {
      projectId?: string;
      flowUrl?: string;
      profileId?: string;
    };
    const resolvedProfileId = resolveFlowProfile(profileId).id;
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
      profileId: resolvedProfileId,
      startupFlowUrl,
      defaultFlowUrl,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi khởi động Flow Image Service' });
  }
});

// POST /api/flow-image/stop
router.post('/stop', async (req: Request, res: Response) => {
  try {
    const profileId = getProfileIdFromReq(req);
    const result = await stopFlowImageService(profileId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Lỗi khi dừng Flow Image Service' });
  }
});

// POST /api/flow-image/auth/open
router.post('/auth/open', async (req: Request, res: Response) => {
  try {
    const { flowUrl, profileId } = (req.body || {}) as { flowUrl?: string; profileId?: string };
    const resolvedProfileId = resolveFlowProfile(profileId).id;
    const result = await openFlowAuthWindow(flowUrl, resolvedProfileId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể mở cửa sổ Chrome đăng nhập' });
  }
});

// POST /api/flow-image/auth/close
router.post('/auth/close', async (req: Request, res: Response) => {
  try {
    const profileId = getProfileIdFromReq(req);
    const result = await closeFlowAuthWindow(profileId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể đóng cửa sổ Chrome đăng nhập' });
  }
});

// GET /api/flow-image/jobs/:jobId?profileId=profile1|profile2
router.get('/jobs/:jobId', async (req: Request, res: Response) => {
  try {
    const profile = resolveFlowProfile(
      typeof req.query?.profileId === 'string' ? req.query.profileId : undefined
    );
    const baseUrl = profile.url.replace(/\/+$/, '');
    const upstream = await fetch(`${baseUrl}/jobs/${req.params.jobId}`, {
      signal: AbortSignal.timeout(5000),
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Không thể kiểm tra trạng thái job' });
  }
});

// GET /api/flow-image/logs?profileId=profile1|profile2
router.get('/logs', (req: Request, res: Response) => {
  const profileId = getProfileIdFromReq(req);
  res.json({ profileId, logs: getFlowLogs(profileId) });
});

// POST /api/flow-image/logs/clear
router.post('/logs/clear', (req: Request, res: Response) => {
  const profileId = getProfileIdFromReq(req);
  clearFlowLogs(profileId);
  res.json({ success: true, profileId });
});

export default router;
