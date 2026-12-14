import mongoose, { Document, Schema } from 'mongoose';
import { IPdfTextCleanOptions } from '../services/pdfChapterService.js';

export interface IPdfMergedAudioItem {
  id: string;
  name: string;
  filePath: string;
  chapterIndices: number[];
  outputFormat: 'mp3' | 'wav';
  createdAt: string;
}

export interface IPdfProjectTtsConfig {
  model: string;
  speaker: string;
  pauseDuration: number;
  enableLoudness: boolean;
  targetLufs: number;
  outputFormat: 'mp3' | 'wav';
  exportSrt: boolean;
}

export interface IPdfProjectDoc extends Document {
  title: string;
  slug: string;
  pdfPath: string;
  folderPath: string;
  detectionMode: 'auto' | 'outline' | 'regex';
  customRegex: string;
  cleanOptions: IPdfTextCleanOptions;
  ttsConfig: IPdfProjectTtsConfig;
  editedTexts: Map<string, string>;
  mergedAudios: IPdfMergedAudioItem[];
  createdAt: Date;
  updatedAt: Date;
}

const MergedAudioSchema = new Schema<IPdfMergedAudioItem>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    filePath: { type: String, required: true },
    chapterIndices: { type: [Number], default: [] },
    outputFormat: { type: String, enum: ['mp3', 'wav'], default: 'mp3' },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const PdfProjectSchema = new Schema<IPdfProjectDoc>(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    pdfPath: { type: String, required: true },
    folderPath: { type: String, required: true },
    detectionMode: {
      type: String,
      enum: ['auto', 'outline', 'regex'],
      default: 'auto',
    },
    customRegex: {
      type: String,
      default:
        '^(?:Quyển\\s+\\d+\\s*[-–:]\\s*)?(?:Chương|Hồi|Phần)\\s+\\d+(?:\\s*[:.\\-–].*)?$',
    },
    cleanOptions: {
      removeStandalonePageNumbers: { type: Boolean, default: false },
      removeCustomPatterns: { type: [String], default: [] },
      mergeBrokenLines: { type: Boolean, default: false },
      collapseBlankLines: { type: Boolean, default: false },
      removeDecorativeLines: { type: Boolean, default: false },
      removeCommas: { type: Boolean, default: false },
      fixSplitConsonants: { type: Boolean, default: false },
    },
    ttsConfig: {
      model: { type: String, default: 'vieneu/v3-turbo' },
      speaker: { type: String, default: '' },
      pauseDuration: { type: Number, default: 0.25 },
      enableLoudness: { type: Boolean, default: false },
      targetLufs: { type: Number, default: -14 },
      outputFormat: { type: String, enum: ['mp3', 'wav'], default: 'mp3' },
      exportSrt: { type: Boolean, default: false },
    },
    editedTexts: {
      type: Map,
      of: String,
      default: () => new Map(),
    },
    mergedAudios: {
      type: [MergedAudioSchema],
      default: [],
    },
  },
  { timestamps: true }
);

export const PdfProject = mongoose.model<IPdfProjectDoc>('PdfProject', PdfProjectSchema);
