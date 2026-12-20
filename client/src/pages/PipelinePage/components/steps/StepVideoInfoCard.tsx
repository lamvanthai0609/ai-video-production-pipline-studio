import React, { useState, useEffect } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Upload,
  Save,
  Copy,
  Check,
  Tag,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { IProjectStepConfig, IStep8VideoInfo } from '../../../../lib/interface/index.js';
import { getMediaStreamUrl } from '../../../../lib/service/api.js';
import {
  useUpdateVideoInfoMutation,
  useUploadThumbnailMutation,
} from '../../../../lib/hook/queries/index.js';

interface StepVideoInfoCardProps {
  projectId: string;
  stepNumber: number;
  stepConfig: IProjectStepConfig;
  videoInfo?: IStep8VideoInfo;
  onToggleVerify: () => void;
}

export const StepVideoInfoCard: React.FC<StepVideoInfoCardProps> = ({
  projectId,
  stepNumber,
  stepConfig,
  videoInfo,
  onToggleVerify,
}) => {
  const [videoTitle, setVideoTitle] = useState(videoInfo?.videoTitle || '');
  const [videoDescription, setVideoDescription] = useState(videoInfo?.videoDescription || '');
  const [tags, setTags] = useState(videoInfo?.tags || '');
  const [copiedField, setCopiedField] = useState<'title' | 'description' | 'tags' | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(true);

  const updateInfoMutation = useUpdateVideoInfoMutation();
  const uploadThumbMutation = useUploadThumbnailMutation();

  useEffect(() => {
    setVideoTitle(videoInfo?.videoTitle || '');
    setVideoDescription(videoInfo?.videoDescription || '');
    setTags(videoInfo?.tags || '');
  }, [projectId, videoInfo?.videoTitle, videoInfo?.videoDescription, videoInfo?.tags]);

  const completed = Boolean(videoInfo?.completed);
  const verifiedByUser = Boolean(videoInfo?.verifiedByUser);
  const thumbnailFileName = videoInfo?.thumbnailFileName || '';

  const handleCopy = (field: 'title' | 'description' | 'tags', value: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const handleSave = async () => {
    try {
      await updateInfoMutation.mutateAsync({
        projectId,
        data: { videoTitle, videoDescription, tags },
      });
      setSaveMessage('Đã lưu thông tin video!');
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi lưu thông tin video');
    }
  };

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadThumbMutation.mutateAsync({ projectId, file });
      setSaveMessage('Đã tải lên thumbnail!');
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi tải lên thumbnail');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-4 ${
        completed
          ? 'bg-studio-900 border-studio-800'
          : 'bg-studio-900/40 border-studio-800/60'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
          <input
            type="checkbox"
            checked={verifiedByUser}
            onChange={onToggleVerify}
            title="Đánh dấu xác nhận bước"
            className="mt-1 rounded text-indigo-600 focus:ring-0 focus:outline-none w-4 h-4 cursor-pointer shrink-0"
          />

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="text-xs font-bold text-indigo-400 whitespace-nowrap shrink-0">
                Bước {stepNumber}
              </span>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{stepConfig.name || 'Thông Tin Video'}</span>
              </h3>
              {completed ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap shrink-0">
                  Đã cập nhật
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400">
                  Chưa nhập thông tin
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {stepConfig.description ||
                'Quản lý tiêu đề, mô tả, tag và ảnh thumbnail cho video xuất bản.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
          {saveMessage && (
            <span className="text-xs text-emerald-400 font-medium">{saveMessage}</span>
          )}
          {isExpanded && (
            <button
              type="button"
              data-testid="video-info-save-btn"
              onClick={handleSave}
              disabled={updateInfoMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all disabled:opacity-50"
            >
              {updateInfoMutation.isPending ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Lưu Thông Tin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 text-xs font-semibold border border-studio-700/60 transition-colors"
          >
            <span>{isExpanded ? 'Thu gọn' : 'Mở rộng'}</span>
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Form Body */}
      {isExpanded && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 border-t border-studio-800/80">
        {/* Left: Title, Description, Tags */}
        <div className="lg:col-span-8 min-w-0 space-y-4">
          {/* Tiêu đề */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">Tiêu đề</label>
              <button
                type="button"
                onClick={() => handleCopy('title', videoTitle)}
                disabled={!videoTitle}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-indigo-400 disabled:opacity-40 transition-colors"
              >
                {copiedField === 'title' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-400">Đã copy</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              data-testid="video-info-title-input"
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder="Nhập tiêu đề video..."
              className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Mô tả */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">Mô tả</label>
              <button
                type="button"
                onClick={() => handleCopy('description', videoDescription)}
                disabled={!videoDescription}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-indigo-400 disabled:opacity-40 transition-colors"
              >
                {copiedField === 'description' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-400">Đã copy</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={4}
              data-testid="video-info-description-input"
              value={videoDescription}
              onChange={(e) => setVideoDescription(e.target.value)}
              placeholder="Nhập mô tả chi tiết cho video..."
              className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-y"
            />
          </div>

          {/* Tag */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-amber-400" />
                <span>Tag (cách nhau bằng dấu phẩy)</span>
              </label>
              <button
                type="button"
                onClick={() => handleCopy('tags', tags)}
                disabled={!tags}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-indigo-400 disabled:opacity-40 transition-colors"
              >
                {copiedField === 'tags' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-400">Đã copy</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              data-testid="video-info-tags-input"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Ví dụ: lịch sử, khoa học, người nguyên thủy, ..."
              className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Right: Thumb */}
        <div className="lg:col-span-4 min-w-0 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
              <span>Thumb (Thumbnail)</span>
            </label>
            <label className="text-[11px] text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer flex items-center gap-1">
              <Upload className="w-3 h-3" />
              <span>{thumbnailFileName ? 'Đổi ảnh' : 'Tải ảnh lên'}</span>
              <input
                type="file"
                data-testid="video-info-thumbnail-input"
                accept="image/*"
                onChange={handleThumbUpload}
                className="hidden"
              />
            </label>
          </div>

          {thumbnailFileName ? (
            <div data-testid="video-info-thumbnail-preview" className="relative rounded-xl overflow-hidden border border-studio-700 bg-studio-950 aspect-video group">
              <img
                src={getMediaStreamUrl(projectId, thumbnailFileName)}
                alt="Video Thumbnail"
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-0 inset-x-0 px-2.5 py-1.5 bg-black/70 text-[10px] font-mono text-slate-300 truncate">
                {thumbnailFileName}
              </div>
            </div>
          ) : (
            <label className="border-2 border-dashed border-studio-700 hover:border-indigo-500/80 rounded-xl aspect-video flex flex-col items-center justify-center gap-2 cursor-pointer bg-studio-950/40 transition-colors p-4 text-center">
              {uploadThumbMutation.isPending ? (
                <RefreshCw className="w-6 h-6 text-indigo-400 animate-spin" />
              ) : (
                <Upload className="w-6 h-6 text-slate-500" />
              )}
              <span className="text-xs text-slate-400">
                {uploadThumbMutation.isPending ? 'Đang tải lên...' : 'Bấm để chọn ảnh Thumbnail (16:9)'}
              </span>
              <input
                type="file"
                data-testid="video-info-thumbnail-input"
                accept="image/*"
                onChange={handleThumbUpload}
                className="hidden"
              />
            </label>
          )}
        </div>
      </div>
      )}
    </div>
  );
};
