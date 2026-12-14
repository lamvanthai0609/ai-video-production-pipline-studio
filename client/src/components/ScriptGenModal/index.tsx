import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Send,
  Save,
  CheckCircle2,
  AlertCircle,
  FileText,
  RefreshCw,
  Bot,
  User,
  Copy,
  Check,
  Edit3,
  Wand2,
  Globe,
} from 'lucide-react';
import { cleanHtmlToScriptText } from '../../lib/utils/scriptCleaner.js';
import { StoryImportPanel } from './StoryImportPanel.js';
import {
  usePromptsQuery,
  useStartChatMutation,
  useSendMessageMutation,
  useSaveChatAsScriptMutation,
  useProjectChatSessionQuery,
  useChatSessionQuery,
  useProjectFileContentQuery,
  useSaveProjectFileContentMutation,
} from '../../lib/hook/queries/index.js';

interface ScriptGenModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectTitle: string;
  defaultTemplateId?: string | null;
  onSuccess: () => void;
}

export const ScriptGenModal: React.FC<ScriptGenModalProps> = ({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  defaultTemplateId,
  onSuccess,
}) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // States
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [modelName, setModelName] = useState('gemini-3.5-flash');
  const [customPrompt, setCustomPrompt] = useState('');
  const [inputMessage, setInputMessage] = useState('');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [editableScript, setEditableScript] = useState('');
  const [isEditingManually, setIsEditingManually] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cleanNotice, setCleanNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showStoryImport, setShowStoryImport] = useState(false);

  const handleCleanHtml = () => {
    if (!editableScript.trim()) {
      alert('Vui lòng dán hoặc nhập nội dung kịch bản cần chuyển đổi.');
      return;
    }
    const result = cleanHtmlToScriptText(editableScript);
    setEditableScript(result.text);
    setIsEditingManually(true);
    setCleanNotice(
      `Đã chuyển ${result.paragraphCount} đoạn & sửa ${result.fixedWordsCount} từ kiểm duyệt!`
    );
    setTimeout(() => setCleanNotice(null), 4000);
  };

  // Queries
  const { data: templates = [] } = usePromptsQuery();
  const { data: projectSession, isLoading: isLoadingProjectSession } =
    useProjectChatSessionQuery(isOpen && projectId ? projectId : null);
  const { data: activeSession } = useChatSessionQuery(activeSessionId);
  const { data: scriptFileData } = useProjectFileContentQuery(
    isOpen && projectId ? projectId : null,
    'script.txt'
  );

  // Mutations
  const startChatMutation = useStartChatMutation();
  const sendMessageMutation = useSendMessageMutation();
  const saveChatAsScriptMutation = useSaveChatAsScriptMutation();
  const saveProjectFileContentMutation = useSaveProjectFileContentMutation();

  // 1. Sync templates (prefer project's assigned script template if present)
  useEffect(() => {
    if (defaultTemplateId && templates.some((p) => p._id === defaultTemplateId)) {
      setSelectedTemplateId(defaultTemplateId);
      return;
    }
    if (templates.length > 0 && !selectedTemplateId) {
      const scriptTemplate = templates.find((p) => p.category === 'SCRIPT');
      if (scriptTemplate) {
        setSelectedTemplateId(scriptTemplate._id);
      } else {
        setSelectedTemplateId(templates[0]._id);
      }
    }
  }, [templates, selectedTemplateId, defaultTemplateId]);

  // 2. Sync existing project session or existing file content
  useEffect(() => {
    if (projectSession && projectSession._id) {
      setActiveSessionId(projectSession._id);
    }
  }, [projectSession]);

  // Sync script content to editableScript when session loads or message updates
  useEffect(() => {
    const currentMsgs = activeSession?.messages || projectSession?.messages;
    if (currentMsgs && currentMsgs.length > 0) {
      const lastModelMsg = [...currentMsgs].reverse().find((m) => m.role === 'model');
      if (lastModelMsg && !isEditingManually) {
        setEditableScript(lastModelMsg.content);
      }
    } else if (scriptFileData?.content && !editableScript) {
      setEditableScript(scriptFileData.content);
    }
  }, [activeSession?.messages, projectSession?.messages, scriptFileData?.content, isEditingManually]);

  // Scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages, sendMessageMutation.isPending]);

  if (!isOpen) return null;

  // Handlers
  const handleStartGeneration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const session = await startChatMutation.mutateAsync({
        topicTitle: projectTitle,
        promptTemplateId: selectedTemplateId || undefined,
        modelUsed: modelName,
        customPrompt: customPrompt.trim() || undefined,
        projectId,
      });
      setActiveSessionId(session._id);
      setIsEditingManually(false);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi khởi chạy Gemini');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || !activeSessionId || sendMessageMutation.isPending) return;

    const msg = inputMessage.trim();
    setInputMessage('');
    setErrorMsg(null);

    try {
      const updated = await sendMessageMutation.mutateAsync({
        sessionId: activeSessionId,
        message: msg,
      });
      setIsEditingManually(false);
      const lastModelMsg = [...updated.messages].reverse().find((m) => m.role === 'model');
      if (lastModelMsg) {
        setEditableScript(lastModelMsg.content);
      }
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi gửi phản hồi');
    }
  };

  const handleSaveToProject = async () => {
    if (!editableScript.trim()) {
      setErrorMsg('Nội dung kịch bản đang trống');
      return;
    }
    setErrorMsg(null);

    try {
      if (activeSessionId) {
        await saveChatAsScriptMutation.mutateAsync({
          sessionId: activeSessionId,
          data: {
            content: editableScript.trim(),
            projectTitle,
          },
        });
      } else {
        await saveProjectFileContentMutation.mutateAsync({
          projectId,
          filename: 'script.txt',
          content: editableScript.trim(),
        });
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Lỗi khi lưu kịch bản vào dự án');
    }
  };

  const handleCopy = () => {
    if (!editableScript) return;
    navigator.clipboard.writeText(editableScript);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApplyStoryToScript = (content: string, storyTitle: string) => {
    setEditableScript(content);
    setIsEditingManually(true);
    setShowStoryImport(false);
    setCleanNotice(`Đã nhập truyện "${storyTitle}" vào script.txt!`);
    setTimeout(() => setCleanNotice(null), 4000);
  };

  const handleSendStoryToGemini = async (content: string, storyTitle: string) => {
    setShowStoryImport(false);
    setErrorMsg(null);
    const storyPrompt = `Dưới đây là nội dung truyện "${storyTitle}". Hãy dựa vào nội dung này và mẫu kịch bản đã chọn để biên soạn lại thành kịch bản thuyết minh hoàn chỉnh:\n\n${content}`;

    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const session = await startChatMutation.mutateAsync({
          topicTitle: storyTitle || projectTitle,
          promptTemplateId: selectedTemplateId || undefined,
          modelUsed: modelName,
          customPrompt: customPrompt.trim() || undefined,
          projectId,
        });
        sessionId = session._id;
        setActiveSessionId(sessionId);
      }

      const updated = await sendMessageMutation.mutateAsync({
        sessionId,
        message: storyPrompt,
      });
      setIsEditingManually(false);
      const lastModelMsg = [...updated.messages].reverse().find((m) => m.role === 'model');
      if (lastModelMsg) {
        setEditableScript(lastModelMsg.content);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || 'Lỗi khi gửi truyện cho Gemini AI');
    }
  };

  const wordCount = editableScript.trim() ? editableScript.trim().split(/\s+/).length : 0;
  const charCount = editableScript.length;
  const estimatedReadingMinutes = Math.max(1, Math.round(wordCount / 140)); // ~140 words/min speech rate

  const currentMessages = activeSession?.messages || projectSession?.messages || [];
  const isGenerating = startChatMutation.isPending;
  const isReplying = sendMessageMutation.isPending;
  const isSaving = saveChatAsScriptMutation.isPending || saveProjectFileContentMutation.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-5xl shadow-2xl flex flex-col h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800 bg-studio-950/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-sky-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/25">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-500/20">
                  Bước 1
                </span>
                <h3 className="text-sm font-semibold text-white">Biên Soạn Kịch Bản Với Gemini AI</h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Dự án: <span className="text-slate-200 font-medium">{projectTitle}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Model Selector */}
            <select
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="bg-studio-900 border border-studio-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="gemini-3.5-flash">Gemini 3.5 Flash (Khuyên dùng)</option>
              <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Nhanh)</option>
              <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
            </select>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body: Two columns layout on large screens */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden divide-y md:divide-y-0 md:divide-x divide-studio-800">
          {/* Left Column: Chat & Prompt Controls */}
          <div className="flex-1 flex flex-col h-full overflow-hidden bg-studio-950/30">
            {/* Template Selector Bar */}
            <div className="p-4 border-b border-studio-800/80 bg-studio-900/60 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-slate-400">Mẫu Prompt Kịch Bản (Part 1):</label>
                {activeSessionId && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Bắt đầu lại kịch bản mới cho chủ đề này?')) {
                        setActiveSessionId(null);
                        setEditableScript('');
                      }
                    }}
                    className="text-[11px] text-indigo-400 hover:underline flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Bắt đầu phiên mới
                  </button>
                )}
              </div>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                disabled={isGenerating || isReplying}
                className="w-full bg-studio-950 border border-studio-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                {templates
                  .filter((t) => t.category === 'SCRIPT' || t.category === 'GENERAL')
                  .map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>

            {/* Messages or Start Screen */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3.5">
              {errorMsg && (
                <div className="p-3 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs text-rose-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {currentMessages.length === 0 && !activeSessionId ? (
                <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                    <Sparkles className="w-6 h-6 animate-pulse" />
                  </div>
                  <div className="max-w-md space-y-1.5">
                    <h4 className="text-sm font-semibold text-white">Sẵn sàng tạo kịch bản thuyết minh</h4>
                    <p className="text-xs text-slate-400">
                      Gemini sẽ áp dụng mẫu kịch bản kể chuyện chuyên nghiệp cho chủ đề{' '}
                      <span className="text-indigo-300 font-medium">"{projectTitle}"</span>.
                    </p>
                  </div>

                  <div className="w-full max-w-md text-left space-y-1">
                    <label className="text-[11px] font-medium text-slate-400">
                      Yêu cầu bổ sung (Tùy chọn):
                    </label>
                    <textarea
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                      placeholder="Ví dụ: Giọng văn hồi hộp, tập trung vào chi tiết sinh tồn, độ dài khoảng 600 - 800 từ..."
                      rows={2}
                      className="w-full bg-studio-900 border border-studio-800 rounded-lg p-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
                    />
                  </div>

                  <button
                    onClick={handleStartGeneration}
                    disabled={isGenerating}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/30 transition-all disabled:opacity-50"
                  >
                    {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{isGenerating ? 'Gemini Đang Soạn Thảo...' : 'Bắt Đầu Tạo Kịch Bản'}</span>
                  </button>
                </div>
              ) : (
                <>
                  {currentMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex gap-3 text-xs leading-relaxed ${
                        msg.role === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {msg.role === 'model' && (
                        <div className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                          <Bot className="w-4 h-4" />
                        </div>
                      )}
                      <div
                        className={`p-3 rounded-2xl max-w-[85%] whitespace-pre-wrap ${
                          msg.role === 'user'
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-studio-900 border border-studio-800 text-slate-200 rounded-bl-sm'
                        }`}
                      >
                        {msg.content}
                      </div>
                      {msg.role === 'user' && (
                        <div className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                          <User className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  ))}

                  {isReplying && (
                    <div className="flex gap-3 text-xs items-center text-slate-400">
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4 animate-pulse" />
                      </div>
                      <div className="flex items-center gap-2 bg-studio-900 border border-studio-800 p-3 rounded-2xl">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                        <span>Gemini đang phản hồi và tinh chỉnh...</span>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Chat Input Bar */}
            {activeSessionId && (
              <form onSubmit={handleSendMessage} className="p-3 border-t border-studio-800 bg-studio-900/60 flex gap-2">
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder="Yêu cầu tinh chỉnh (vd: Viết dài hơn, làm đoạn đầu kịch tính hơn...)"
                  disabled={isReplying}
                  className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3.5 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!inputMessage.trim() || isReplying}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl transition-colors shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>

          {/* Right Column: Editable Final Script Preview & Quick Save */}
          <div className="flex-1 flex flex-col h-full overflow-hidden bg-studio-900/40">
            {/* Editor Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-studio-800/80 bg-studio-900/80">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Nội Dung Kịch Bản Hoàn Thiện (script.txt)
                </span>
              </div>

              <div className="flex items-center gap-2">
                {cleanNotice && (
                  <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium animate-in fade-in">
                    <Check className="w-3 h-3" />
                    <span>{cleanNotice}</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setShowStoryImport((prev) => !prev)}
                  title="Tải nội dung truyện từ link web (truyenfull.live...)"
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors font-medium shadow-sm ${
                    showStoryImport
                      ? 'text-white bg-sky-600 border-sky-500'
                      : 'text-sky-300 hover:text-white bg-sky-600/20 hover:bg-sky-600/30 border-sky-500/30'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Lấy từ Link</span>
                </button>

                <button
                  type="button"
                  onClick={handleCleanHtml}
                  title="Chuyển mã HTML sang Text, chỉ giữ thẻ p, loại bỏ thẻ a/strong và phục hồi từ kiểm duyệt (c.h.ặ.t -> chặt)"
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-indigo-300 hover:text-white bg-indigo-600/20 hover:bg-indigo-600/30 rounded-lg border border-indigo-500/30 transition-colors font-medium shadow-sm"
                >
                  <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                  <span>HTML → Text</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!editableScript}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs text-slate-300 hover:text-white bg-studio-800 hover:bg-studio-700 rounded-lg border border-studio-700 transition-colors disabled:opacity-40"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Đã copy' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Textarea for direct editing */}
            {showStoryImport && (
              <StoryImportPanel
                onApplyToScript={handleApplyStoryToScript}
                onSendToGemini={handleSendStoryToGemini}
                onClose={() => setShowStoryImport(false)}
              />
            )}
            <div className="flex-1 p-4 overflow-hidden flex flex-col">
              <textarea
                value={editableScript}
                onChange={(e) => {
                  setEditableScript(e.target.value);
                  setIsEditingManually(true);
                }}
                placeholder="Nội dung kịch bản lời bình sẽ hiển thị tại đây khi Gemini tạo xong. Bạn có thể tự do gõ sửa từng từ trước khi bấm Lưu..."
                className="w-full flex-1 bg-studio-950 border border-studio-800 rounded-xl p-3.5 text-xs text-slate-100 font-mono leading-relaxed placeholder-slate-600 focus:outline-none focus:border-emerald-500 resize-none overflow-y-auto"
              />
            </div>

            {/* Word count & Reading time footer */}
            <div className="px-4 py-2 border-t border-studio-800/80 bg-studio-950/40 flex items-center justify-between text-[11px] text-slate-400 font-mono">
              <div className="flex items-center gap-3">
                <span>Số từ: <strong className="text-slate-200">{wordCount}</strong></span>
                <span>Ký tự: <strong className="text-slate-200">{charCount}</strong></span>
              </div>
              <div>
                <span>Ước tính đọc: <strong className="text-indigo-300">~{estimatedReadingMinutes} phút</strong></span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-studio-800 bg-studio-950">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
          >
            Đóng
          </button>

          <button
            type="button"
            onClick={handleSaveToProject}
            disabled={isSaving || !editableScript.trim()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/30 transition-all disabled:opacity-50"
          >
            {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? 'Đang Lưu...' : 'Lưu Kịch Bản Vào Dự Án (script.txt)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
