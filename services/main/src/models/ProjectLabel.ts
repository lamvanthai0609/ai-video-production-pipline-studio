import mongoose, { Document, Schema } from 'mongoose';

export interface IProjectLabelDoc extends Document {
  name: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectLabelSchema = new Schema<IProjectLabelDoc>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    color: { type: String, required: true, trim: true, default: '#6366f1' },
  },
  { timestamps: true }
);

export const ProjectLabel = mongoose.model<IProjectLabelDoc>('ProjectLabel', ProjectLabelSchema);
