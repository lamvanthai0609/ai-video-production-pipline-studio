import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { VideoProject, IVideoProjectDoc } from '../models/VideoProject.js';
import { ProjectType } from '../models/ProjectType.js';
import { AppSettings } from '../models/AppSettings.js';
import { CONFIG } from '../config.js';
import { ISceneAuditResult } from '../types/index.js';

// Convert Vietnamese diacritics to clean ASCII slug
export function slugifyVietnamese(str: string): string {
  if (!str) return 'project-' + Date.now();
  let slug = str.toLowerCase();

  // Explicit Vietnamese character replacements (precomposed)
  slug = slug
    .replace(/[àáạảãâầấậẩẫăằắặẳẵ]/g, 'a')
    .replace(/[èéẹẻẽêềếệểễ]/g, 'e')
    .replace(/[ìíịỉĩ]/g, 'i')
    .replace(/[òóọỏõôồốộổỗơờớợởỡ]/g, 'o')
    .replace(/[ùúụủũưừứựửữ]/g, 'u')
    .replace(/[ỳýỵỷỹ]/g, 'y')
    .replace(/[đ]/g, 'd');

  // Normalize Unicode (decomposed marks)
  slug = slug.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // Replace invalid filesystem characters with hyphen
  slug = slug.replace(/[^a-z0-9_-]/g, '-');

  // Collapse consecutive hyphens
  slug = slug.replace(/-+/g, '-');

  // Trim leading/trailing hyphens
  slug = slug.replace(/^-+|-+$/g, '');

  return slug || 'project-' + Date.now();
}

// Get current Projects Root Dir from DB AppSettings or fallback to CONFIG
export async function getProjectsRootDir(): Promise<string> {
  try {
    const settings = await AppSettings.findOne();
    if (settings && settings.projectsRootDir) {
      return path.resolve(settings.projectsRootDir);
    }
  } catch (err) {
    console.warn('Could not read AppSettings, fallback to default root dir:', err);
  }
  return path.resolve(CONFIG.DEFAULT_PROJECTS_ROOT_DIR);
}

// Ensure directory exists safely
export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// Check if folder exists without throwing
export function folderExists(folderPath: string): boolean {
  try {
    return fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory();
  } catch {
    return false;
  }
}

// Create project folder structure safely
export function createProjectFolderStructure(projectFolderPath: string): { success: boolean; error?: string } {
  try {
    ensureDir(projectFolderPath);
    ensureDir(path.join(projectFolderPath, 'scenes'));
    return { success: true };
  } catch (err: any) {
    console.error('Error creating project folder structure:', err);
    return { success: false, error: err?.message || 'Failed to create folder structure' };
  }
}

// Open folder in OS file explorer (Windows explorer, macOS open, Linux xdg-open)
export function openInExplorer(targetPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const resolvedPath = path.resolve(targetPath);
    // If target doesn't exist, open its parent or fail
    let pathToOpen = resolvedPath;
    if (!fs.existsSync(pathToOpen)) {
      pathToOpen = path.dirname(resolvedPath);
      if (!fs.existsSync(pathToOpen)) {
        resolve(false);
        return;
      }
    }

    const platform = process.platform;
    let command = 'xdg-open';
    let targetArg = pathToOpen;

    if (platform === 'win32') {
      command = 'explorer.exe';
      targetArg = pathToOpen.replace(/\//g, '\\');
    } else if (platform === 'darwin') {
      command = 'open';
    }

    const child = spawn(command, [targetArg], {
      detached: true,
      stdio: 'ignore',
    });

    child.on('error', (err) => {
      console.error('Failed to open explorer:', err);
      resolve(false);
    });

    child.on('spawn', () => {
      child.unref();
      resolve(true);
    });
  });
}

