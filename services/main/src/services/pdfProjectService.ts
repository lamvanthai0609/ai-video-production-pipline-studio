import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PdfProject, IPdfProjectDoc, IPdfMergedAudioItem } from '../models/PdfProject.js';
import { VideoProject } from '../models/VideoProject.js';
import { ProjectType } from '../models/ProjectType.js';
import {
  createProjectFolderStructure,
  getProjectsRootDir,
  slugifyVietnamese,
} from './fileSystemService.js';
import { IPdfChapterItem } from './pdfChapterService.js';
import {
  buildChapterAudioFileName,
  mergeAudioFilesWithFfmpeg,
  sanitizeFileName,
} from './pdfTtsExportService.js';

export function getPdfChaptersDir(folderPath: string): string {
  return path.join(folderPath, 'pdf_chapters');
}

export function getPdfMergedAudioDir(folderPath: string): string {
  return path.join(folderPath, 'merged_audio');
}

export function ensurePdfProjectDirs(folderPath: string): void {
  const chaptersDir = getPdfChaptersDir(folderPath);
  const mergedDir = getPdfMergedAudioDir(folderPath);
  if (!fs.existsSync(chaptersDir)) {
    fs.mkdirSync(chaptersDir, { recursive: true });
  }
  if (!fs.existsSync(mergedDir)) {
    fs.mkdirSync(mergedDir, { recursive: true });
  }
}

function countExportedAudioFiles(folderPath: string): number {
  const dir = getPdfChaptersDir(folderPath);
  if (!fs.existsSync(dir)) return 0;
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => /\.(mp3|wav)$/i.test(f)).length;
  } catch {
    return 0;
  }
}

export async function listPdfProjects() {
  const docs = await PdfProject.find().sort({ updatedAt: -1 }).lean();
  return docs.map((doc) => ({
    ...doc,
    editedTexts: doc.editedTexts || {},
    exportedCount: countExportedAudioFiles(doc.folderPath),
  }));
}

export async function createPdfProject(payload: {
  title: string;
  pdfPath: string;
  customFolderPath?: string;
}) {
  const title = payload.title.trim();
  const pdfPath = path.resolve(payload.pdfPath.trim());
  if (!title) throw new Error('Vui lòng nhập tên dự án PDF');
  if (!fs.existsSync(pdfPath)) {
    throw new Error(`Không tìm thấy file PDF: ${pdfPath}`);
  }

  const baseSlug = slugifyVietnamese(title) || 'pdf-project';
  let finalSlug = baseSlug;
  let counter = 1;
  while (await PdfProject.findOne({ slug: finalSlug })) {
    finalSlug = `${baseSlug}-${counter++}`;
  }

  let folderPath: string;
  if (payload.customFolderPath && payload.customFolderPath.trim()) {
    folderPath = path.resolve(payload.customFolderPath.trim());
  } else {
    const rootDir = await getProjectsRootDir();
    folderPath = path.join(rootDir, 'pdf-projects', finalSlug);
  }

  ensurePdfProjectDirs(folderPath);

  const created = await PdfProject.create({
    title,
    slug: finalSlug,
    pdfPath,
    folderPath,
  });

  return created.toObject();
}

export async function getPdfProjectById(id: string) {
  const doc = await PdfProject.findById(id).lean();
  if (!doc) return null;
  ensurePdfProjectDirs(doc.folderPath);

  const mergedWithStatus = (doc.mergedAudios || []).map((item) => ({
    ...item,
    exists: fs.existsSync(item.filePath),
  }));

  return {
    ...doc,
    editedTexts: doc.editedTexts || {},
    mergedAudios: mergedWithStatus,
    exportedCount: countExportedAudioFiles(doc.folderPath),
  };
}

export async function updatePdfProject(
  id: string,
  patch: Partial<{
    title: string;
    pdfPath: string;
    detectionMode: 'auto' | 'outline' | 'regex';
    customRegex: string;
    cleanOptions: IPdfProjectDoc['cleanOptions'];
    ttsConfig: IPdfProjectDoc['ttsConfig'];
    editedTextUpdates: Record<string, string | null>;
  }>
) {
  const doc = await PdfProject.findById(id);
  if (!doc) return null;

  if (typeof patch.title === 'string' && patch.title.trim()) {
    doc.title = patch.title.trim();
  }
  if (typeof patch.pdfPath === 'string' && patch.pdfPath.trim()) {
    doc.pdfPath = path.resolve(patch.pdfPath.trim());
  }
  if (patch.detectionMode) {
    doc.detectionMode = patch.detectionMode;
  }
  if (typeof patch.customRegex === 'string') {
    doc.customRegex = patch.customRegex;
  }
  if (patch.cleanOptions) {
    doc.cleanOptions = {
      ...doc.cleanOptions,
      ...patch.cleanOptions,
    };
  }
  if (patch.ttsConfig) {
    doc.ttsConfig = {
      ...doc.ttsConfig,
      ...patch.ttsConfig,
    };
  }
  if (patch.editedTextUpdates) {
    for (const [key, value] of Object.entries(patch.editedTextUpdates)) {
      if (value === null) {
        doc.editedTexts.delete(key);
      } else {
        doc.editedTexts.set(key, value);
      }
    }
    doc.markModified('editedTexts');
  }

  await doc.save();
  return getPdfProjectById(id);
}

