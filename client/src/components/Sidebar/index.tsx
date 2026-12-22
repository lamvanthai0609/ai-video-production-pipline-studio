import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Film,
  FileCode2,
  Layers,
  Settings,
  Cpu,
  PanelLeftClose,
  PanelLeftOpen,
  Wrench,
  ChevronDown,
  Scissors,
  Volume2,
  LayoutDashboard,
  Eraser,
  BookOpen,
  X,
} from 'lucide-react';
import { ISystemStatus } from '../../lib/interface/index.js';
import { useTTSStatusQuery } from '../../lib/hook/queries/index.js';
import { APP_PORTS } from '../../lib/config/ports.js';

interface SidebarProps {
  currentTab?: 'prompts' | 'chat' | 'pipeline' | 'tools';
  setCurrentTab?: (tab: 'prompts' | 'chat' | 'pipeline' | 'tools') => void;
  systemStatus: ISystemStatus | null;
  onOpenSettings: () => void;
  isCollapsed: boolean;
  setIsCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileOpen?: boolean;
  setIsMobileOpen?: React.Dispatch<React.SetStateAction<boolean>>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  systemStatus,
  onOpenSettings,
  isCollapsed,
  setIsCollapsed,
  isMobileOpen = false,
  setIsMobileOpen,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: ttsStatus } = useTTSStatusQuery();
  const [isToolsExpanded, setIsToolsExpanded] = useState(true);

  const pathname = location.pathname;
  const effectiveCollapsed = isCollapsed && !isMobileOpen;

  const closeMobileSidebar = () => {
    if (isMobileOpen && setIsMobileOpen) {
      setIsMobileOpen(false);
    }
  };

  useEffect(() => {
    if (!isMobileOpen || !setIsMobileOpen) return;
    setIsMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobileOpen || !setIsMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, setIsMobileOpen]);

  const handleOpenSettings = () => {
    closeMobileSidebar();
    onOpenSettings();
  };

  const navItems = [
    {
      id: 'dashboard',
      path: '/dashboard',
      label: 'Bảng Điều Khiển',
      subtitle: 'Tổng quan & số liệu',
      icon: LayoutDashboard,
      isActive: pathname === '/' || pathname === '/dashboard',
    },
    {
      id: 'project',
      path: '/project',
      label: 'Quản Lý Dự Án',
      subtitle: 'Tiến độ sản xuất & render',
      icon: Layers,
      isActive: pathname.startsWith('/project'),
    },
    {
      id: 'pdf-projects',
      path: '/pdf-projects',
      label: 'Dự Án PDF',
      subtitle: 'Truyện PDF → Audio từng chương',
      icon: BookOpen,
      isActive: pathname.startsWith('/pdf-projects'),
    },
    {
      id: 'prompts',
      path: '/prompt',
      label: 'Kho Prompt Mẫu',
      subtitle: 'Mẫu kịch bản & prompt ảnh',
      icon: FileCode2,
      isActive: pathname.startsWith('/prompt'),
    },
  ];

  const isToolsActive = pathname.startsWith('/tool');

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 h-screen bg-studio-900 border-r border-studio-800 flex flex-col justify-between transition-all duration-300 shrink-0 select-none overflow-y-auto md:static md:z-30 md:translate-x-0 ${
        isMobileOpen ? 'translate-x-0' : '-translate-x-full'
      } ${effectiveCollapsed ? 'w-72 md:w-20' : 'w-72'}`}
    >
      {/* Top Brand & Collapse Toggle */}
      <div>
        <div
          className={`flex items-center border-b border-studio-800/80 p-4 ${
            effectiveCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {/* Logo & App Name */}
          <div
            onClick={() => {
              navigate('/dashboard');
              closeMobileSidebar();
            }}
            className="flex items-center gap-3 overflow-hidden cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0 group-hover:scale-105 transition-transform">
              <Film className="w-5 h-5 text-white" />
            </div>

            {!effectiveCollapsed && (
              <div className="overflow-hidden">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-bold text-sm text-white tracking-tight truncate group-hover:text-indigo-300 transition-colors">
                    AI Video Studio
                  </h1>
                  <span className="text-xs uppercase font-bold px-1.5 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
                    v1.0
                  </span>
                </div>
                <p className="text-xs text-slate-400 truncate">Pipeline Studio</p>
              </div>
            )}
          </div>

          {/* Collapse / Mobile Close Buttons */}
          {!effectiveCollapsed && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsCollapsed(true)}
                title="Thu gọn thanh bên"
                className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
              {setIsMobileOpen && (
                <button
                  type="button"
                  onClick={() => setIsMobileOpen(false)}
                  title="Đóng menu"
                  aria-label="Đóng menu"
                  className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Collapsed Toggle Button (Centred, Desktop only) */}
        {effectiveCollapsed && (
          <div className="hidden md:flex p-2 justify-center border-b border-studio-800/60">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              title="Mở rộng thanh bên"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Section */}
        <div className="p-3 space-y-1.5">
          {!effectiveCollapsed && (
            <span className="px-3 text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
              Hệ Thống & Quy Trình
            </span>
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.isActive;

            return (
              <button
                key={item.id}
                onClick={() => {
                  navigate(item.path);
                  closeMobileSidebar();
                }}
                title={effectiveCollapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-xl transition-all ${
                  effectiveCollapsed ? 'justify-center p-3' : 'gap-3 px-3.5 py-2.5 text-left'
                } ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/30 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-studio-850 font-medium'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 transition-transform ${
                    isActive ? 'text-white scale-105' : 'text-slate-400'
                  }`}
                />

                {!effectiveCollapsed && (
                  <div className="overflow-hidden">
                    <span className="text-xs block leading-tight truncate">{item.label}</span>
                    <span
                      className={`text-xs block leading-tight truncate mt-0.5 ${
                        isActive ? 'text-indigo-200' : 'text-slate-500'
                      }`}
                    >
                      {item.subtitle}
                    </span>
                  </div>
                )}
              </button>
            );
          })}

          {/* Quick Tools Section */}
          <div className="pt-2">
            {!effectiveCollapsed && (
              <span className="px-3 text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                Công Cụ Tiện Ích
              </span>
            )}

            {/* Main Tools button */}
            <div className="space-y-1">
              <button
                onClick={() => {
                  if (effectiveCollapsed) {
                    navigate('/tool/video-by-image');
                    closeMobileSidebar();
                  } else {
                    setIsToolsExpanded(!isToolsExpanded);
                  }
                }}
                title={effectiveCollapsed ? 'Công Cụ Tiện Ích' : undefined}
                className={`w-full flex items-center rounded-xl transition-all ${
                  effectiveCollapsed ? 'justify-center p-3' : 'justify-between px-3.5 py-2.5 text-left'
                } ${
                  isToolsActive
                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/30 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-studio-850 font-medium'
                }`}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <Wrench
                    className={`w-5 h-5 shrink-0 transition-transform ${
                      isToolsActive ? 'text-white scale-105' : 'text-slate-400'
                    }`}
                  />
                  {!effectiveCollapsed && (
                    <div className="overflow-hidden">
                      <span className="text-xs block leading-tight truncate">Công Cụ Tiện Ích</span>
                      <span
                        className={`text-xs block leading-tight truncate mt-0.5 ${
                          isToolsActive ? 'text-indigo-200' : 'text-slate-500'
                        }`}
                      >
                        Ghép ảnh, audio & video
                      </span>
                    </div>
                  )}
                </div>

                {!effectiveCollapsed && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30">
                      4 tools
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                        isToolsExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                )}
              </button>

              {/* Sub-actions list when expanded */}
              {!effectiveCollapsed && isToolsExpanded && (
                <div className="ml-4 pl-3 border-l border-studio-800 space-y-1 pt-1 animate-in fade-in slide-in-from-top-1">
                  {/* Tool 1: Video Ghép Ảnh Thô */}
                  <button
                    onClick={() => navigate('/tool/video-by-image')}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-all text-left ${
                      pathname === '/tool/video-by-image'
                        ? 'bg-indigo-600/20 text-indigo-300 font-semibold border border-indigo-500/30'
                        : 'text-slate-400 hover:text-white hover:bg-studio-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <Film className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate">Ghép Ảnh Thô</span>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                      Có sẵn
                    </span>
                  </button>

                  {/* Tool 2: Ghép Audio Nhanh (TTS Studio) */}
                  <button
                    onClick={() => navigate('/tool/tts')}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-all text-left ${
                      pathname === '/tool/tts'
                        ? 'bg-indigo-600/20 text-indigo-300 font-semibold border border-indigo-500/30'
                        : 'text-slate-400 hover:text-white hover:bg-studio-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <Volume2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate">Ghép Audio TTS</span>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                      Có sẵn
                    </span>
                  </button>

                  {/* Tool 3: Cắt Nối Video / CapCut Studio */}
                  <button
                    onClick={() => navigate('/tool/video-cut')}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-all text-left ${
                      pathname === '/tool/video-cut'
                        ? 'bg-indigo-600/20 text-indigo-300 font-semibold border border-indigo-500/30'
                        : 'text-slate-400 hover:text-white hover:bg-studio-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <Scissors className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate">Cắt Nối Video (CapCut)</span>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                      Có sẵn
                    </span>
                  </button>

                  {/* Tool 4: Xóa Logo AI (Gemini / Flow) */}
                  <button
                    onClick={() => navigate('/tool/remove-watermark')}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-all text-left ${
                      pathname === '/tool/remove-watermark'
                        ? 'bg-indigo-600/20 text-indigo-300 font-semibold border border-indigo-500/30'
                        : 'text-slate-400 hover:text-white hover:bg-studio-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <Eraser className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate">Xóa Logo AI</span>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                      Mới
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section: Compact System Status & Settings Button */}
      <div className="p-3 border-t border-studio-800/80 bg-studio-950/40 space-y-2">
        {/* Row 1: Mini Status Indicators (Clear labels >= 12px with colored dots) */}
        {!effectiveCollapsed ? (
          <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-studio-900/80 border border-studio-800/80">
            {/* FFmpeg Indicator */}
            <div
              title={
                systemStatus?.ffmpegAvailable
                  ? `FFmpeg Sẵn Sàng (${systemStatus.ffmpegPath})`
                  : 'Không tìm thấy FFmpeg'
              }
              className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  systemStatus?.ffmpegAvailable ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>FFmpeg</span>
            </div>

            {/* AI Model Indicator */}
            <div
              title={`Mô hình AI: ${systemStatus?.currentModel || 'gemini-3.5-flash'}`}
              className="flex items-center gap-1.5 text-xs font-mono font-medium text-indigo-300 truncate max-w-[90px]"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
              <span className="truncate">
                {systemStatus?.currentModel?.replace('gemini-', '') || '3.5-flash'}
              </span>
            </div>

            {/* TTS Indicator Button */}
            <button
              type="button"
              data-testid="sidebar-tts-status-btn"
              onClick={handleOpenSettings}
              title={
                ttsStatus?.online
                  ? `TTS Coqui Online (Port ${ttsStatus.port || APP_PORTS.tts}) - GPU: ${ttsStatus.gpu?.device_name || 'CPU Mode'}`
                  : 'TTS Microservice Đang Tắt - Bấm để mở Cài Đặt & Khởi Động'
              }
              className="flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  ttsStatus?.online ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
              <span>TTS</span>
            </button>
          </div>
        ) : (
          /* Collapsed Mini Status Dots */
          <div className="flex items-center justify-center gap-2 py-1">
            <span
              title={systemStatus?.ffmpegAvailable ? 'FFmpeg Sẵn Sàng' : 'Thiếu FFmpeg'}
              className={`w-2.5 h-2.5 rounded-full ${
                systemStatus?.ffmpegAvailable ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span
              title={ttsStatus?.online ? `TTS Online (:${ttsStatus.port || APP_PORTS.tts})` : 'TTS Offline'}
              className={`w-2.5 h-2.5 rounded-full ${
                ttsStatus?.online ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
              }`}
            />
          </div>
        )}

        {/* Row 2: Clean Full-width Settings Button (No Duplicate Theme Button) */}
        <button
          onClick={handleOpenSettings}
          title="Cài đặt hệ thống"
          className={`w-full flex items-center rounded-xl bg-studio-850 hover:bg-studio-800 text-slate-200 hover:text-white transition-colors border border-studio-800 ${
            effectiveCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3.5 py-2.5 text-xs font-semibold'
          }`}
        >
          <Settings className="w-4 h-4 text-slate-400 shrink-0" />
          {!effectiveCollapsed && <span className="truncate">Cài Đặt Hệ Thống</span>}
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
