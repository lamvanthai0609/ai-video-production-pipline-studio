import mongoose, { Document, Schema } from 'mongoose';
import { PromptCategory } from '../types/index.js';

export interface IPromptTemplateDoc extends Document {
  title: string;
  category: PromptCategory;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

const PromptTemplateSchema = new Schema<IPromptTemplateDoc>(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['SCRIPT', 'IMAGE_PROMPT', 'GENERAL'],
      required: true,
      default: 'GENERAL',
    },
    content: { type: String, required: true },
  },
  { timestamps: true }
);

export const PromptTemplate = mongoose.model<IPromptTemplateDoc>('PromptTemplate', PromptTemplateSchema);

export async function seedDefaultPrompts() {
  const count = await PromptTemplate.countDocuments();
  if (count === 0) {
    await PromptTemplate.create([
      {
        title: 'Lời Bình Kể Chuyện Thuyết Minh (Documentary Voiceover Narration)',
        category: 'SCRIPT',
        content: `Bạn là chuyên gia biên kịch và người kể chuyện (storyteller) hàng đầu của các kênh tài liệu YouTube (phong cách Kurzgesagt, National Geographic, Dan Carlin).
Chủ đề video hôm nay: "{{TITLE}}".

QUY TẮC ĐỊNH DẠNG BẮT BUỘC:
- Xuất 100% văn bản là LỜI BÌNH THUYẾT MINH (Voiceover Narration) liền mạch, hoàn chỉnh từng câu từng chữ để người dẫn đọc thu âm từ đầu đến cuối (hoặc nạp trực tiếp vào AI Text-to-Speech).
- TUYỆT ĐỐI KHÔNG xuất các thẻ chỉ dẫn đạo diễn như: "(Hình ảnh):", "(Góc máy):", "(Âm thanh):", "(Voice-over):", "Phần 1 (0:00 - 1:00)".
- TUYỆT ĐỐI KHÔNG đưa ra lời khuyên hay mẹo quay phim, đạo cụ chuẩn bị, hay đặt câu hỏi gợi ý ở cuối bài.
- Giọng văn: Giàu hình ảnh miêu tả, kịch tính, lôi cuốn, kể chuyện chân thực và dẫn dắt người xem vào thế giới sinh tồn kỳ thú.

Hãy bắt đầu viết toàn bộ bài thuyết minh:`,
      },
      {
        title: 'English Documentary Storytelling Voiceover',
        category: 'SCRIPT',
        content: `You are an expert documentary scriptwriter and master storyteller for top YouTube educational channels (in the style of Kurzgesagt, National Geographic, What If, Dan Carlin).
Topic: "{{TITLE}}".

STRICT FORMAT REQUIREMENTS:
- Output 100% pure spoken Voiceover Narration text, word-for-word, designed to be read aloud from start to finish (or fed directly into Text-to-Speech).
- DO NOT include director cues like "(Visual):", "(Camera angle):", "(SFX):", "(Voiceover):", or timestamps.
- DO NOT provide filming tips, prop lists, or closing conversational questions.
- Style: Immersive, vivid prose, suspenseful pacing, highly engaging educational storytelling.

Begin the full voiceover narration:`,
      },
      {
        title: 'Tạo Prompt Ảnh từ SRT có Bối Cảnh Kịch Bản (Chuẩn Naming 001_[MMSS])',
        category: 'IMAGE_PROMPT',
        content: `Bạn là Art Director kiêm AI Visual Pipeline Engineer.
Nhiệm vụ của bạn: Đọc KỊCH BẢN GỐC (Context từ Bước 1) và NỘI DUNG PHỤ ĐỀ SRT CÓ TIMECODE (Bước 3) dưới đây để sinh ra danh sách prompt hình ảnh cho từng phân cảnh, đưa vào các model AI tạo ảnh (Midjourney, Google Flow, Flux, Stable Diffusion).

Chủ đề: "{{TITLE}}"

KỊCH BẢN GỐC (BỐI CẢNH & NHÂN VẬT TỪ BƯỚC 1):
"""
{{SCRIPT_CONTENT}}
"""

NỘI DUNG SRT CÓ TIMECODE (BƯỚC 3):
\`\`\`srt
{{SRT_CONTENT}}
\`\`\`

QUY TẮC ĐỊNH DẠNG TÊN FILE VÀ PROMPT CỰC KỲ NGHIÊM NGẶT:
1. Tính nhất quán hình ảnh (Visual Consistency):
- Giữ đúng bối cảnh, ngoại hình nhân vật, trang phục, ánh sáng và phong cách nghệ thuật đồng nhất đã thiết lập trong kịch bản gốc.
2. Mỗi phân cảnh BẮT BUỘC phải nằm trên một dòng riêng biệt, bắt đầu chính xác bằng cấu trúc:
[STT]_[MMSS]-[mo-ta-ngan-gon-khong-dau-cach-nhau-bang-gach-noi].[duoi-anh]: [Chi tiết Prompt AI tiếng Anh hoàn chỉnh]

Cụ thể:
- [STT]: 3 chữ số tăng dần (001, 002, 003...)
- [MMSS]: 4 chữ số thời điểm bắt đầu phân cảnh theo phút và giây (Ví dụ: 0 giây -> 0000; 13 giây -> 0013; 1 phút 25 giây -> 0125).
- Tên mô tả: Tiếng Anh không dấu, nối bằng gạch ngang (Ví dụ: 001_[0000]-primitive-man-searching-river.jpg).
- Dấu hai chấm ":" rồi đến chi tiết prompt nghệ thuật bằng tiếng Anh sắc nét (style, lighting, composition, cinematic realistic / 2D vector, aspect ratio 16:9).

Ví dụ định dạng đầu ra mẫu:
001_[0000]-primitive-man-thirsty-in-arid-savannah.jpg: Cinematic shot, primitive hominid standing in dry barren prehistoric landscape, looking exhausted and thirsty, harsh sunlight, high detail, 8k resolution, 16:9
002_[0008]-finding-muddy-puddle-track.jpg: Close-up of primitive human hands touching muddy water puddle near animal tracks, hopeful expression, natural lighting, documentary style, 16:9
003_[0019]-boiling-water-with-hot-stones.jpg: Early human dropping glowing hot river stones into hollow wooden vessel to boil water, rising steam, glowing embers, night camp scene, hyper-realistic, 16:9

Hãy xuất toàn bộ danh sách prompt ảnh cho tất cả các phân đoạn trong SRT trên:`,
      },
    ]);
    console.log('Seeded default prompt templates successfully.');
  }
}