export async function deletePdfProject(id: string, deleteFiles = false) {
  const doc = await PdfProject.findById(id);
  if (!doc) return false;
  const folderPath = doc.folderPath;
  await PdfProject.deleteOne({ _id: id });

  if (deleteFiles && folderPath && fs.existsSync(folderPath)) {
    fs.rmSync(folderPath, { recursive: true, force: true });
  }
  return true;
}

export async function mergeProjectChapters(
  id: string,
  payload: {
    chapters: Array<Pick<IPdfChapterItem, 'index' | 'title'>>;
    outputName: string;
    outputFormat: 'mp3' | 'wav';
  }
): Promise<IPdfMergedAudioItem> {
  const doc = await PdfProject.findById(id);
  if (!doc) {
    throw new Error('Không tìm thấy dự án PDF');
  }
  if (!payload.chapters || payload.chapters.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 chương đã export để ghép');
  }

  ensurePdfProjectDirs(doc.folderPath);
  const chaptersDir = getPdfChaptersDir(doc.folderPath);
  const mergedDir = getPdfMergedAudioDir(doc.folderPath);

  const sortedChapters = [...payload.chapters].sort((a, b) => a.index - b.index);
  const inputFiles: string[] = [];
  const missingChapters: number[] = [];

  for (const ch of sortedChapters) {
    const fileName = buildChapterAudioFileName(ch, payload.outputFormat);
    const fullPath = path.join(chaptersDir, fileName);
    if (!fs.existsSync(fullPath)) {
      missingChapters.push(ch.index);
    } else {
      inputFiles.push(fullPath);
    }
  }

  if (missingChapters.length > 0) {
    throw new Error(
      `Các chương chưa được export (${payload.outputFormat}): ${missingChapters
        .slice(0, 10)
        .map((n) => `#${n}`)
        .join(', ')}${missingChapters.length > 10 ? '...' : ''}`
    );
  }

  const safeName =
    sanitizeFileName(payload.outputName) ||
    `Tap_${sortedChapters[0].index}_${sortedChapters[sortedChapters.length - 1].index}`;
  const targetFile = path.join(mergedDir, `${safeName}.${payload.outputFormat}`);

  if (inputFiles.length === 1) {
    fs.copyFileSync(inputFiles[0], targetFile);
  } else {
    await mergeAudioFilesWithFfmpeg(inputFiles, targetFile);
  }

  const item: IPdfMergedAudioItem = {
    id: crypto.randomUUID(),
    name: payload.outputName.trim() || safeName,
    filePath: targetFile,
    chapterIndices: sortedChapters.map((c) => c.index),
    outputFormat: payload.outputFormat,
    createdAt: new Date().toISOString(),
  };

  doc.mergedAudios.unshift(item);
  await doc.save();

  return item;
}

export async function createVideoProjectFromMergedAudio(
  pdfProjectId: string,
  mergedAudioId: string,
  customTitle?: string
) {
  const pdfDoc = await PdfProject.findById(pdfProjectId);
  if (!pdfDoc) throw new Error('Không tìm thấy dự án PDF');

  const merged = pdfDoc.mergedAudios.find((m) => m.id === mergedAudioId);
  if (!merged) throw new Error('Không tìm thấy bản audio đã ghép');
  if (!fs.existsSync(merged.filePath)) {
    throw new Error(`File audio không tồn tại trên đĩa: ${merged.filePath}`);
  }

  const title = (customTitle || `${pdfDoc.title} - ${merged.name}`).trim();
  const baseSlug = slugifyVietnamese(title) || 'video-from-pdf';
  let finalSlug = baseSlug;
  let counter = 1;
  while (await VideoProject.findOne({ slug: finalSlug })) {
    finalSlug = `${baseSlug}-${counter++}`;
  }

  const rootDir = await getProjectsRootDir();
  const folderPath = path.join(rootDir, finalSlug);
  createProjectFolderStructure(folderPath);

  const ext = path.extname(merged.filePath) || `.${merged.outputFormat}`;
  const targetAudioName = `audio${ext}`;
  const targetAudioPath = path.join(folderPath, targetAudioName);
  fs.copyFileSync(merged.filePath, targetAudioPath);

  const defaultType =
    (await ProjectType.findOne({ isDefault: true })) || (await ProjectType.findOne());

  const videoProject = await VideoProject.create({
    title,
    slug: finalSlug,
    folderPath,
    projectTypeId: defaultType?._id,
    steps: {
      step2_audio: {
        completed: true,
        verifiedByUser: true,
        fileName: targetAudioName,
      },
    },
  });

  return videoProject.toObject();
}
