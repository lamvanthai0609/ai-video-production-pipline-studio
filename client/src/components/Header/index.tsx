import React from 'react';
import {
  Film,
  FileCode2,
  Sparkles,
  Layers,
  Folder,
} from 'lucide-react';
import { ISystemStatus } from '../../lib/interface/index.js';

interface HeaderProps {
  currentTab: 'prompts' | 'chat' | 'pipeline';
  setCurrentTab: (tab: 'prompts' | 'chat' | 'pipeline') => void;
  systemStatus: ISystemStatus | null;
  onOpenSettings: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  setCurrentTab,
  systemStatus,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-studio-900/90 backdrop-blur-md border-b border-studio-800 px-4 lg:px-8 py-3">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Brand / Logo */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-500/20">
            <Film className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-lg text-white tracking-tight">AI Video Studio</h1>
              <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
                Pipeline v1.0
              </span>
            </div>
            <p className="text-xs text-slate-400">Hệ thống sản xuất video YouTube tự động</p>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav className="flex items-center p-1 bg-studio-950/80 rounded-xl border border-studio-800">
          <button
            onClick={() => setCurrentTab('prompts')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              currentTab === 'prompts'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-studio-850'
            }`}
          >
            <FileCode2 className="w-4 h-4" />
            <span>Kho Prompt Mẫu</span>
          </button>

          <button
            onClick={() => setCurrentTab('chat')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              currentTab === 'chat'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-studio-850'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Tạo Nội Dung (Gemini)</span>
          </button>

          <button
            onClick={() => setCurrentTab('pipeline')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              currentTab === 'pipeline'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-studio-850'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Quản Lý Tiến Độ & Render</span>
          </button>
        </nav>

        {/* Status Badges & Settings */}
        <div className="flex items-center gap-2.5">
          {/* Root Directory Badge */}
          <div
            title={`Thư mục lưu trữ gốc: ${systemStatus?.projectsRootDir || 'Chưa thiết lập'}`}
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-studio-850 border border-studio-700/60 text-[11px] text-slate-300 max-w-[200px] truncate"
          >
            <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{systemStatus?.projectsRootDir || 'D:/YouTube_Projects'}</span>
          </div>

          {/* Model Badge */}
          <div
            title="Mô hình Gemini AI mặc định"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-studio-850 border border-studio-700/60 text-[11px] text-indigo-300 font-mono"
          >
            <span>{systemStatus?.currentModel || 'gemini-3.1-flash-lite'}</span>
          </div>
        </div>
      </div>
    </header>
  );
};
