import { IVideoProject, IProjectStepConfig } from '../../lib/interface/index.js';

export const DEFAULT_PIPELINE_STEPS: IProjectStepConfig[] = [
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
    description: 'Giọng đọc AI từ TTS Studio hoặc file thu âm hoàn chỉnh.',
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
    description: 'Kho ảnh các phân cảnh được tạo theo prompt.',
    isRequired: false,
  },
  {
    key: 'step6_assembledVideo',
    name: 'Ghép Video Thô (raw_slideshow.mp4)',
    order: 6,
    fileName: 'raw_slideshow.mp4',
    description: 'Video ghép ảnh tự động theo thời gian phụ đề.',
    isRequired: false,
  },
  {
    key: 'step7_finalVideo',
    name: 'Video Thành Phẩm (final_video.mp4)',
    order: 7,
    fileName: 'final_video.mp4',
    description: 'Video hoàn chỉnh kèm âm thanh hoặc tải lên từ CapCut.',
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

export const getProjectConfiguredSteps = (
  project?: IVideoProject | null
): IProjectStepConfig[] => {
  if (!project) return DEFAULT_PIPELINE_STEPS;
  if (
    project.projectTypeId &&
    typeof project.projectTypeId === 'object' &&
    Array.isArray(project.projectTypeId.steps) &&
    project.projectTypeId.steps.length > 0
  ) {
    return project.projectTypeId.steps;
  }
  return DEFAULT_PIPELINE_STEPS;
};

export const calculateCompletedSteps = (
  project?: IVideoProject | null
): { completed: number; total: number; percentage: number } => {
  if (!project) return { completed: 0, total: 7, percentage: 0 };
  const configuredSteps = getProjectConfiguredSteps(project);
  const total = configuredSteps.length || 7;
  let completed = 0;

  for (const st of configuredSteps) {
    const stepData = (project.steps as any)[st.key];
    if (stepData && stepData.completed) {
      completed++;
    }
  }

  const percentage = Math.round((completed / total) * 100);
  return { completed, total, percentage };
};
