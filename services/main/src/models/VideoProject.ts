import mongoose, { Document, Schema } from 'mongoose';
import { IProjectSteps, IProjectType } from '../types/index.js';

export interface IVideoProjectDoc extends Document {
  title: string;
  slug: string;
  folderPath: string;
  projectTypeId?: mongoose.Types.ObjectId | IProjectType;
  steps: IProjectSteps;
  createdAt: Date;
  updatedAt: Date;
}

const StepProgressSchema = new Schema(
  {
    completed: { type: Boolean, default: false },
    verifiedByUser: { type: Boolean, default: false },
    fileName: { type: String, default: '' },
  },
  { _id: false }
);

const VideoProjectSchema = new Schema<IVideoProjectDoc>(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    folderPath: { type: String, required: true },
    projectTypeId: { type: Schema.Types.ObjectId, ref: 'ProjectType' },
    steps: {
      step1_script: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        fileName: { type: String, default: 'script.txt' },
      },
      step2_audio: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        fileName: { type: String, default: '' },
      },
      step3_srt: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        fileName: { type: String, default: 'subtitles.srt' },
      },
      step4_imagePrompts: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        fileName: { type: String, default: 'image_prompts.txt' },
        totalExpectedScenes: { type: Number, default: 0 },
      },
      step5_scenesFolder: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        presentCount: { type: Number, default: 0 },
        missingIndices: { type: [String], default: [] },
      },
      step6_assembledVideo: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        fileName: { type: String, default: 'raw_slideshow.mp4' },
        hasBlackPlaceholders: { type: Boolean, default: false },
      },
      step7_finalVideo: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        fileName: { type: String, default: 'final_video.mp4' },
      },
      step8_videoInfo: {
        completed: { type: Boolean, default: false },
        verifiedByUser: { type: Boolean, default: false },
        videoTitle: { type: String, default: '' },
        videoDescription: { type: String, default: '' },
        tags: { type: String, default: '' },
        thumbnailFileName: { type: String, default: '' },
      },
    },
  },
  { timestamps: true }
);

export const VideoProject = mongoose.model<IVideoProjectDoc>('VideoProject', VideoProjectSchema);
