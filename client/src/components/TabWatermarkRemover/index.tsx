import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAtom } from 'jotai';
import {
  Eraser,
  Upload,
  Folder,
  Layers,
  Sparkles,
  Eye,
  Play,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  CheckSquare,
  Square,
  Sliders,
  ShieldCheck,
  RefreshCw,
  Crosshair,
} from 'lucide-react';
import { activeProjectIdAtom } from '../../atoms/index.js';
import {
  IToolImageItem,
  WatermarkRemovalMode,
  WatermarkRemovalAlgorithm,
  IWatermarkCustomBox,
  IWatermarkPreviewResponse,
  IWatermarkBatchResponse,
} from '../../lib/interface/index.js';
import {
  useProjectsQuery,
  useToolProjectScenesQuery,
  useUploadToolImagesMutation,
  useScanFolderMutation,
  usePreviewWatermarkRemovalMutation,
  useDetectBatchWatermarkMutation,
  useBatchRemoveWatermarkMutation,
  useOpenToolsOutputFolderMutation,
} from '../../lib/hook/queries/index.js';

type SourceType = 'project' | 'upload' | 'folder';

const CUSTOM_PRESETS: Array<{ label: string; box: IWatermarkCustomBox }> = [
  { label: 'Góc dưới phải - Nhỏ (Gemini)', box: { x: 90, y: 86, width: 7, height: 10 } },
  { label: 'Góc dưới phải - Vừa (Flow AI)', box: { x: 87, y: 84, width: 10, height: 12 } },
  { label: 'Góc dưới phải - To', box: { x: 82, y: 78, width: 15, height: 18 } },
];

interface TabWatermarkRemoverProps {
  embedded?: boolean;
  embeddedProjectId?: string;
  onBatchCompleted?: () => void;
}

