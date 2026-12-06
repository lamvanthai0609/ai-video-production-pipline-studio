import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { ChatSession } from '../models/ChatSession.js';
import { PromptTemplate } from '../models/PromptTemplate.js';
import { VideoProject } from '../models/VideoProject.js';
import { sendChatMessage } from '../services/geminiService.js';
import {
  slugifyVietnamese,
  getProjectsRootDir,
  createProjectFolderStructure,
  syncProjectWithDisk,
} from '../services/fileSystemService.js';

const router = Router();

// GET /api/chat/sessions
router.get('/sessions', async (_req: Request, res: Response) => {
  try {
    const sessions = await ChatSession.find().sort({ updatedAt: -1 }).limit(20);
    res.json(sessions);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/chat/project/:projectId - Lấy phiên chat kịch bản gần nhất của dự án
router.get('/project/:projectId', async (req: Request, res: Response) => {
  try {
    const session = await ChatSession.findOne({ projectId: req.params.projectId }).sort({ updatedAt: -1 });
    res.json(session || null);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/chat/:sessionId
router.get('/:sessionId', async (req: Request, res: Response) => {
  try {
    const session = await ChatSession.findById(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Chat session not found' });
    res.json(session);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/chat/sessions/clear-all
router.delete('/sessions/clear-all', async (_req: Request, res: Response) => {
  try {
    const result = await ChatSession.deleteMany({});
    res.json({
      success: true,
      message: `Đã xóa toàn bộ ${result.deletedCount} phiên chat`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/chat/:sessionId
router.delete('/:sessionId', async (req: Request, res: Response) => {
  try {
    const sessionId = String(req.params.sessionId);
    const session = await ChatSession.findByIdAndDelete(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Không tìm thấy phiên chat để xóa' });
    }
    res.json({
      success: true,
      message: `Đã xóa phiên chat "${session.topicTitle}" thành công`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/chat/start
router.post('/start', async (req: Request, res: Response) => {
  try {
    const { topicTitle, promptTemplateId, modelUsed, customPrompt, projectId } = req.body;
    if (!topicTitle) {
      return res.status(400).json({ error: 'Tiêu đề chủ đề là bắt buộc' });
    }

    let promptText = customPrompt || '';
    if (promptTemplateId) {
      const template = await PromptTemplate.findById(promptTemplateId);
      if (template) {
        if (template.content.includes('{{TITLE}}')) {
          promptText = template.content.replace(/\{\{TITLE\}\}/g, topicTitle);
        } else {
          promptText = `[CHỦ ĐỀ VIDEO YÊU CẦU THỰC HIỆN]: "${topicTitle}"\n\n${template.content}\n\n[LƯU Ý QUAN TRỌNG]: Hãy biên soạn nội dung và lời bình thuyết minh hoàn chỉnh chính xác cho chủ đề: "${topicTitle}".`;
        }
      }
    }

    if (!promptText) {
      promptText = `Bạn là chuyên gia biên kịch và người kể chuyện (storyteller) hàng đầu của các kênh tài liệu YouTube (phong cách Kurzgesagt, National Geographic, What If, Dan Carlin).
Chủ đề video hôm nay: "${topicTitle}".

QUY TẮC ĐỊNH DẠNG BẮT BUỘC:
- Xuất 100% văn bản là LỜI BÌNH THUYẾT MINH (Voiceover Narration) liền mạch, hoàn chỉnh từng câu từng chữ để người dẫn đọc thu âm từ đầu đến cuối (hoặc nạp trực tiếp vào AI Text-to-Speech).
- TUYỆT ĐỐI KHÔNG xuất các thẻ chỉ dẫn đạo diễn như: "(Hình ảnh):", "(Góc máy):", "(Âm thanh):", "(Voice-over):", "Phần 1 (0:00 - 1:00)".
- TUYỆT ĐỐI KHÔNG đưa ra lời khuyên hay mẹo quay phim, đạo cụ chuẩn bị, hay đặt câu hỏi gợi ý ở cuối bài.
- Giọng văn: Giàu hình ảnh miêu tả, kịch tính, lôi cuốn, kể chuyện chân thực và dẫn dắt người xem vào thế giới sinh tồn kỳ thú.

Hãy bắt đầu viết toàn bộ bài thuyết minh:`;
    }

    // Call Gemini for the first turn
    const modelReply = await sendChatMessage([], promptText, modelUsed);

    const session = await ChatSession.create({
      projectId: projectId || undefined,
      topicTitle,
      promptTemplateId: promptTemplateId || null,
      modelUsed: modelUsed || 'gemini-3.5-flash',
      messages: [
        { role: 'user', content: promptText, timestamp: new Date() },
        { role: 'model', content: modelReply, timestamp: new Date() },
      ],
      status: 'DRAFTING',
    });

    res.status(201).json(session);
  } catch (err: any) {
    console.error('Chat start error:', err);
    res.status(500).json({ error: err.message || 'Không thể bắt đầu phiên chat với Gemini' });
  }
});

// POST /api/chat/:sessionId/message
router.post('/:sessionId/message', async (req: Request, res: Response) => {
  try {
    const { message } = req.body;
    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Nội dung tin nhắn không được rỗng' });
    }

    const session = await ChatSession.findById(req.params.sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Không tìm thấy phiên chat' });
    }

    // Call Gemini with history
    const modelReply = await sendChatMessage(
      session.messages.map((m) => ({ role: m.role, content: m.content })),
      message,
      session.modelUsed
    );

    session.messages.push({
      role: 'user',
      content: message,
      timestamp: new Date(),
    });

    session.messages.push({
      role: 'model',
      content: modelReply,
      timestamp: new Date(),
    });

    await session.save();
    res.json(session);
  } catch (err: any) {
    console.error('Chat message error:', err);
    res.status(500).json({ error: err.message || 'Lỗi khi gửi tin nhắn cho Gemini' });
  }
});

// POST /api/chat/:sessionId/save-as-script
// Prominent action on AI bubble: "Chốt & Lưu thành File Kịch Bản (.txt)"
router.post('/:sessionId/save-as-script', async (req: Request, res: Response) => {
  try {
    const { content, projectTitle } = req.body;
    const session = await ChatSession.findById(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Chat session not found' });

    // Determine script content
    const scriptContent = content || (session.messages.length > 0 ? session.messages[session.messages.length - 1].content : '');
    const title = (projectTitle || session.topicTitle || 'Dự án mới').trim();

    const rootDir = await getProjectsRootDir();
    const baseSlug = slugifyVietnamese(title);
    let finalSlug = baseSlug;

    // Check existing project or slug conflict
    let project = session.projectId ? await VideoProject.findById(session.projectId) : null;

    if (!project) {
      project = await VideoProject.findOne({ slug: finalSlug });
    }

    let projectFolder: string;

    if (!project) {
      // Ensure unique slug
      let counter = 1;
      while (await VideoProject.findOne({ slug: finalSlug })) {
        finalSlug = `${baseSlug}-${counter++}`;
      }

      projectFolder = path.join(rootDir, finalSlug);
      createProjectFolderStructure(projectFolder);

      project = await VideoProject.create({
        title,
        slug: finalSlug,
        folderPath: projectFolder,
        steps: {
          step1_script: {
            completed: true,
            verifiedByUser: true,
            fileName: 'script.txt',
          },
        },
      });
    } else {
      projectFolder = project.folderPath;
      createProjectFolderStructure(projectFolder);
      project.steps.step1_script.completed = true;
      project.steps.step1_script.verifiedByUser = true;
      project.steps.step1_script.fileName = 'script.txt';
    }

    // Write content to script.txt inside project folder
    const scriptFilePath = path.join(projectFolder, 'script.txt');
    fs.writeFileSync(scriptFilePath, scriptContent, 'utf-8');

    // Update session status & link
    session.status = 'APPROVED';
    session.projectId = project._id as any;
    await session.save();

    // Trigger sync
    await syncProjectWithDisk(project._id.toString());

    res.json({
      success: true,
      project,
      message: 'Đã lưu kịch bản vào script.txt và khởi tạo cấu trúc thư mục dự án thành công!',
    });
  } catch (err: any) {
    console.error('Save script error:', err);
    res.status(500).json({ error: err.message || 'Không thể lưu kịch bản thành dự án' });
  }
});

export default router;