// Parse image prompts from image_prompts.txt
export function parseImagePromptsContent(content: string) {
  const lines = content.split(/\r?\n/);
  // Format 1: 001_[0000]-name.jpg: Prompt text (with or without brackets/colon)
  const fullRegex = /(\d+)_\[?(\d{4})\]?-([^\s:]+)\.(jpg|jpeg|png|webp)(?::|\s+-|\s+)?(.*)/i;
  // Format 2: [00:00] Prompt text (or optional leading index: 001_[00:00] / 001. [00:00])
  const timestampRegex = /^(?:(\d+)\s*[._-]?\s*)?\[(\d{1,2}):(\d{2})\]\s*(?::|-)?\s*(.+)$/;

  const scenes: {
    index: string;
    timestampCode: string;
    startSeconds: number;
    expectedFilename: string;
    prompt: string;
  }[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const fullMatch = trimmed.match(fullRegex);
    if (fullMatch) {
      const index = fullMatch[1].padStart(3, '0');
      const timestampCode = fullMatch[2]; // e.g. "0013"
      const slugPart = fullMatch[3];
      const ext = fullMatch[4];
      const promptText = (fullMatch[5] || '').trim();

      const mm = parseInt(timestampCode.substring(0, 2), 10);
      const ss = parseInt(timestampCode.substring(2, 4), 10);
      const startSeconds = mm * 60 + ss;

      scenes.push({
        index,
        timestampCode,
        startSeconds,
        expectedFilename: `${index}_[${timestampCode}]-${slugPart}.${ext}`,
        prompt: promptText || slugPart.replace(/-/g, ' '),
      });
      continue;
    }

    const tsMatch = trimmed.match(timestampRegex);
    if (tsMatch) {
      const mmStr = tsMatch[2].padStart(2, '0');
      const ssStr = tsMatch[3].padStart(2, '0');
      const timestampCode = `${mmStr}${ssStr}`;
      const startSeconds = parseInt(mmStr, 10) * 60 + parseInt(ssStr, 10);
      const promptText = tsMatch[4].trim();
      const index = tsMatch[1]
        ? tsMatch[1].padStart(3, '0')
        : String(scenes.length + 1).padStart(3, '0');
      const slugPart =
        promptText
          .slice(0, 45)
          .replace(/[^a-zA-Z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'scene';

      scenes.push({
        index,
        timestampCode,
        startSeconds,
        expectedFilename: `${index}_[${timestampCode}]-${slugPart}.webp`,
        prompt: promptText,
      });
    }
  }

  // Deduplicate and sort chronologically
  scenes.sort((a, b) => {
    if (a.startSeconds !== b.startSeconds) return a.startSeconds - b.startSeconds;
    return parseInt(a.index, 10) - parseInt(b.index, 10);
  });

  return scenes;
}

// Audit scenes in scenes/ folder against image_prompts.txt
export function auditScenesFolder(projectFolderPath: string): ISceneAuditResult {
  let promptsPath = path.join(projectFolderPath, 'image_prompts.txt');
  const scenesDir = path.join(projectFolderPath, 'scenes');

  if (!fs.existsSync(promptsPath) && folderExists(projectFolderPath)) {
    const fallbackPromptFile = fs
      .readdirSync(projectFolderPath)
      .find((f) => f.toLowerCase().includes('prompt') && f.toLowerCase().endsWith('.txt'));
    if (fallbackPromptFile) {
      promptsPath = path.join(projectFolderPath, fallbackPromptFile);
    }
  }

  if (!fs.existsSync(promptsPath)) {
    return {
      totalExpected: 0,
      presentCount: 0,
      missingCount: 0,
      scenes: [],
      missingScenes: [],
    };
  }

  const promptContent = fs.readFileSync(promptsPath, 'utf-8');
  const parsedScenes = parseImagePromptsContent(promptContent);

  const imageExts = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  let existingFiles: string[] = [];
  if (fs.existsSync(scenesDir)) {
    existingFiles = fs
      .readdirSync(scenesDir)
      .filter((f) => imageExts.has(path.extname(f).toLowerCase()));
  }

  const scenes = parsedScenes.map((item) => {
    // Match either by full expected filename or by index + timestampCode
    // e.g. "001_[0000]" prefix
    const prefix = `${item.index}_[${item.timestampCode}]`;
    const matchedFile = existingFiles.find((f) => {
      const lower = f.toLowerCase();
      if (lower === item.expectedFilename.toLowerCase()) return true;
      if (lower.startsWith(prefix.toLowerCase())) return true;
      return false;
    });

    const isPresent = !!matchedFile;
    return {
      ...item,
      isPresent,
      actualFilename: matchedFile,
      filePath: matchedFile ? path.join(scenesDir, matchedFile) : undefined,
    };
  });

  const missingScenes = scenes.filter((s) => !s.isPresent);
  const presentCount = scenes.length - missingScenes.length;

  return {
    totalExpected: scenes.length,
    presentCount,
    missingCount: missingScenes.length,
    scenes,
    missingScenes,
  };
}

// Scan physical directory on disk and synchronize project in MongoDB
export async function syncProjectWithDisk(projectId: string): Promise<{
  folderMissing: boolean;
  project: IVideoProjectDoc | null;
  error?: string;
}> {
  try {
    const project = await VideoProject.findById(projectId);
    if (!project) {
      return { folderMissing: false, project: null, error: 'Project not found' };
    }

    if (!project.projectTypeId) {
      const defaultType = await ProjectType.findOne({ isDefault: true, code: 'ai_stickman' }) || await ProjectType.findOne();
      if (defaultType) {
        project.projectTypeId = defaultType._id as any;
      }
    }

    const folderPath = path.resolve(project.folderPath);
    if (!folderExists(folderPath)) {
      return {
        folderMissing: true,
        project,
        error: `Thư mục dự án không tồn tại tại đường dẫn: ${folderPath}`,
      };
    }

    // Read files inside project root
    const rootFiles = fs.readdirSync(folderPath);

    // Step 1: script.txt
    const scriptFile = rootFiles.find((f) => f.toLowerCase() === 'script.txt' || f.toLowerCase().endsWith('script.txt'));
    if (scriptFile) {
      const stats = fs.statSync(path.join(folderPath, scriptFile));
      if (stats.size > 0) {
        project.steps.step1_script.completed = true;
        project.steps.step1_script.fileName = scriptFile;
      }
    }

    // Step 2: audio.mp3 or audio.mp4 or any audio
    const audioFile = rootFiles.find((f) => {
      const lower = f.toLowerCase();
      return (
        lower === 'audio.mp3' ||
        lower === 'audio.mp4' ||
        lower === 'audio.wav' ||
        lower.endsWith('.mp3') ||
        (lower.endsWith('.mp4') && lower.includes('audio'))
      );
    });
    if (audioFile) {
      project.steps.step2_audio.completed = true;
      project.steps.step2_audio.fileName = audioFile;
    }

    // Step 3: subtitles.srt or *.srt
    const srtFile = rootFiles.find((f) => f.toLowerCase().endsWith('.srt'));
    if (srtFile) {
      project.steps.step3_srt.completed = true;
      project.steps.step3_srt.fileName = srtFile;
    }

    // Step 4: image_prompts.txt
    const promptsFile = rootFiles.find((f) => f.toLowerCase() === 'image_prompts.txt' || f.toLowerCase().includes('prompt'));
    if (promptsFile) {
      const promptsPath = path.join(folderPath, promptsFile);
      const content = fs.readFileSync(promptsPath, 'utf-8');
      const parsedScenes = parseImagePromptsContent(content);
      project.steps.step4_imagePrompts.completed = true;
      project.steps.step4_imagePrompts.fileName = promptsFile;
      project.steps.step4_imagePrompts.totalExpectedScenes = parsedScenes.length;
    }

    // Step 5: scenes folder audit
    const scenesDirPath = path.join(folderPath, 'scenes');
    if (folderExists(scenesDirPath)) {
      const audit = auditScenesFolder(folderPath);
      project.steps.step5_scenesFolder.presentCount = audit.presentCount;
      project.steps.step5_scenesFolder.missingIndices = audit.missingScenes.map((s) => s.index);
      project.steps.step5_scenesFolder.completed = audit.totalExpected > 0 && audit.missingCount === 0;
    }

    // Step 6: raw_slideshow.mp4, stream-file.mp4, or other rendered slideshow mp4
    const rawVideo =
      rootFiles.find((f) => f.toLowerCase() === 'raw_slideshow.mp4') ||
      rootFiles.find((f) => f.toLowerCase() === 'stream-file.mp4') ||
      rootFiles.find((f) => {
        const lower = f.toLowerCase();
        return lower.endsWith('.mp4') && lower !== 'final_video.mp4' && !lower.includes('audio');
      });
    if (rawVideo) {
      project.steps.step6_assembledVideo.completed = true;
      project.steps.step6_assembledVideo.fileName = rawVideo;
    }

    // Step 7: final_video.mp4
    const finalVideo = rootFiles.find((f) => f.toLowerCase() === 'final_video.mp4');
    if (finalVideo) {
      project.steps.step7_finalVideo.completed = true;
      project.steps.step7_finalVideo.fileName = finalVideo;
    }

    // Step 8: video info & thumbnail
    const thumbFile = rootFiles.find((f) =>
      /^thumbnail\.(jpg|jpeg|png|webp)$/i.test(f)
    );
    if (thumbFile) {
      if (!project.steps.step8_videoInfo) {
        project.steps.step8_videoInfo = {
          completed: false,
          verifiedByUser: false,
          videoTitle: '',
          videoDescription: '',
          tags: '',
          thumbnailFileName: '',
        };
      }
      project.steps.step8_videoInfo.thumbnailFileName = thumbFile;
      project.steps.step8_videoInfo.completed = true;
    }

    await project.save();
    await project.populate(['projectTypeId', 'labelIds', 'scriptPromptTemplateId']);
    return { folderMissing: false, project };
  } catch (err: any) {
    console.error('Error syncing project with disk:', err);
    return { folderMissing: false, project: null, error: err?.message || 'Sync failed' };
  }
}
