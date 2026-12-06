import React from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import {
  Folder,
  Volume2,
  Settings,
  Sun,
  Moon,
  ChevronRight,
  Cpu,
  ArrowLeft,
  Menu,
} from 'lucide-react';
import { useTheme } from '../lib/hook/useTheme.js';
import {
  useSystemStatusQuery,
  useTTSStatusQuery,
  useStartTTSMutation,
} from '../lib/hook/queries/index.js';
import { useAtom } from 'jotai';
import {
  isSettingsOpenAtom,
  activeProjectTitleAtom,
  isMobileSidebarOpenAtom,
} from '../atoms/index.js';

interface FullHeaderProps {
  projectTitle?: string;
}

export const FullHeader: React.FC<FullHeaderProps> = ({ projectTitle }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const [, setIsSettingsOpen] = useAtom(isSettingsOpenAtom);
  const [, setIsMobileSidebarOpen] = useAtom(isMobileSidebarOpenAtom);
  const [activeProjectTitle] = useAtom(activeProjectTitleAtom);
  const resolvedProjectTitle = projectTitle || activeProjectTitle || undefined;

  const { data: systemStatus = null } = useSystemStatusQuery({ refetchInterval: 15000 });
  const { data: ttsStatus = null } = useTTSStatusQuery({ refetchInterval: 5000 });
  const startTtsMutation = useStartTTSMutation();

  const pathname = location.pathname;

  // Determine Page Title & Breadcrumbs
  let pageTitle = 'Dashboard';
  let breadcrumbItems: { label: string; path?: string }[] = [{ label: 'Trang chủ', path: '/dashboard' }];

  if (pathname === '/' || pathname === '/dashboard') {
    pageTitle = 'Bảng Điều Khiển Tổng Quan';
    breadcrumbItems.push({ label: 'Dashboard' });
  } else if (pathname === '/project') {
    pageTitle = 'Quản Lý Dự Án & Quy Trình';
    breadcrumbItems.push({ label: 'Dự án' });
  } else if (pathname.startsWith('/project/detail/')) {
    pageTitle = resolvedProjectTitle || 'Chi Tiết Dự Án';
    breadcrumbItems.push({ label: 'Dự án', path: '/project' });
    breadcrumbItems.push({ label: resolvedProjectTitle || 'Chi tiết' });
  } else if (pathname.startsWith('/prompt')) {
    pageTitle = 'Kho Prompt Mẫu';
    breadcrumbItems.push({ label: 'Prompt Mẫu' });
  } else if (pathname.startsWith('/tool/video-by-image')) {
    pageTitle = 'Video Ghép Ảnh Thô';
    breadcrumbItems.push({ label: 'Công cụ', path: '/tool/video-by-image' });
    breadcrumbItems.push({ label: 'Ghép ảnh thô' });
  } else if (pathname.startsWith('/tool/tts')) {
    pageTitle = 'Ghép Audio Nhanh (TTS Studio)';
    breadcrumbItems.push({ label: 'Công cụ', path: '/tool/video-by-image' });
    breadcrumbItems.push({ label: 'Ghép audio TTS' });
  } else if (pathname.startsWith('/tool/video-cut')) {
    pageTitle = 'Cắt Nối Video';
    breadcrumbItems.push({ label: 'Công cụ', path: '/tool/video-by-image' });
    breadcrumbItems.push({ label: 'Cắt nối video' });
  } else if (pathname.startsWith('/tool/remove-watermark')) {
    pageTitle = 'Xóa Logo AI (Gemini / Flow)';
    breadcrumbItems.push({ label: 'Công cụ', path: '/tool/video-by-image' });
    breadcrumbItems.push({ label: 'Xóa logo AI' });
  } else if (pathname.startsWith('/tool')) {
    pageTitle = 'Công Cụ Tiện Ích';
    breadcrumbItems.push({ label: 'Công cụ' });
  } else {
    pageTitle = 'Không Tìm Thấy Trang';
    breadcrumbItems.push({ label: '404' });
  }

  const isDetail = pathname.startsWith('/project/detail/');

  const handleStartTTS = async () => {
    try {
      await startTtsMutation.mutateAsync('bat');
    } catch (err: any) {
      alert(err.message || 'Lỗi khởi động TTS');
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-studio-900/95 backdrop-blur-md border-b border-studio-800 px-3 sm:px-6 py-3 flex flex-row items-center justify-between gap-2 sm:gap-3 shadow-md">
      {/* Left: Mobile Menu Button, Breadcrumbs & Page Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setIsMobileSidebarOpen((prev) => !prev)}
          className="md:hidden h-9 w-9 flex items-center justify-center rounded-xl bg-studio-950 hover:bg-studio-800 text-slate-300 hover:text-white border border-studio-800 transition-colors shrink-0"
          title="Mở / đóng menu"
          aria-label="Mở / đóng menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        {isDetail && (
          <button
            onClick={() => navigate('/project')}
            className="h-9 w-9 flex items-center justify-center rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white transition-colors shrink-0"
            title="Quay lại danh sách dự án"
          >
            <ArrowLeft className="w-4 h-4 text-indigo-400" />
          </button>
        )}

        <div className="min-w-0">
          {/* Breadcrumb Navigation */}
          <nav className="flex items-center gap-1.5 text-xs text-slate-400 mb-0.5 min-w-0">
            {breadcrumbItems.map((item, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />}
                {item.path && idx < breadcrumbItems.length - 1 ? (
                  <Link
                    to={item.path}
                    className="hover:text-indigo-400 transition-colors truncate max-w-[150px]"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <span className="text-slate-300 font-medium truncate max-w-[260px]" title={item.label}>
                    {item.label}
                  </span>
                )}
              </React.Fragment>
            ))}
          </nav>

          <h1 className="text-base font-bold text-white tracking-tight truncate max-w-xl" title={pageTitle}>
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Right: Uniform Height Status Badges & Action Buttons (All h-9) */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end">
        {/* TTS Microservice Status Chip */}
        <div
          title={
            ttsStatus?.online
              ? `TTS Microservice đang chạy tại cổng :${ttsStatus.port} (${ttsStatus.gpu?.device_name || 'GPU'})`
              : 'TTS Microservice đang tắt. Bấm để bật.'
          }
          onClick={!ttsStatus?.online && !startTtsMutation.isPending ? handleStartTTS : undefined}
          className={`h-9 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 rounded-xl text-xs font-semibold border transition-all ${
            ttsStatus?.online
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
              : 'bg-studio-950 text-slate-400 border-studio-800 hover:border-slate-700 cursor-pointer'
          }`}
        >
          <Volume2 className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">
            {startTtsMutation.isPending ? '...' : 'TTS'}
          </span>
          <span className="hidden sm:inline">
            {ttsStatus?.online
              ? 'TTS Sẵn sàng'
              : startTtsMutation.isPending
              ? 'Đang bật TTS...'
              : 'Bật TTS'}
          </span>
          {ttsStatus?.online && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </div>

        {/* Root Directory Badge */}
        <div
          title={`Thư mục dự án: ${systemStatus?.projectsRootDir || 'D:/YouTube_Projects'}`}
          className="h-9 hidden md:flex items-center gap-2 px-3 rounded-xl bg-studio-950 border border-studio-800 text-xs text-slate-400 font-mono max-w-[180px] truncate"
        >
          <Folder className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">{systemStatus?.projectsRootDir || 'D:/YouTube_Projects'}</span>
        </div>

        {/* AI Model Badge */}
        <div
          title="Mô hình AI mặc định"
          className="h-9 hidden lg:flex items-center gap-2 px-3 rounded-xl bg-studio-950 border border-studio-800 text-xs text-indigo-400 font-mono"
        >
          <Cpu className="w-4 h-4 shrink-0 text-indigo-400" />
          <span>{systemStatus?.currentModel?.replace('gemini-', '') || '3.5-flash'}</span>
        </div>

        {/* Theme Toggle Button */}
        <button
          onClick={toggleTheme}
          title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện Antigravity (tối)'}
          className="h-9 w-9 flex items-center justify-center rounded-xl bg-studio-950 hover:bg-studio-800 text-slate-300 hover:text-white border border-studio-800 transition-colors shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-400" />}
        </button>

        {/* Settings Modal Button */}
        <button
          onClick={() => setIsSettingsOpen(true)}
          title="Cài đặt hệ thống"
          className="h-9 w-9 flex items-center justify-center rounded-xl bg-studio-950 hover:bg-studio-800 text-slate-300 hover:text-white border border-studio-800 transition-colors shrink-0"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};

export default FullHeader;
