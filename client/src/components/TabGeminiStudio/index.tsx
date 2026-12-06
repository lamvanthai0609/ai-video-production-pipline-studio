import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Send,
  Save,
  Clock,
  ArrowRight,
  Bot,
  User,
  Cpu,
  Copy,
  Check,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import {
  usePromptsQuery,
  useChatSessionsQuery,
  useChatSessionQuery,
  useStartChatMutation,
  useSendMessageMutation,
  useSaveChatAsScriptMutation,
  useDeleteChatSessionMutation,
  useClearAllChatSessionsMutation,
} from '../../lib/hook/queries/index.js';

interface TabGeminiStudioProps {
  onProjectCreated: (projectId: string) => void;
  onNavigateToTab3: () => void;
}

export const TabGeminiStudio: React.FC<TabGeminiStudioProps> = ({
  onProjectCreated,
  onNavigateToTab3,
}) => {
  // 1. useRef
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 2. useState
  const [topicTitle, setTopicTitle] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-3.5-flash');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [inputMessage, setInputMessage] = useState('');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  // 3. Query & Mutation Hooks
  const { data: promptTemplates = [] } = usePromptsQuery();
  const { data: sessions = [] } = useChatSessionsQuery();
  const { data: currentSession = null } = useChatSessionQuery(selectedSessionId);

  const startChatMutation = useStartChatMutation();
  const sendMessageMutation = useSendMessageMutation();
  const saveChatAsScriptMutation = useSaveChatAsScriptMutation();
  const deleteChatSessionMutation = useDeleteChatSessionMutation();
  const clearAllChatSessionsMutation = useClearAllChatSessionsMutation();

  // 4. useEffect: Auto-select initial prompt template
  useEffect(() => {
    if (promptTemplates.length > 0 && !selectedTemplateId) {
      const scriptTemplate = promptTemplates.find((p) => p.category === 'SCRIPT');
      if (scriptTemplate) {
        setSelectedTemplateId(scriptTemplate._id);
      } else {
        setSelectedTemplateId(promptTemplates[0]._id);
      }
    }
  }, [promptTemplates, selectedTemplateId]);

  // useEffect: Auto-select latest session if none selected
  useEffect(() => {
    if (sessions.length > 0 && !selectedSessionId) {
      setSelectedSessionId(sessions[0]._id);
    }
  }, [sessions, selectedSessionId]);

  // useEffect: Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentSession?.messages, sendMessageMutation.isPending]);

  // 5. Handlers
  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicTitle.trim()) return;

    try {
      const newSession = await startChatMutation.mutateAsync({
        topicTitle: topicTitle.trim(),
        promptTemplateId: selectedTemplateId || undefined,
        modelUsed: selectedModel,
      });

      setSelectedSessionId(newSession._id);
      setTopicTitle('');
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi khởi chạy Gemini Chat');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSession || !inputMessage.trim() || sendMessageMutation.isPending) return;

    const msg = inputMessage.trim();
    setInputMessage('');

    try {
      await sendMessageMutation.mutateAsync({
        sessionId: currentSession._id,
        message: msg,
      });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi gửi phản hồi');
    }
  };

  const handleSelectSession = (sessionId: string) => {
    setSelectedSessionId(sessionId);
  };

  const handleSaveAsScript = async (messageContent: string) => {
    if (!currentSession) return;
    try {
      const res = await saveChatAsScriptMutation.mutateAsync({
        sessionId: currentSession._id,
        data: {
          content: messageContent,
          projectTitle: currentSession.topicTitle,
        },
      });

      if (res.success && res.project) {
        onProjectCreated(res.project._id);
        setSaveSuccessNotice(
          `Đã lưu kịch bản vào script.txt cho dự án "${res.project.title}" và khởi tạo thư mục thành công!`
        );
        setTimeout(() => setSaveSuccessNotice(null), 8000);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi lưu kịch bản vào dự án');
    }
  };

  const handleDeleteSession = async (e: React.MouseEvent, sessionId: string, title: string) => {
    e.stopPropagation();
    if (!window.confirm(`Bạn có chắc chắn muốn xóa phiên chat "${title}"?`)) return;

    try {
      await deleteChatSessionMutation.mutateAsync(sessionId);
      if (selectedSessionId === sessionId) {
        const remaining = sessions.filter((s) => s._id !== sessionId);
        setSelectedSessionId(remaining.length > 0 ? remaining[0]._id : null);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi xóa phiên chat');
    }
  };

  const handleClearAllSessions = async () => {
    if (sessions.length === 0) return;
    if (!window.confirm('Bạn có chắc chắn muốn xóa toàn bộ lịch sử các phiên chat?')) return;

    try {
      await clearAllChatSessionsMutation.mutateAsync();
      setSelectedSessionId(null);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi xóa tất cả phiên chat');
    }
  };

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 1500);
  };

  const isStarting = startChatMutation.isPending;
  const isSending = sendMessageMutation.isPending;
  const isSaving = saveChatAsScriptMutation.isPending;

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-6">
      {/* Top Control Bar */}
      <div className="bg-studio-900 border border-studio-800 rounded-2xl p-5 shadow-xl">
        <form onSubmit={handleStartChat} className="space-y-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-end gap-3.5">
            {/* Topic Title */}
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tiêu đề chủ đề video YouTube
              </label>
              <input
                type="text"
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="Ví dụ: Người tiền sử kiếm nguồn nước sạch như thế nào..."
                className="w-full bg-studio-950 border border-studio-700 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-medium"
              />
            </div>

            {/* Prompt Template selector */}
            <div className="w-full md:w-72">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Chọn Prompt Mẫu (Tab 1)
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer truncate"
              >
                {promptTemplates.map((p) => (
                  <option key={p._id} value={p._id}>
                    [{p.category}] {p.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Model switcher */}
            <div className="w-full md:w-44">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                <span>Mô hình AI</span>
              </label>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer font-mono"
              >
                <option value="gemini-3.5-flash">gemini-3.5-flash (Khuyên dùng - Nhanh & Ổn định)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Siêu nhẹ)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Mới nhất)</option>
                <option value="gemini-3.7-flash">gemini-3.7-flash (Flash nâng cao)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (Flagship)</option>
              </select>
            </div>

            {/* Start Button */}
            <button
              type="submit"
              disabled={isStarting || !topicTitle.trim()}
              className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/25 transition-all hover:scale-[1.02] disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isStarting ? 'Đang khởi tạo...' : 'Bắt đầu tạo nội dung'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Success Notice Banner */}
      {saveSuccessNotice && (
        <div className="p-4 bg-emerald-950/60 border border-emerald-500/40 rounded-2xl flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Check className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-300">{saveSuccessNotice}</p>
              <p className="text-[11px] text-slate-400">
                Bước 1 (Kịch bản) đã được đánh dấu hoàn thành và xác nhận.
              </p>
            </div>
          </div>

          <button
            onClick={onNavigateToTab3}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0 transition-colors shadow-md shadow-emerald-600/20"
          >
            <span>Sang Tab 3 Quản Lý Tiến Độ</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Studio Layout: Left Sessions Sidebar + Right Chat Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Left History Column */}
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 lg:col-span-1 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-studio-800">
            <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-400" />
              <span>Lịch sử phiên chat</span>
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-500 font-mono">{sessions.length} phiên</span>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllSessions}
                  disabled={clearAllChatSessionsMutation.isPending}
                  title="Xóa tất cả lịch sử chat"
                  className="text-[10px] text-slate-400 hover:text-red-400 transition-colors flex items-center gap-0.5 hover:underline disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Xóa hết</span>
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedSessionId(null);
              setTopicTitle('');
            }}
            className="w-full py-2 px-3 rounded-xl border border-dashed border-studio-700 hover:border-indigo-500/80 hover:bg-indigo-600/10 text-slate-400 hover:text-indigo-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5 text-indigo-400" />
            <span>Tạo phiên chat mới</span>
          </button>

          <div className="space-y-1.5 max-h-[500px] overflow-y-auto pr-1">
            {sessions.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">Chưa có phiên chat nào.</p>
            ) : (
              sessions.map((sess) => (
                <div
                  key={sess._id}
                  onClick={() => handleSelectSession(sess._id)}
                  role="button"
                  tabIndex={0}
                  className={`group relative w-full text-left p-2.5 rounded-xl text-xs transition-all flex flex-col gap-1 cursor-pointer select-none ${
                    selectedSessionId === sess._id
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                      : 'bg-studio-950/60 text-slate-300 hover:bg-studio-850 hover:text-white border border-studio-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-medium line-clamp-1 flex-1">{sess.topicTitle}</span>
                    <button
                      type="button"
                      title="Xóa phiên chat này"
                      disabled={deleteChatSessionMutation.isPending}
                      onClick={(e) => handleDeleteSession(e, sess._id, sess.topicTitle)}
                      className={`p-1 rounded-lg transition-all ${
                        selectedSessionId === sess._id
                          ? 'text-indigo-200 hover:text-white hover:bg-indigo-700/80 opacity-80 group-hover:opacity-100'
                          : 'text-slate-400 hover:text-red-400 hover:bg-red-500/15 opacity-70 group-hover:opacity-100'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[10px] opacity-75">
                    <span>{new Date(sess.updatedAt).toLocaleDateString('vi-VN')}</span>
                    <span className="font-mono">{sess.messages.length} tin</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Active Chat Canvas */}
        <div className="bg-studio-900 border border-studio-800 rounded-2xl flex flex-col lg:col-span-3 h-[700px] overflow-hidden shadow-xl">
          {/* Chat Header */}
          <div className="p-4 border-b border-studio-800 flex items-center justify-between bg-studio-900/60">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-600/20 text-indigo-400 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-white line-clamp-1">
                  {currentSession ? currentSession.topicTitle : 'Chưa chọn phiên thảo luận'}
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  {currentSession ? `Model: ${currentSession.modelUsed}` : 'Hãy nhập chủ đề phía trên'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {currentSession?.status === 'APPROVED' && (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>Đã chốt kịch bản</span>
                </span>
              )}
              {currentSession && (
                <button
                  type="button"
                  onClick={(e) => handleDeleteSession(e, currentSession._id, currentSession.topicTitle)}
                  title="Xóa phiên chat này"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 border border-studio-800 hover:border-red-500/30 transition-all text-xs flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Xóa phiên</span>
                </button>
              )}
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 p-5 overflow-y-auto space-y-5 bg-studio-950/40">
            {!currentSession ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-3">
                <Sparkles className="w-12 h-12 text-slate-700" />
                <h4 className="text-sm font-semibold text-slate-400">
                  Chào mừng đến với Gemini Chat Studio!
                </h4>
                <p className="text-xs max-w-md">
                  Nhập tiêu đề chủ đề video ở thanh trên cùng và bấm "Bắt đầu tạo nội dung" để cùng
                  Gemini lập dàn ý, phê duyệt và chốt lời bình hoàn chỉnh.
                </p>
              </div>
            ) : (
              currentSession.messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  } space-y-1.5`}
                >
                  {/* Sender Header */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 px-1">
                    {msg.role === 'user' ? (
                      <>
                        <User className="w-3 h-3" />
                        <span>Bạn</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-3 h-3 text-indigo-400" />
                        <span className="font-semibold text-indigo-400">Gemini</span>
                      </>
                    )}
                    <span>• {new Date(msg.timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>

                  {/* Message Bubble */}
                  <div
                    className={`max-w-[90%] md:max-w-[80%] rounded-2xl p-4 text-xs leading-relaxed transition-all ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-br-none shadow-sm'
                        : 'bg-studio-900 border border-studio-800 text-slate-200 rounded-bl-none shadow-md'
                    }`}
                  >
                    <div className="whitespace-pre-wrap font-sans space-y-2">{msg.content}</div>

                    {/* AI Bubble Action Bar */}
                    {msg.role === 'model' && (
                      <div className="mt-4 pt-3 border-t border-studio-800/80 flex flex-wrap items-center justify-between gap-2">
                        {/* Copy button */}
                        <button
                          onClick={() => handleCopy(msg.content, idx)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-studio-850 hover:bg-studio-800 text-slate-300 hover:text-white text-[11px] transition-colors"
                        >
                          {copiedIndex === idx ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-400">Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Sao chép</span>
                            </>
                          )}
                        </button>

                        {/* Prominent Save as Script button */}
                        <button
                          onClick={() => handleSaveAsScript(msg.content)}
                          disabled={isSaving}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold shadow-md shadow-emerald-600/20 transition-all hover:scale-[1.02] disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Chốt & Lưu thành File Kịch Bản (.txt)</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {isSending && (
              <div className="flex items-center gap-2 p-3 text-xs text-indigo-400">
                <Sparkles className="w-4 h-4 animate-spin" />
                <span>Gemini đang phản hồi và biên soạn...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input Bar */}
          {currentSession && (
            <div className="p-3 border-t border-studio-800 bg-studio-900">
              <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder="Gửi phản hồi cho Gemini (ví dụ: 'Tôi đồng ý dàn ý, hãy viết chi tiết phân cảnh 1')..."
                  className="flex-1 bg-studio-950 border border-studio-700 rounded-xl px-4 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={isSending || !inputMessage.trim()}
                  className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
