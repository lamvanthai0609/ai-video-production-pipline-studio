import React from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  FileCode2,
  Wrench,
  Sparkles,
  ArrowRight,
  Film,
  Plus,
  TrendingUp,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { useProjectsQuery } from '../../lib/hook/queries/index.js';
import { calculateCompletedSteps } from '../../components/TabPipelineTracker/pipelineUtils.js';

export const DashboardPage: React.FC = () => {
  const { data: projects = [], isLoading } = useProjectsQuery();

  const totalProjects = projects.length;
  const completedProjects = projects.filter((p) => {
    const { completed, total } = calculateCompletedSteps(p);
    return completed === total && total > 0;
  }).length;
  const inProgressProjects = totalProjects - completedProjects;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-200">
      {/* Welcome Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-900/60 via-studio-900 to-studio-900 border border-indigo-500/20 p-8 shadow-2xl">
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Video Production Pipeline Studio</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Bảng Điều Khiển Tổng Quan
          </h1>

          <p className="text-sm text-slate-300 leading-relaxed">
            Hệ thống sản xuất video YouTube tự động: từ kịch bản Gemini AI, giọng đọc tự nhiên
            VieNeu-TTS / Coqui, prompt ảnh phân cảnh đến render video FFmpeg siêu tốc.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/project"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/30 transition-all hover:scale-[1.02]"
            >
              <Layers className="w-4 h-4" />
              <span>Quản Lý Dự Án</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <Link
              to="/tool/video-by-image"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 text-xs font-medium border border-studio-700/80 transition-colors"
            >
              <Wrench className="w-4 h-4 text-sky-400" />
              <span>Công Cụ Tiện Ích</span>
            </Link>
          </div>
        </div>

        {/* Background glow decoration */}
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-gradient-to-l from-indigo-600/10 to-transparent pointer-events-none" />
      </div>

      {/* Quick Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs text-slate-400 font-medium">Tổng số dự án</span>
            <div className="text-2xl font-bold text-white font-mono">
              {isLoading ? '...' : totalProjects}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <Layers className="w-6 h-6" />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs text-slate-400 font-medium">Đang thực hiện</span>
            <div className="text-2xl font-bold text-amber-400 font-mono">
              {isLoading ? '...' : inProgressProjects}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs text-slate-400 font-medium">Đã hoàn thành</span>
            <div className="text-2xl font-bold text-emerald-400 font-mono">
              {isLoading ? '...' : completedProjects}
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Feature Navigation Cards */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider">
          Lối tắt chức năng nhanh
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Projects */}
          <Link
            to="/project"
            className="p-6 rounded-2xl bg-studio-900 border border-studio-800 hover:border-indigo-500/50 hover:shadow-xl transition-all group flex flex-col justify-between gap-6"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-white group-hover:text-indigo-400 transition-colors">
                Quản Lý Dự Án (/project)
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Tạo dự án mới, tùy biến quy trình theo loại (AI video người que, Audio video) và
                quản lý 7 bước sản xuất.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-400 group-hover:translate-x-1 transition-transform">
              <span>Xem danh sách</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </Link>

          {/* Prompts */}
          <Link
            to="/prompt"
            className="p-6 rounded-2xl bg-studio-900 border border-studio-800 hover:border-indigo-500/50 hover:shadow-xl transition-all group flex flex-col justify-between gap-6"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:scale-110 transition-transform">
                <FileCode2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-white group-hover:text-purple-400 transition-colors">
                Kho Prompt Mẫu (/prompt)
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Quản lý thư viện prompt kịch bản, prompt ảnh phân cảnh và prompt tùy biến cho Gemini
                AI.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-400 group-hover:translate-x-1 transition-transform">
              <span>Mở kho prompt</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </Link>

          {/* Tools */}
          <Link
            to="/tool/video-by-image"
            className="p-6 rounded-2xl bg-studio-900 border border-studio-800 hover:border-indigo-500/50 hover:shadow-xl transition-all group flex flex-col justify-between gap-6"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                <Wrench className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-white group-hover:text-sky-400 transition-colors">
                Công Cụ Tiện Ích (/tool)
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Ghép video từ ảnh thô, tạo audio nhanh với VieNeu-TTS và các tiện ích xử lý video độc
                lập.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-400 group-hover:translate-x-1 transition-transform">
              <span>Khám phá công cụ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
