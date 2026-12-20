import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';

export interface IImageGenerationOptions {
  prompt: string;
  outputPath: string;
  width?: number;
  height?: number;
  aspectRatio?: '16:9' | '1:1' | '9:16';
  negativePrompt?: string;
  seed?: number;
  flowUrl?: string;
  flowProjectId?: string;
  flowProjectUrl?: string;
  modelName?: string;
  flowServiceUrl?: string;
}

export interface IImageGeneratorConfig {
  provider: 'mock' | 'imagen' | 'flux' | 'midjourney_flow' | 'google_flow';
  apiKey?: string;
  enabled: boolean;
}

export interface IImageGenerationResult {
  success: boolean;
  filePath?: string;
  error?: string;
  needAuth?: boolean;
  jobId?: string;
  flowProjectId?: string;
  flowProjectUrl?: string;
}

interface IFlowJobStatus {
  job_id: string;
  status: 'pending' | 'running' | 'done' | 'need_auth' | 'failed';
  output_path?: string | null;
  flow_project_id?: string | null;
  flow_project_url?: string | null;
  error?: string | null;
  screenshot_path?: string | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Service sinh ảnh cho các phân cảnh (hỗ trợ Google Flow microservice tại local).
 */
export class ImageGeneratorService {
  private config: IImageGeneratorConfig = {
    provider: 'google_flow',
    enabled: false,
  };

  constructor(customConfig?: Partial<IImageGeneratorConfig>) {
    if (customConfig) {
      this.config = { ...this.config, ...customConfig };
    }
  }

  public isEnabled(): boolean {
    return this.config.enabled;
  }

  public getProvider(): string {
    return this.config.provider;
  }

  private async generateViaGoogleFlow(options: IImageGenerationOptions): Promise<IImageGenerationResult> {
    const baseUrl = (options.flowServiceUrl || CONFIG.FLOW_IMAGE_SERVICE_URL).replace(/\/+$/, '');
    const submitRes = await fetch(`${baseUrl}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: options.prompt,
        outputPath: options.outputPath,
        aspectRatio: options.aspectRatio,
        flowUrl: options.flowUrl,
        flowProjectId: options.flowProjectId,
        flowProjectUrl: options.flowProjectUrl,
        modelName: options.modelName,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!submitRes.ok) {
      let detail = `HTTP ${submitRes.status}`;
      try {
        const errBody = (await submitRes.json()) as { detail?: string };
        if (errBody?.detail) detail = errBody.detail;
      } catch {
        // ignore parse error
      }
      return {
        success: false,
        error: `Không thể gửi job tới Flow Image Service: ${detail}`,
        needAuth: submitRes.status === 409,
      };
    }

    const submitted = (await submitRes.json()) as { job_id: string };
    const jobId = submitted.job_id;
    const maxWaitMs = 300_000; // 5 phút tối đa (bao gồm thời gian xếp hàng)
    const startedAt = Date.now();

    while (Date.now() - startedAt < maxWaitMs) {
      await sleep(2000);
      const pollRes = await fetch(`${baseUrl}/jobs/${jobId}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!pollRes.ok) {
        continue;
      }
      const job = (await pollRes.json()) as IFlowJobStatus;
      if (job.status === 'done') {
        return {
          success: true,
          filePath: job.output_path || options.outputPath,
          jobId,
          flowProjectId: job.flow_project_id || undefined,
          flowProjectUrl: job.flow_project_url || undefined,
        };
      }
      if (job.status === 'need_auth') {
        return {
          success: false,
          needAuth: true,
          jobId,
          flowProjectId: job.flow_project_id || undefined,
          flowProjectUrl: job.flow_project_url || undefined,
          error: job.error || 'Google Flow yêu cầu đăng nhập lại hoặc xác minh CAPTCHA.',
        };
      }
      if (job.status === 'failed') {
        return {
          success: false,
          jobId,
          flowProjectId: job.flow_project_id || undefined,
          flowProjectUrl: job.flow_project_url || undefined,
          error: job.error || 'Tạo ảnh thất bại trên Google Flow.',
        };
      }
    }

    return {
      success: false,
      jobId,
      error: 'Quá thời gian chờ Flow Image Service trả ảnh (5 phút).',
    };
  }

  public async generateImage(options: IImageGenerationOptions): Promise<IImageGenerationResult> {
    try {
      const outputDir = path.dirname(options.outputPath);
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      if (!this.config.enabled) {
        return {
          success: false,
          error: 'Image Generator Service đang tắt. Vui lòng bật provider Google Flow hoặc thả ảnh thủ công vào scenes/.',
        };
      }

      if (this.config.provider === 'google_flow' || this.config.provider === 'midjourney_flow') {
        return await this.generateViaGoogleFlow(options);
      }

      return {
        success: false,
        error: `Provider "${this.config.provider}" chưa được cấu hình.`,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Failed to generate image',
      };
    }
  }
}

export const defaultImageGenerator = new ImageGeneratorService();
