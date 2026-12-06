import mongoose, { Document, Schema } from 'mongoose';
import { IChatMessage, ChatSessionStatus } from '../types/index.js';

export interface IChatSessionDoc extends Document {
  projectId?: mongoose.Types.ObjectId;
  topicTitle: string;
  promptTemplateId?: mongoose.Types.ObjectId;
  modelUsed: string;
  type?: 'SCRIPT' | 'IMAGE_PROMPT';
  messages: IChatMessage[];
  status: ChatSessionStatus;
  createdAt: Date;
  updatedAt: Date;
}

const ChatSessionSchema = new Schema<IChatSessionDoc>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'VideoProject' },
    topicTitle: { type: String, required: true, trim: true },
    promptTemplateId: { type: Schema.Types.ObjectId, ref: 'PromptTemplate' },
    modelUsed: { type: String, default: 'gemini-3.1-flash-lite' },
    type: { type: String, enum: ['SCRIPT', 'IMAGE_PROMPT'], default: 'SCRIPT' },
    messages: [
      {
        role: { type: String, enum: ['user', 'model'], required: true },
        content: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    status: {
      type: String,
      enum: ['DRAFTING', 'APPROVED'],
      default: 'DRAFTING',
    },
  },
  { timestamps: true }
);

export const ChatSession = mongoose.model<IChatSessionDoc>('ChatSession', ChatSessionSchema);
