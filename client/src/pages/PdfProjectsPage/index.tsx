import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Plus,
  FolderOpen,
  Trash2,
  ArrowRight,
  FileText,
  Music,
  X,
} from 'lucide-react';
import {
  getPdfProjects,
  createPdfProject,
  deletePdfProject,
  browsePdfFile,
  browsePdfOutputFolder,
  openFolderInExplorer,
  IPdfProject,
} from '../../lib/service/api.js';

export const PdfProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<IPdfProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Create form
  const [title, setTitle] = useState('');
  const [pdfPath, setPdfPath] = useState('');
  const [customFolderPath, setCustomFolderPath] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchProjects = async () => {
    try {
      setIsLoading(true);
      const res = await getPdfProjects();
      setProjects(res.data);
    } catch (err) {
      console.error('Failed to load PDF projects:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchProjects();
  }, []);

  const handleBrowsePdf = async () => {
    try {
      const res = await browsePdfFile();
      if (res.data.filePath) {
        setPdfPath(res.data.filePath);
        if (!title.trim()) {
          const base = res.data.filePath.split(/[\\/]/).pop()?.replace(/\.pdf$/i, '') || '';
          setTitle(base);
        }
      }
    } catch (err: any) {
      setFormError(err?.response?.data?.error || 'Không mở được hộp thoại chọn PDF');
    }
  };

  const handleBrowseFolder = async () => {
    try {
      const res = await browsePdfOutputFolder();
      if (res.data.folderPath) {
        setCustomFolderPath(res.data.folderPath);
      }
    } catch (err: any) {
      setFormError(err?.response?.data?.error || 'Không mở được hộp thoại chọn thư mục');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !pdfPath.trim()) {
      setFormError('Vui lòng nhập tên dự án và chọn file PDF');
      return;
    }

    try {
      setIsCreating(true);
      setFormError(null);
      const res = await createPdfProject({
        title: title.trim(),
        pdfPath: pdfPath.trim(),
        customFolderPath: customFolderPath.trim() || undefined,
      });
      setIsModalOpen(false);
      setTitle('');
      setPdfPath('');
      setCustomFolderPath('');
      navigate(`/pdf-projects/${res.data._id}`);
    } catch (err: any) {
      setFormError(err?.response?.data?.error || err?.message || 'Lỗi tạo dự án PDF');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (project: IPdfProject) => {
    const ok = window.confirm(
      `Xóa dự án "${project.title}" khỏi danh sách? (File audio trên ổ đĩa vẫn được giữ nguyên)`
    );
    if (!ok) return;
    try {
      await deletePdfProject(project._id, false);
      setProjects((prev) => prev.filter((p) => p._id !== project._id));
    } catch (err: any) {
      alert(err?.response?.data?.error || 'Không thể xóa dự án');
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-indigo-400" />
            Dự Án Truyện PDF → Audio
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Lưu cấu hình làm sạch văn bản, danh sách header/footer, giọng đọc TTS và tiến độ export từng chương theo dự án.
          </p>
        </div>

        <button
          onClick={() => {
            setFormError(null);
            setIsModalOpen(true);
          }}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/20 shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Tạo Dự Án PDF Mới
        </button>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-400 py-12 text-center">Đang tải danh sách dự án PDF...</div>
      ) : projects.length === 0 ? (
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-indigo-400/70 mx-auto" />
          <div className="text-sm font-semibold text-white">Chưa có dự án PDF nào</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Tạo một dự án PDF để lưu cố định đường dẫn file truyện, bộ lọc xóa header/footer, giọng đọc TTS và ghép nhiều chương thành tập audio.
          </p>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Tạo dự án đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <div
              key={project._id}
              className="bg-studio-900 border border-studio-800 hover:border-indigo-500/40 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-white line-clamp-2">{project.title}</h3>
                  <button
                    onClick={() => handleDelete(project)}
                    title="Xóa dự án"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-[11px] text-slate-400 truncate" title={project.pdfPath}>
                  <FileText className="w-3.5 h-3.5 inline mr-1 text-slate-500" />
                  {project.pdfPath}
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {project.exportedCount || 0} chương đã export
                  </span>
                  <span className="text-[11px] px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 flex items-center gap-1">
                    <Music className="w-3 h-3" />
                    {project.mergedAudios?.length || 0} tập đã ghép
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-studio-800/80">
                <button
                  onClick={() => navigate(`/pdf-projects/${project._id}`)}
                  className="flex-1 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Mở dự án</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => openFolderInExplorer(project.folderPath)}
                  title="Mở thư mục dự án"
                  className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300 text-xs font-medium"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-studio-900 border border-studio-800 rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Tạo Dự Án PDF Mới</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">File PDF truyện</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={pdfPath}
                    onChange={(e) => setPdfPath(e.target.value)}
                    placeholder="C:\Users\...\truyen.pdf"
                    className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleBrowsePdf}
                    className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-indigo-300 font-semibold shrink-0"
                  >
                    Chọn PDF
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Tên dự án</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Vũ Động Càn Khôn"
                  className="w-full bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  Thư mục lưu dự án (để trống sẽ tự tạo trong thư mục Projects mặc định)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customFolderPath}
                    onChange={(e) => setCustomFolderPath(e.target.value)}
                    placeholder="Mặc định: <ProjectsRoot>\pdf-projects\<ten-du-an>"
                    className="flex-1 bg-studio-950 border border-studio-800 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleBrowseFolder}
                    className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-slate-200 font-medium shrink-0"
                  >
                    Chọn
                  </button>
                </div>
              </div>

              {formError && (
                <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-xs text-slate-300 font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {isCreating ? 'Đang tạo...' : 'Tạo & Mở Dự Án'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PdfProjectsPage;