export const TabWatermarkRemover = ({
  embedded = false,
  embeddedProjectId,
  onBatchCompleted,
}: TabWatermarkRemoverProps = {}) => {
  // 1. useRef
  const fileInputRef = useRef<HTMLInputElement>(null);
  const originalOverlayRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ xPct: number; yPct: number } | null>(null);

  // 2. useState
  const [searchParams] = useSearchParams();
  const [globalActiveProjectId] = useAtom(activeProjectIdAtom);
  const initialProjectId =
    embeddedProjectId || searchParams.get('projectId') || globalActiveProjectId || '';

  const [sourceType, setSourceType] = useState<SourceType>(
    embedded && embeddedProjectId ? 'project' : initialProjectId ? 'project' : 'upload'
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId);
  const [folderPathInput, setFolderPathInput] = useState<string>('');
  const [localImages, setLocalImages] = useState<IToolImageItem[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [activeImagePath, setActiveImagePath] = useState<string>('');

  const [mode, setMode] = useState<WatermarkRemovalMode>('auto');
  const [algorithm, setAlgorithm] = useState<WatermarkRemovalAlgorithm>('auto');
  const [paddingPx, setPaddingPx] = useState<number>(4);
  const [grainStrengthPercent, setGrainStrengthPercent] = useState<number>(75);
  const [customBox, setCustomBox] = useState<IWatermarkCustomBox>({
    x: 87,
    y: 84,
    width: 10,
    height: 12,
  });

  const [zoomCorner, setZoomCorner] = useState<boolean>(false);
  const [isDrawingBox, setIsDrawingBox] = useState<boolean>(false);
  const [cacheBuster, setCacheBuster] = useState<number>(() => Date.now());
  const [previewResult, setPreviewResult] = useState<IWatermarkPreviewResponse | null>(null);
  const [batchResult, setBatchResult] = useState<IWatermarkBatchResponse | null>(null);
  const [consensusNotice, setConsensusNotice] = useState<{
    detected: boolean;
    message: string;
    confidence?: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [outputMode, setOutputMode] = useState<'output-folder' | 'overwrite-project'>(
    embedded && embeddedProjectId ? 'overwrite-project' : 'output-folder'
  );
  const [createBackup, setCreateBackup] = useState<boolean>(true);

  // 3. external/custom hook calls
  const { data: projects = [], isLoading: isLoadingProjects } = useProjectsQuery();
  const {
    data: projectScenesData,
    isLoading: isLoadingScenes,
    refetch: refetchProjectScenes,
  } = useToolProjectScenesQuery(sourceType === 'project' ? selectedProjectId : null);

  const uploadMutation = useUploadToolImagesMutation();
  const scanFolderMutation = useScanFolderMutation();
  const previewMutation = usePreviewWatermarkRemovalMutation();
  const detectBatchMutation = useDetectBatchWatermarkMutation();
  const batchMutation = useBatchRemoveWatermarkMutation();
  const openOutputFolderMutation = useOpenToolsOutputFolderMutation();

  // 4. useMemo
  const images = useMemo<IToolImageItem[]>(() => {
    if (sourceType === 'project') {
      return projectScenesData?.images ?? [];
    }
    return localImages;
  }, [sourceType, projectScenesData, localImages]);

  const activeImage = useMemo<IToolImageItem | undefined>(() => {
    return images.find((img) => img.filePath === activeImagePath) || images[0];
  }, [images, activeImagePath]);

  const selectedPathSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);

  const isBusy =
    uploadMutation.isPending ||
    scanFolderMutation.isPending ||
    previewMutation.isPending ||
    detectBatchMutation.isPending ||
    batchMutation.isPending;

  // 5. useCallback
  const handleRunPreview = useCallback(
    async (targetPath?: string) => {
      const filePath = targetPath || activeImage?.filePath;
      if (!filePath) return;

      setErrorMessage(null);
      try {
        const contextFilePaths =
          mode !== 'custom' && images.length >= 3 ? images.map((i) => i.filePath) : undefined;
        const res = await previewMutation.mutateAsync({
          filePath,
          mode,
          algorithm,
          customBox: mode === 'custom' ? customBox : undefined,
          paddingPx,
          grainStrength: grainStrengthPercent / 100,
          contextFilePaths,
        });
        setPreviewResult(res);
        setCacheBuster(Date.now());
      } catch (err: any) {
        setErrorMessage(err?.response?.data?.error || err?.message || 'Lỗi khi xem trước xóa logo');
      }
    },
    [
      activeImage?.filePath,
      images,
      mode,
      algorithm,
      customBox,
      paddingPx,
      grainStrengthPercent,
      previewMutation,
    ]
  );

  const handleUploadFiles = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;

      setErrorMessage(null);
      setBatchResult(null);
      try {
        const res = await uploadMutation.mutateAsync(files);
        setSourceType('upload');
        setOutputMode('output-folder');
        setLocalImages(res.images);
        const paths = res.images.map((i) => i.filePath);
        setSelectedPaths(paths);
        if (paths[0]) {
          setActiveImagePath(paths[0]);
          setPreviewResult(null);
        }
      } catch (err: any) {
        setErrorMessage(err?.response?.data?.error || err?.message || 'Lỗi tải ảnh lên');
      } finally {
        e.target.value = '';
      }
    },
    [uploadMutation]
  );

  const handleScanFolder = useCallback(async () => {
    if (!folderPathInput.trim()) {
      setErrorMessage('Vui lòng nhập đường dẫn thư mục chứa ảnh trên máy');
      return;
    }

    setErrorMessage(null);
    setBatchResult(null);
    try {
      const res = await scanFolderMutation.mutateAsync(folderPathInput.trim());
      setSourceType('folder');
      setOutputMode('output-folder');
      setLocalImages(res.images);
      const paths = res.images.map((i) => i.filePath);
      setSelectedPaths(paths);
      if (paths[0]) {
        setActiveImagePath(paths[0]);
        setPreviewResult(null);
      }
    } catch (err: any) {
      setErrorMessage(err?.response?.data?.error || err?.message || 'Không thể quét thư mục');
    }
  }, [folderPathInput, scanFolderMutation]);

  const handleDetectBatchConsensus = useCallback(async () => {
    const targetPaths = selectedPaths.length >= 3 ? selectedPaths : images.map((i) => i.filePath);
    if (targetPaths.length < 3) {
      setErrorMessage('Cần ít nhất 3 ảnh cùng kích thước để tự dò vị trí đồng thuận theo lô');
      return;
    }

    setErrorMessage(null);
    setConsensusNotice(null);

    try {
      const detectMode = mode === 'custom' ? 'auto' : mode;
      const res = await detectBatchMutation.mutateAsync({
        filePaths: targetPaths,
        mode: detectMode,
        algorithm,
        paddingPx,
      });

      setConsensusNotice({
        detected: res.detected,
        message: res.message,
        confidence: res.region?.confidence,
      });

      if (res.detected && res.boxPercent) {
        if (res.hasExactAlphaMap) {
          // Keep semi-transparent mode so Exact Alpha Map Reverse Blending stays active
          const nextMode: WatermarkRemovalMode = mode === 'custom' ? 'auto' : mode;
          setMode(nextMode);
          setCustomBox(res.boxPercent);

          if (activeImage?.filePath) {
            const previewRes = await previewMutation.mutateAsync({
              filePath: activeImage.filePath,
              mode: nextMode,
              algorithm,
              paddingPx,
              grainStrength: grainStrengthPercent / 100,
              contextFilePaths: targetPaths,
            });
            setPreviewResult(previewRes);
            setCacheBuster(Date.now());
          }
        } else {
          // Opaque badge (e.g. Flow AI): lock exact custom bounding box
          setMode('custom');
          setCustomBox(res.boxPercent);
          setPaddingPx(0);

          if (activeImage?.filePath) {
            const previewRes = await previewMutation.mutateAsync({
              filePath: activeImage.filePath,
              mode: 'custom',
              algorithm,
              customBox: res.boxPercent,
              paddingPx: 0,
              grainStrength: grainStrengthPercent / 100,
            });
            setPreviewResult(previewRes);
            setCacheBuster(Date.now());
          }
        }
      }
    } catch (err: any) {
      setErrorMessage(
        err?.response?.data?.error || err?.message || 'Lỗi khi tự dò vị trí logo từ cả bộ ảnh'
      );
    }
  }, [
    selectedPaths,
    images,
    mode,
    algorithm,
    paddingPx,
    grainStrengthPercent,
    activeImage?.filePath,
    detectBatchMutation,
    previewMutation,
  ]);

  const handleToggleSelectAll = useCallback(() => {
    if (selectedPaths.length === images.length) {
      setSelectedPaths([]);
    } else {
      setSelectedPaths(images.map((i) => i.filePath));
    }
  }, [images, selectedPaths.length]);

  const handleTogglePath = useCallback((filePath: string) => {
    setSelectedPaths((prev) =>
      prev.includes(filePath) ? prev.filter((p) => p !== filePath) : [...prev, filePath]
    );
  }, []);

  const handleBatchProcess = useCallback(async () => {
    if (selectedPaths.length === 0) {
      setErrorMessage('Vui lòng chọn ít nhất 1 ảnh để xóa logo');
      return;
    }

    setErrorMessage(null);
    setBatchResult(null);

    try {
      const resolvedOutputMode =
        sourceType === 'project' && outputMode === 'overwrite-project'
          ? 'overwrite-project'
          : 'output-folder';

      const res = await batchMutation.mutateAsync({
        filePaths: selectedPaths,
        projectId: sourceType === 'project' ? selectedProjectId : undefined,
        outputMode: resolvedOutputMode,
        createBackup,
        mode,
        algorithm,
        customBox: mode === 'custom' ? customBox : undefined,
        paddingPx,
        grainStrength: grainStrengthPercent / 100,
      });

      setBatchResult(res);
      setCacheBuster(Date.now());
      if (resolvedOutputMode === 'overwrite-project') {
        await refetchProjectScenes();
        onBatchCompleted?.();
      }
    } catch (err: any) {
      setErrorMessage(err?.response?.data?.error || err?.message || 'Lỗi xử lý hàng loạt');
    }
  }, [
    selectedPaths,
    sourceType,
    outputMode,
    selectedProjectId,
    createBackup,
    mode,
    algorithm,
    customBox,
    paddingPx,
    grainStrengthPercent,
    batchMutation,
    refetchProjectScenes,
    onBatchCompleted,
  ]);

  const getPointerPct = useCallback((clientX: number, clientY: number) => {
    const el = originalOverlayRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { xPct, yPct };
  }, []);

  const handleOverlayPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (mode !== 'custom' || zoomCorner) return;
      const pt = getPointerPct(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartRef.current = pt;
      setIsDrawingBox(true);
      setCustomBox({ x: pt.xPct, y: pt.yPct, width: 1, height: 1 });
    },
    [mode, zoomCorner, getPointerPct]
  );

  const handleOverlayPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDrawingBox || !dragStartRef.current) return;
      const pt = getPointerPct(e.clientX, e.clientY);
      if (!pt) return;
      const x = Math.min(dragStartRef.current.xPct, pt.xPct);
      const y = Math.min(dragStartRef.current.yPct, pt.yPct);
      const width = Math.max(1, Math.abs(pt.xPct - dragStartRef.current.xPct));
      const height = Math.max(1, Math.abs(pt.yPct - dragStartRef.current.yPct));
      setCustomBox({
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        width: Number(width.toFixed(1)),
        height: Number(height.toFixed(1)),
      });
    },
    [isDrawingBox, getPointerPct]
  );

  const handleOverlayPointerUp = useCallback(() => {
    if (!isDrawingBox) return;
    setIsDrawingBox(false);
    dragStartRef.current = null;
  }, [isDrawingBox]);

  // 6. useEffect
  useEffect(() => {
    if (embedded && embeddedProjectId) {
      setSourceType('project');
      setSelectedProjectId(embeddedProjectId);
      setOutputMode('overwrite-project');
    }
  }, [embedded, embeddedProjectId]);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0]._id);
    }
  }, [projects, selectedProjectId]);

  useEffect(() => {
    if (sourceType === 'project' && projectScenesData?.images) {
      const paths = projectScenesData.images.map((i) => i.filePath);
      setSelectedPaths(paths);
      setActiveImagePath(paths[0] || '');
      setPreviewResult(null);
      setBatchResult(null);
    }
  }, [sourceType, projectScenesData]);

  useEffect(() => {
    if (mode === 'custom' && zoomCorner) {
      setZoomCorner(false);
    }
  }, [mode, zoomCorner]);

  // 7. UI return
  const detectedRegion = previewResult?.region;
  const detectedRegionPct = detectedRegion
    ? {
        x: (detectedRegion.x / Math.max(1, detectedRegion.imageWidth)) * 100,
        y: (detectedRegion.y / Math.max(1, detectedRegion.imageHeight)) * 100,
        width: (detectedRegion.width / Math.max(1, detectedRegion.imageWidth)) * 100,
        height: (detectedRegion.height / Math.max(1, detectedRegion.imageHeight)) * 100,
      }
    : null;

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-in fade-in duration-200">
      {/* Header Banner */}
      {!embedded && (
        <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Eraser className="w-5 h-5 text-indigo-400" />
              <span>Xóa Logo AI (Google Gemini &amp; Google Flow)</span>
            </h2>
            <p className="text-xs text-slate-400">
              Tự động nhận diện ngôi sao bán trong suốt (Gemini) hoặc badge chữ{' '}
              <code className="text-indigo-300 font-mono">AI</code> (Google Flow) ở góc dưới phải, hỗ trợ kéo chọn vùng tùy chỉnh và xử lý hàng loạt.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              Node.js Native (Sharp + FFmpeg)
            </span>
          </div>
        </div>
      )}

      {/* Main Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Source & Settings */}
        <div className="lg:col-span-4 min-w-0 space-y-5">
          {/* Step 1: Image Source */}
          <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-4 min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              <span>1. Nguồn ảnh đầu vào</span>
            </h3>

            {!embedded && (
              <div className="grid grid-cols-3 gap-1.5 bg-studio-950 p-1 rounded-xl border border-studio-800">
                <button
                  type="button"
                  onClick={() => setSourceType('project')}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    sourceType === 'project'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Từ Dự Án
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceType('upload');
                    setOutputMode('output-folder');
                  }}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    sourceType === 'upload'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tải Ảnh Lên
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceType('folder');
                    setOutputMode('output-folder');
                  }}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    sourceType === 'folder'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Thư Mục
                </button>
              </div>
            )}

            {sourceType === 'project' && embedded && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-studio-950 border border-studio-800 min-w-0">
                <span className="text-xs text-slate-300 truncate">
                  Folder <code className="text-indigo-300 font-mono">scenes/</code> dự án hiện tại
                </span>
                <button
                  type="button"
                  onClick={() => refetchProjectScenes()}
                  disabled={isLoadingScenes}
                  title="Làm mới danh sách ảnh"
                  className="p-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-slate-300 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingScenes ? 'animate-spin' : ''}`} />
                </button>
              </div>
            )}

            {sourceType === 'project' && !embedded && (
              <div className="space-y-2.5 min-w-0">
                <label className="text-xs text-slate-400 block">Chọn dự án (quét folder scenes/):</label>
                <div className="flex items-center gap-2 min-w-0">
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    disabled={isLoadingProjects}
                    title={projects.find((p) => p._id === selectedProjectId)?.title}
                    className="flex-1 min-w-0 w-full max-w-full truncate px-3 py-2 rounded-xl bg-studio-950 border border-studio-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    {projects.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.title} ({p.slug})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => refetchProjectScenes()}
                    disabled={isLoadingScenes}
                    title="Làm mới danh sách ảnh"
                    className="p-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300 shrink-0"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoadingScenes ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            )}

            {sourceType === 'upload' && (
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleUploadFiles}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadMutation.isPending}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-indigo-500/40 bg-indigo-500/5 hover:bg-indigo-500/10 text-xs font-semibold text-indigo-300 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadMutation.isPending ? 'Đang tải ảnh...' : 'Chọn nhiều ảnh từ máy tính'}
                  </span>
                </button>
              </div>
            )}

            {sourceType === 'folder' && (
              <div className="space-y-2">
                <label className="text-xs text-slate-400 block">Đường dẫn thư mục ảnh trên máy:</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={folderPathInput}
                    onChange={(e) => setFolderPathInput(e.target.value)}
                    placeholder="Ví dụ: D:\AI_Projects\demo\scenes"
                    className="flex-1 px-3 py-2 rounded-xl bg-studio-950 border border-studio-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleScanFolder}
                    disabled={scanFolderMutation.isPending}
                    className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shrink-0 flex items-center gap-1.5"
                  >
                    <Folder className="w-3.5 h-3.5" />
                    <span>Quét</span>
                  </button>
                </div>
              </div>
            )}

            {/* Image list counter & select all */}
            <div className="pt-2 border-t border-studio-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Tìm thấy <strong className="text-white">{images.length}</strong> ảnh (đã chọn{' '}
                  <strong className="text-indigo-400">{selectedPaths.length}</strong>)
                </span>
                {images.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1"
                  >
                    {selectedPaths.length === images.length ? (
                      <>
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>Bỏ chọn tất cả</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>Chọn tất cả</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {images.length > 0 && (
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {images.map((img) => {
                    const isChecked = selectedPathSet.has(img.filePath);
                    const isActive = activeImage?.filePath === img.filePath;
                    return (
                      <div
                        key={img.filePath}
                        onClick={() => {
                          setActiveImagePath(img.filePath);
                          setPreviewResult(null);
                        }}
                        className={`flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition-all ${
                          isActive
                            ? 'bg-indigo-600/15 border-indigo-500/40'
                            : 'bg-studio-950/70 border-studio-800 hover:border-studio-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            e.stopPropagation();
                            handleTogglePath(img.filePath);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded text-indigo-600 focus:ring-0 cursor-pointer"
                        />
                        <img
                          src={`${img.previewUrl}&t=${cacheBuster}`}
                          alt={img.fileName}
                          className="w-10 h-7 object-cover rounded border border-studio-700 shrink-0"
                        />
                        <span className="text-xs text-slate-200 truncate flex-1 font-mono" title={img.fileName}>
                          {img.originalName || img.fileName}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Algorithm Settings */}
          <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400" />
              <span>2. Chế độ &amp; Thuật toán xóa</span>
            </h3>

            <div className="space-y-3">
              {images.length >= 2 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleDetectBatchConsensus}
                    disabled={isBusy}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <Crosshair className="w-4 h-4 shrink-0" />
                    <span>
                      {detectBatchMutation.isPending
                        ? 'Đang phân tích mẫu cả bộ ảnh...'
                        : `Tự dò & khóa vị trí từ cả bộ ảnh (${images.length} ảnh)`}
                    </span>
                  </button>

                  {consensusNotice && (
                    <div
                      className={`p-2.5 rounded-xl border text-[11px] leading-relaxed ${
                        consensusNotice.detected
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      }`}
                    >
                      <div className="font-semibold">
                        {consensusNotice.detected
                          ? `Đã khóa tự động từ bộ ảnh${
                              typeof consensusNotice.confidence === 'number'
                                ? ` (độ tin cậy ${Math.round(consensusNotice.confidence * 100)}%)`
                                : ''
                            }`
                          : 'Chưa khóa được tự động'}
                      </div>
                      <div>{consensusNotice.message}</div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="text-xs text-slate-400 block mb-1">Loại logo cần xóa:</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as WatermarkRemovalMode)}
                  className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-studio-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="auto">Tự động nhận diện (Gemini + Flow AI)</option>
                  <option value="gemini-sparkle">Logo Gemini (Ngôi sao 4 cánh bán trong suốt)</option>
                  <option value="flow-ai">Logo Google Flow (Badge chữ AI)</option>
                  <option value="custom">Vùng tùy chỉnh (Kéo chọn trên ảnh)</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Thuật toán xử lý:</label>
                <select
                  value={algorithm}
                  onChange={(e) => setAlgorithm(e.target.value as WatermarkRemovalAlgorithm)}
                  className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-studio-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="auto">Tự động (Exact Alpha cho Gemini / Smart Inpaint cho Flow AI)</option>
                  <option value="reverse-alpha">Reverse Alpha (Giữ vân nền gốc - cho Gemini)</option>
                  <option value="smart-inpaint">Smart Inpaint + Grain (Flow AI / Logo to)</option>
                  <option value="ffmpeg-delogo">FFmpeg Delogo (Nội suy nhanh)</option>
                </select>
              </div>

              {mode === 'custom' && (
                <div className="p-3 rounded-xl bg-studio-950 border border-studio-800 space-y-2">
                  <div className="text-[11px] font-semibold text-amber-400">
                    Kéo chuột trực tiếp trên ảnh gốc bên phải hoặc chọn preset:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CUSTOM_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setCustomBox(preset.box)}
                        className="px-2 py-1 rounded-lg bg-studio-800 hover:bg-studio-700 text-[11px] text-slate-200 transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Box: x={customBox.x}%, y={customBox.y}%, w={customBox.width}%, h={customBox.height}%
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Mở rộng viền vùng xóa (Padding):</span>
                  <span className="text-indigo-400 font-mono">{paddingPx} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  step={1}
                  value={paddingPx}
                  onChange={(e) => setPaddingPx(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Độ khớp vân giấy / nhiễu nền (Grain):</span>
                  <span className="text-indigo-400 font-mono">{grainStrengthPercent}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={grainStrengthPercent}
                  onChange={(e) => setGrainStrengthPercent(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Step 3: Batch Output */}
          <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span>3. Xuất kết quả hàng loạt</span>
            </h3>

            <div className="space-y-2 text-xs">
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-studio-950 border border-studio-800 cursor-pointer">
                <input
                  type="radio"
                  name="wmOutputMode"
                  checked={outputMode === 'output-folder'}
                  onChange={() => setOutputMode('output-folder')}
                  className="mt-0.5 text-indigo-600"
                />
                <div>
                  <div className="font-semibold text-white">Lưu ra thư mục Output riêng</div>
                  <div className="text-[11px] text-slate-400">
                    An toàn, giữ nguyên toàn bộ ảnh gốc trong máy/dự án.
                  </div>
                </div>
              </label>

              {sourceType === 'project' && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-studio-950 border border-studio-800 cursor-pointer">
                  <input
                    type="radio"
                    name="wmOutputMode"
                    checked={outputMode === 'overwrite-project'}
                    onChange={() => setOutputMode('overwrite-project')}
                    className="mt-0.5 text-indigo-600"
                  />
                  <div className="space-y-1.5 flex-1">
                    <div className="font-semibold text-white">
                      Ghi đè thẳng vào folder <code className="text-indigo-300">scenes/</code> của dự án
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Cập nhật trực tiếp ảnh dùng để ghép video của dự án.
                    </div>
                    {outputMode === 'overwrite-project' && (
                      <label className="flex items-center gap-2 pt-1 text-[11px] text-emerald-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createBackup}
                          onChange={(e) => setCreateBackup(e.target.checked)}
                          className="rounded text-emerald-600"
                        />
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Tự động sao lưu ảnh gốc vào scenes_backup/</span>
                      </label>
                    )}
                  </div>
                </label>
              )}
            </div>

            <button
              type="button"
              onClick={handleBatchProcess}
              disabled={isBusy || selectedPaths.length === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/25 transition-all disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>
                {batchMutation.isPending
                  ? 'Đang xóa logo hàng loạt...'
                  : `Xóa logo hàng loạt (${selectedPaths.length} ảnh)`}
              </span>
            </button>

            {batchResult && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Đã xóa logo: {batchResult.processedCount}
                    {batchResult.skippedCount > 0
                      ? ` | Bỏ qua (không lộ logo): ${batchResult.skippedCount}`
                      : ''}
                    {batchResult.failedCount > 0 ? ` | Lỗi: ${batchResult.failedCount}` : ''}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 break-all font-mono">
                  Output: {batchResult.outputFolder}
                </div>
                {batchResult.backupFolder && (
                  <div className="text-[11px] text-slate-400 break-all font-mono">
                    Backup: {batchResult.backupFolder}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => openOutputFolderMutation.mutate(batchResult.outputFolder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-white text-[11px] font-medium"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                  <span>Mở thư mục kết quả</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Interactive Before / After Preview */}
        <div className="lg:col-span-8 min-w-0 space-y-4">
          <div className="p-5 rounded-2xl bg-studio-900 border border-studio-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Eye className="w-4 h-4 text-indigo-400" />
                  <span>Xem trước Trước / Sau</span>
                </h3>
                {activeImage && (
                  <p className="text-[11px] text-slate-400 font-mono mt-0.5 truncate max-w-md">
                    {activeImage.originalName || activeImage.fileName}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoomCorner((z) => !z)}
                  disabled={mode === 'custom' || !activeImage}
                  title={mode === 'custom' ? 'Tắt zoom để kéo chọn vùng trên toàn ảnh' : 'Phóng to góc dưới bên phải'}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                    zoomCorner
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                      : 'bg-studio-800 border-studio-700 text-slate-300 hover:text-white'
                  } disabled:opacity-40`}
                >
                  {zoomCorner ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                  <span>{zoomCorner ? 'Xem toàn ảnh' : 'Zoom góc dưới phải (2.8x)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRunPreview()}
                  disabled={isBusy || !activeImage}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{previewMutation.isPending ? 'Đang xử lý...' : 'Xem trước kết quả'}</span>
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {previewResult?.skipped && (
              <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {previewResult.skipReason ||
                    'Không phát hiện logo ở ảnh này — giữ nguyên ảnh gốc để tránh làm hỏng chi tiết.'}
                </span>
              </div>
            )}

            {!activeImage ? (
              <div className="h-96 rounded-2xl border border-dashed border-studio-800 bg-studio-950/60 flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
                <Eraser className="w-8 h-8 text-slate-600" />
                <span>Chọn dự án, tải ảnh lên hoặc quét thư mục để bắt đầu xem trước.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Original Image Panel */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">Ảnh gốc (Trước)</span>
                    {mode === 'custom' && (
                      <span className="text-[11px] text-amber-400">Kéo chuột để khoanh vùng xóa</span>
                    )}
                  </div>

                  <div className="rounded-xl overflow-hidden bg-studio-950 border border-studio-800 flex items-center justify-center min-h-[260px]">
                    <div
                      ref={originalOverlayRef}
                      onPointerDown={handleOverlayPointerDown}
                      onPointerMove={handleOverlayPointerMove}
                      onPointerUp={handleOverlayPointerUp}
                      style={
                        zoomCorner
                          ? { transform: 'scale(2.8)', transformOrigin: 'bottom right' }
                          : undefined
                      }
                      className={`relative inline-block transition-transform duration-200 select-none ${
                        mode === 'custom' && !zoomCorner ? 'cursor-crosshair' : ''
                      }`}
                    >
                      <img
                        src={`${activeImage.previewUrl}&t=${cacheBuster}`}
                        alt="Ảnh gốc"
                        draggable={false}
                        className="max-h-[420px] w-auto block pointer-events-none"
                      />

                      {/* Custom draggable box */}
                      {mode === 'custom' && (
                        <div
                          style={{
                            left: `${customBox.x}%`,
                            top: `${customBox.y}%`,
                            width: `${customBox.width}%`,
                            height: `${customBox.height}%`,
                          }}
                          className="absolute border-2 border-rose-500 bg-rose-500/20 pointer-events-none"
                        />
                      )}

                      {/* Auto-detected box indicator */}
                      {mode !== 'custom' && detectedRegionPct && (
                        <div
                          style={{
                            left: `${detectedRegionPct.x}%`,
                            top: `${detectedRegionPct.y}%`,
                            width: `${detectedRegionPct.width}%`,
                            height: `${detectedRegionPct.height}%`,
                          }}
                          className="absolute border-2 border-dashed border-emerald-400 bg-emerald-400/15 pointer-events-none"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Cleaned Image Panel */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">Kết quả (Sau khi xóa logo)</span>
                    {previewResult && (
                      <span className="text-[11px] text-emerald-400 font-mono">
                        {previewResult.processingMs} ms
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl overflow-hidden bg-studio-950 border border-studio-800 flex items-center justify-center min-h-[260px]">
                    {previewResult ? (
                      <div
                        style={
                          zoomCorner
                            ? { transform: 'scale(2.8)', transformOrigin: 'bottom right' }
                            : undefined
                        }
                        className="relative inline-block transition-transform duration-200"
                      >
                        <img
                          src={`${previewResult.previewUrl}&t=${cacheBuster}`}
                          alt="Kết quả đã xóa logo"
                          className="max-h-[420px] w-auto block"
                        />
                      </div>
                    ) : (
                      <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                        <Sparkles className="w-6 h-6 mx-auto text-slate-600" />
                        <p>Bấm &ldquo;Xem trước kết quả&rdquo; để kiểm tra độ sạch trước khi chạy hàng loạt.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {detectedRegion && (
              <div className="p-3 rounded-xl bg-studio-950 border border-studio-800 flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
                <span>
                  Loại nhận diện:{' '}
                  <strong className="text-indigo-300 font-mono">{detectedRegion.detectedType}</strong>
                </span>
                <span>
                  Thuật toán áp dụng:{' '}
                  <strong className="text-emerald-400 font-mono">{detectedRegion.algorithmUsed}</strong>
                </span>
                <span>
                  Nguồn vùng:{' '}
                  <strong className="text-slate-200 font-mono">{detectedRegion.detectionSource}</strong>
                </span>
                <span className="font-mono text-slate-400">
                  Vùng: x={detectedRegion.x}, y={detectedRegion.y}, {detectedRegion.width}×{detectedRegion.height}px
                  ({detectedRegion.imageWidth}×{detectedRegion.imageHeight})
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
