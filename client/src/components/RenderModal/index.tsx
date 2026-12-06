import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Film,
  Play,
  AlertTriangle,
  CheckCircle2,
  Terminal,
  Layers,
  Clock,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { useAuditScenesQuery } from '../../lib/hook/queries/index.js';

interface RenderModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectTitle: string;
  onRenderFinished: () => void;
}

export const RenderModal: React.FC<RenderModalProps> = ({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  onRenderFinished,
}) => {
  // 1. useRef
  const logsEndRef = useRef<HTMLDivElement>(null);

  // 2. useState
  const [allowMissing, setAllowMissing] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [renderFinished, setRenderFinished] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  // 3. Query hook
  const { data: audit = null, isLoading: isLoadingAudit } = useAuditScenesQuery(
    isOpen ? projectId : null
  );

  // 4. useEffect
  useEffect(() => {
    if (audit && audit.missingCount > 0) {
      setAllowMissing(true);
    }
  }, [audit]);

  useEffect(() => {
    if (isOpen) {
      setLogs([]);
      setRenderFinished(false);
      setRenderError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleStartRender = async () => {
    if (rendering) return;
    setRendering(true);
    setLogs([]);
    setRenderFinished(false);
    setRenderError(null);

    const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    const url = `${API_BASE_URL}/pipeline/${projectId}/render-slideshow`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          allowMissingPlaceholders: allowMissing,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Render request failed');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder('utf-8');

      if (!reader) throw new Error('ReadableStream not supported');

      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.replace('data: ', '').trim();
            if (!jsonStr) continue;

            try {
              const data = JSON.parse(jsonStr);
              if (data.type === 'log') {
                setLogs((prev) => [...prev, data.message]);
              } else if (data.type === 'start') {
                setLogs((prev) => [...prev, `🚀 ${data.message}`]);
              } else if (data.type === 'complete') {
                setLogs((prev) => [
                  ...prev,
                  `✅ Hoàn tất render: ${data.fileName} ${data.hasBlackPlaceholders ? '(với khung hình đen tại vị trí thiếu)' : ''}`,
                ]);
                setRenderFinished(true);
                onRenderFinished();
              } else if (data.type === 'error') {
                setRenderError(data.error);
                setLogs((prev) => [...prev, `❌ Lỗi: ${data.error}`]);
              }
            } catch {
              setLogs((prev) => [...prev, jsonStr]);
            }
          }
        }
      }
    } catch (err: any) {
      setRenderLogs((prev) => [...prev, `❌ Thất bại: ${err.message}`]);
      setRenderError(err.message || 'Lỗi khi render video');
    } finally {
      setRendering(false);
    }
  };

  const setRenderLogs = setLogs;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-studio-800">
          <div className="flex items-center gap-2.5">
            <Film className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="font-semibold text-sm text-white">Ghép Video Slideshow (FFmpeg)</h3>
              <p className="text-[11px] text-slate-400">
                Dự án: <span className="text-slate-200">{projectTitle}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 p-6 overflow-y-auto space-y-4">
          {/* Audit stats box */}
          {isLoadingAudit ? (
            <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 flex items-center justify-center text-xs text-slate-400 gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Đang kiểm tra ảnh...</span>
            </div>
          ) : audit ? (
            <div className="p-4 bg-studio-950 rounded-xl border border-studio-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span>Trạng thái ảnh phân cảnh:</span>
                </span>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    audit.missingCount === 0
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  }`}
                >
                  {audit.missingCount === 0
                    ? '100% Đầy đủ'
                    : `Thiếu ${audit.missingCount} / ${audit.totalExpected} ảnh`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-400 pt-1 border-t border-studio-800">
                <div>
                  Tổng phân cảnh SRT: <strong className="text-white">{audit.totalExpected}</strong>
                </div>
                <div>
                  Ảnh đã có sẵn: <strong className="text-emerald-400">{audit.presentCount}</strong>
                </div>
              </div>

              {audit.missingCount > 0 && (
                <div className="pt-2">
                  <label className="flex items-start gap-2 cursor-pointer text-xs text-amber-300">
                    <input
                      type="checkbox"
                      checked={allowMissing}
                      onChange={(e) => setAllowMissing(e.target.checked)}
                      className="mt-0.5 rounded text-indigo-600 focus:ring-0"
                    />
                    <span>
                      Tự động bù khung hình đen (black placeholder) cho các ảnh còn thiếu để ghép video
                      ngay
                    </span>
                  </label>
                </div>
              )}
            </div>
          ) : null}

          {/* Terminal Logs Output */}
          <div className="bg-black/90 rounded-xl border border-studio-800 p-4 font-mono text-xs flex flex-col h-64 overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-studio-800 text-slate-500 text-[11px]">
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" />
                <span>FFmpeg SSE Console</span>
              </span>
              {rendering && (
                <span className="flex items-center gap-1 text-indigo-400 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
                  Đang xử lý...
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 text-slate-300 select-text">
              {logs.length === 0 ? (
                <p className="text-slate-600 italic">Bấm "Bắt đầu Ghép Video" để kích hoạt FFmpeg...</p>
              ) : (
                logs.map((log, i) => (
                  <div key={i} className="leading-relaxed whitespace-pre-wrap">
                    {log}
                  </div>
                ))
              )}
              <div ref={logsEndRef} />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-studio-800 flex items-center justify-between bg-studio-900/60">
          <div>
            {renderFinished && (
              <span className="text-xs text-emerald-400 flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Đã cập nhật raw_slideshow.mp4 vào dự án!</span>
              </span>
            )}
            {renderError && <span className="text-xs text-rose-400 font-medium">{renderError}</span>}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              disabled={rendering}
              className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              onClick={handleStartRender}
              disabled={Boolean(rendering || (audit && audit.missingCount > 0 && !allowMissing))}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white shadow-lg shadow-indigo-600/25 disabled:opacity-50 transition-all hover:scale-[1.02]"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{rendering ? 'FFmpeg đang render...' : 'Bắt đầu Ghép Video'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
