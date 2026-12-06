import mongoose, { Document, Schema } from 'mongoose';

export interface IAppSettingsDoc extends Document {
  projectsRootDir: string;
  geminiModel: string;
  geminiApiKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AppSettingsSchema = new Schema<IAppSettingsDoc>(
  {
    projectsRootDir: { type: String, required: true },
    geminiModel: { type: String, default: 'gemini-3.1-flash-lite' },
    geminiApiKey: { type: String, default: '' },
  },
  { timestamps: true }
);

export const AppSettings = mongoose.model<IAppSettingsDoc>('AppSettings', AppSettingsSchema);
