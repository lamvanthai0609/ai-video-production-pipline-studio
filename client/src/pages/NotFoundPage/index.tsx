import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Home, Layers, ArrowLeft } from 'lucide-react';

interface NotFoundPageProps {
  message?: string;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  message = 'Trang bạn đang tìm kiếm không tồn tại hoặc đã bị xóa.',
}) => {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col items-center justify-center min-h-[75vh] px-4 text-center select-none animate-in fade-in duration-300">
      <div className="relative mb-6">
        <div className="w-24 h-24 rounded-3xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 shadow-xl shadow-rose-500/10">
          <AlertCircle className="w-12 h-12 stroke-[1.5]" />
        </div>
        <div className="absolute -top-2 -right-2 px-2.5 py-0.5 rounded-full bg-rose-500 text-white font-mono font-bold text-xs shadow-md">
          404
        </div>
      </div>

      <h1 className="text-2xl font-bold text-white mb-2 tracking-tight">
        Không Tìm Thấy Trang Hoặc Tài Nguyên
      </h1>
      <p className="text-sm text-slate-400 max-w-md mb-8 leading-relaxed">
        {message}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white border border-studio-700 font-medium text-xs transition-all shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại</span>
        </button>

        <button
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 hover:text-white border border-studio-700 font-medium text-xs transition-all shadow-sm"
        >
          <Home className="w-4 h-4 text-sky-400" />
          <span>Bảng Điều Khiển</span>
        </button>

        <button
          onClick={() => navigate('/project')}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-medium text-xs shadow-lg shadow-indigo-600/30 transition-all"
        >
          <Layers className="w-4 h-4" />
          <span>Danh Sách Dự Án</span>
        </button>
      </div>
    </div>
  );
};

export default NotFoundPage;
