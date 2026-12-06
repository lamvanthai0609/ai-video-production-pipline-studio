import mongoose, { Document, Schema } from 'mongoose';
import { IProjectStepConfig, IProjectType } from '../types/index.js';

export interface IProjectTypeDoc extends Document, Omit<IProjectType, '_id'> {}

export const AVAILABLE_PIPELINE_STEPS: IProjectStepConfig[] = [
  {
    key: 'step1_script',
    name: 'File Kịch Bản (script.txt)',
    order: 1,
    fileName: 'script.txt',
    description: 'Lời bình hoàn chỉnh được biên soạn từ Gemini Chat Studio hoặc nhập thủ công.',
    isRequired: true,
  },
  {
    key: 'step2_audio',
    name: 'File Thu Âm / Voiceover (audio.mp3)',
    order: 2,
    fileName: 'audio.mp3',
    description: 'Giọng đọc AI từ TTS Studio hoặc tải lên file thu âm hoàn chỉnh.',
    isRequired: true,
  },
  {
    key: 'step3_srt',
    name: 'Phụ Đề Khớp Thời Gian (subtitles.srt)',
    order: 3,
    fileName: 'subtitles.srt',
    description: 'File phụ đề SRT khớp theo thời gian giọng đọc.',
    isRequired: false,
  },
  {
    key: 'step4_imagePrompts',
    name: 'Danh Sách Prompt Tạo Ảnh (image_prompts.txt)',
    order: 4,
    fileName: 'image_prompts.txt',
    description: 'Danh sách prompt ảnh tương ứng các mốc thời gian phụ đề.',
    isRequired: false,
  },
  {
    key: 'step5_scenesFolder',
    name: 'Thư Mục Ảnh Phân Cảnh (scenes/)',
    order: 5,
    fileName: 'scenes/',
    description: 'Kho ảnh các phân cảnh được tạo theo prompt và lưu vào thư mục scenes.',
    isRequired: false,
  },
  {
    key: 'step6_assembledVideo',
    name: 'Ghép Video Thô (raw_slideshow.mp4)',
    order: 6,
    fileName: 'raw_slideshow.mp4',
    description: 'Video ghép ảnh tự động theo thời gian phụ đề với hiệu ứng chuyển cảnh.',
    isRequired: false,
  },
  {
    key: 'step7_finalVideo',
    name: 'Video Thành Phẩm (final_video.mp4)',
    order: 7,
    fileName: 'final_video.mp4',
    description: 'Video hoàn chỉnh kèm âm thanh hoặc tải lên từ CapCut/phần mềm dựng phim.',
    isRequired: true,
  },
  {
    key: 'step8_videoInfo',
    name: 'Thông Tin Video',
    order: 8,
    fileName: 'thumbnail.jpg',
    description: 'Quản lý tiêu đề, mô tả, tag và ảnh thumbnail cho video xuất bản.',
    isRequired: false,
  },
];

const ProjectStepConfigSchema = new Schema<IProjectStepConfig>(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    order: { type: Number, required: true },
    description: { type: String, default: '' },
    fileName: { type: String, default: '' },
    isRequired: { type: Boolean, default: false },
  },
  { _id: false }
);

const ProjectTypeSchema = new Schema<IProjectTypeDoc>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, trim: true, index: true },
    description: { type: String, default: '' },
    isDefault: { type: Boolean, default: false },
    steps: { type: [ProjectStepConfigSchema], default: [] },
  },
  { timestamps: true }
);

export const ProjectType = mongoose.model<IProjectTypeDoc>('ProjectType', ProjectTypeSchema);

export async function seedDefaultProjectTypes() {
  const count = await ProjectType.countDocuments();
  if (count === 0) {
    await ProjectType.create([
      {
        name: 'AI video người que',
        code: 'ai_stickman',
        description: 'Quy trình sản xuất 7 bước hoàn chỉnh cho video người que: Kịch bản, Voiceover, SRT, Prompt ảnh, Scenes, Ghép video và Video thành phẩm.',
        isDefault: true,
        steps: AVAILABLE_PIPELINE_STEPS,
      },
      {
        name: 'Audio video',
        code: 'audio_video',
        description: 'Quy trình tinh gọn: Kịch bản, Voiceover Audio và Ghép video thành phẩm cuối cùng.',
        isDefault: true,
        steps: [
          AVAILABLE_PIPELINE_STEPS[0], // step1_script
          AVAILABLE_PIPELINE_STEPS[1], // step2_audio
          AVAILABLE_PIPELINE_STEPS[6], // step7_finalVideo
        ].map((s, idx) => ({ ...s, order: idx + 1 })),
      },
    ]);
    console.log('Seeded default project types: AI video người que, Audio video.');
  }
}
