import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Film,
  Upload,
  Folder,
  Music,
  Play,
  Trash2,
  ArrowUpDown,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  XCircle,
  Terminal,
  Download,
  FolderOpen,
  Copy,
  Check,
  Sparkles,
  Sliders,
  Clock,
  Scissors,
  Wrench,
  RefreshCw,
  Timer,
  ShieldCheck,
  Filter,
  CheckCheck,
  Image as ImageIcon,
  BadgeCheck,
  Eye,
  Move,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import {
  IToolImageItem,
  IToolAudioInfo,
  IToolBrandImage,
} from '../../lib/interface/index.js';
import { getProjectScenesForTool } from '../../lib/service/api.js';
import {
  useProjectsQuery,
  useUploadToolImagesMutation,
  useUploadToolAudioMutation,
  useUploadToolBrandImageMutation,
  useScanFolderMutation,
  useSaveToolVideoToProjectMutation,
  useOpenToolsOutputFolderMutation,
} from '../../lib/hook/queries/index.js';
import {
  extractSceneNumber,
  extractTimecodeFromFilename,
  parseDurationInputToSeconds,
  formatSecondsToMMSS,
  recalculateTimecodeTimeline,
} from './common.js';

interface ISavedBrandWatermarkConfig {
  brandImage: IToolBrandImage | null;
  watermarkEnabled: boolean;
  watermarkPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  watermarkScalePercent: number;
  watermarkOpacity: number;
  watermarkMargin: number;
  watermarkOffsetX: number;
  watermarkOffsetY: number;
}

const BRAND_WATERMARK_STORAGE_KEY = 'ai_video_studio_brand_watermark_v1';

function loadSavedBrandWatermarkConfig(): Partial<ISavedBrandWatermarkConfig> {
  try {
    const raw = localStorage.getItem(BRAND_WATERMARK_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<ISavedBrandWatermarkConfig>;
  } catch {
    return {};
  }
}

interface TabVideoToolsProps {
  initialAction?: string;
  embedded?: boolean;
  embeddedProjectId?: string;
  onSavedToProject?: () => void;
}

export const TabVideoTools: React.FC<TabVideoToolsProps> = ({
  initialAction = 'raw-slideshow',
  embedded = false,
  embeddedProjectId,
  onSavedToProject,
}) => {
  // 1. useRef
  const logsContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const brandImageInputRef = useRef<HTMLInputElement>(null);

  // 2. useState
  const [savedBrandConfig] = useState<Partial<ISavedBrandWatermarkConfig>>(() =>
    loadSavedBrandWatermarkConfig()
  );
  const [activeAction, setActiveAction] = useState<string>(initialAction);
  const [images, setImages] = useState<IToolImageItem[]>([]);
  const [durationMode, setDurationMode] = useState<'timecode' | 'fixed'>('timecode');
  const [videoDurationInput, setVideoDurationInput] = useState<string>('05:00');
  const [defaultDuration, setDefaultDuration] = useState<number>(4);
  const [resolution, setResolution] = useState<'1920x1080' | '1080x1920'>('1920x1080');
  const [fps, setFps] = useState<number>(30);
  const [outputFilename, setOutputFilename] = useState<string>(`slideshow_${Date.now()}.mp4`);
  const [filterView, setFilterView] = useState<'all' | 'duplicates' | 'errors' | 'valid'>('all');
  const [audio, setAudio] = useState<IToolAudioInfo | null>(null);
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [brandImage, setBrandImage] = useState<IToolBrandImage | null>(
    savedBrandConfig.brandImage ?? null
  );
  const [watermarkEnabled, setWatermarkEnabled] = useState<boolean>(
    savedBrandConfig.watermarkEnabled ?? true
  );
  const [watermarkPosition, setWatermarkPosition] = useState<
    'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  >(savedBrandConfig.watermarkPosition ?? 'bottom-right');
  const [watermarkScalePercent, setWatermarkScalePercent] = useState<number>(
    savedBrandConfig.watermarkScalePercent ?? 15
  );
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(
    savedBrandConfig.watermarkOpacity ?? 100
  );
  const [watermarkMargin, setWatermarkMargin] = useState<number>(
    savedBrandConfig.watermarkMargin ?? 24
  );
  const [watermarkOffsetX, setWatermarkOffsetX] = useState<number>(
    savedBrandConfig.watermarkOffsetX ?? 24
  );
  const [watermarkOffsetY, setWatermarkOffsetY] = useState<number>(
    savedBrandConfig.watermarkOffsetY ?? 40
  );
  const [previewSceneIndex, setPreviewSceneIndex] = useState<number>(0);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState<boolean>(false);
  const [importMode, setImportMode] = useState<'upload' | 'folder' | 'project'>(
    embeddedProjectId ? 'project' : 'upload'
  );
  const [folderPathInput, setFolderPathInput] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(embeddedProjectId || '');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderProgress, setRenderProgress] = useState<number>(0);
  const [renderLogs, setRenderLogs] = useState<string[]>([]);
  const [renderedResult, setRenderedResult] = useState<{
    outputPath: string;
    fileName: string;
    streamUrl: string;
  } | null>(null);
  const [copiedPath, setCopiedPath] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveTargetProjectId, setSaveTargetProjectId] = useState<string>(embeddedProjectId || '');

  // 3. TanStack Query Hooks
  const { data: projectsList = [] } = useProjectsQuery();
  const uploadImagesMutation = useUploadToolImagesMutation();
  const uploadAudioMutation = useUploadToolAudioMutation();
  const uploadBrandImageMutation = useUploadToolBrandImageMutation();
  const scanFolderMutation = useScanFolderMutation();
  const saveToProjectMutation = useSaveToolVideoToProjectMutation();
  const openOutputFolderMutation = useOpenToolsOutputFolderMutation();

  const isUploading = uploadImagesMutation.isPending;
  const isUploadingBrandImage = uploadBrandImageMutation.isPending;

  const activePreviewImage =
    images.length > 0 ? images[Math.min(previewSceneIndex, images.length - 1)] : null;

  useEffect(() => {
    try {
      const payload: ISavedBrandWatermarkConfig = {
        brandImage,
        watermarkEnabled,
        watermarkPosition,
        watermarkScalePercent,
        watermarkOpacity,
        watermarkMargin,
        watermarkOffsetX,
        watermarkOffsetY,
      };
      localStorage.setItem(BRAND_WATERMARK_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or serialization errors
    }
  }, [
    brandImage,
    watermarkEnabled,
    watermarkPosition,
    watermarkScalePercent,
    watermarkOpacity,
    watermarkMargin,
    watermarkOffsetX,
    watermarkOffsetY,
  ]);

  useEffect(() => {
    if (!embeddedProjectId) return;
    setImportMode('project');
    setSelectedProjectId(embeddedProjectId);
    setSaveTargetProjectId(embeddedProjectId);

    let cancelled = false;
    (async () => {
      try {
        setIsScanning(true);
        const res = await getProjectScenesForTool(embeddedProjectId);
        if (!cancelled && res.data.success) {
          setImages([]);
          if (res.data.audio) {
            setAudio(res.data.audio);
            setIncludeAudio(true);
            setVideoDurationInput(formatSecondsToMMSS(res.data.audio.durationSeconds));
          }
          processImportedImages(res.data.images, {
            replace: true,
            audioOverride: res.data.audio ?? null,
          });
        }
      } catch (err) {
        console.error('Auto-load project scenes error:', err);
      } finally {
        if (!cancelled) setIsScanning(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [embeddedProjectId]);

  // 4. useMemo
  // AUDIT ENGINE: Comprehensive quality check on every image in the list
  const auditAnalysis = useMemo(() => {
    const sceneCounts = new Map<string, number>();
    const sceneFirstSeen = new Map<string, number>();

    // Pass 1: count occurrences per scene number
    images.forEach((img, idx) => {
      const num = extractSceneNumber(img.originalName);
      if (num) {
        sceneCounts.set(num, (sceneCounts.get(num) || 0) + 1);
        if (!sceneFirstSeen.has(num)) {
          sceneFirstSeen.set(num, idx);
        }
      }
    });

    const details = new Map<
      string,
      {
        isDuplicate: boolean;
        duplicateTag?: string;
        isFormatError: boolean;
        formatErrorMsg?: string;
        isBroken: boolean;
        brokenMsg?: string;
        isTimeInverted: boolean;
        timeInvertedMsg?: string;
        hasAnyIssue: boolean;
      }
    >();

    let duplicateCount = 0;
    let errorCount = 0;
    let invertedCount = 0;
    let validCount = 0;
    const duplicateSceneNumbers = new Set<string>();

    // Pass 2: audit individual items
    images.forEach((img, idx) => {
      const key = img.id || `${idx}_${img.originalName}`;
      const num = extractSceneNumber(img.originalName);
      const tc = extractTimecodeFromFilename(img.originalName);

      let isDuplicate = false;
      let duplicateTag = '';
      let isFormatError = false;
      let formatErrorMsg = '';
      let isBroken = false;
      let brokenMsg = '';
      let isTimeInverted = false;
      let timeInvertedMsg = '';

      // Check duplicates
      if (num && (sceneCounts.get(num) || 0) > 1) {
        duplicateSceneNumbers.add(num);
        isDuplicate = true;
        duplicateCount++;
        const firstIdx = sceneFirstSeen.get(num);
        const isSecondary =
          img.originalName.includes('__1_') ||
          img.originalName.includes('(1)') ||
          img.originalName.includes('_1.') ||
          idx !== firstIdx;

        duplicateTag = isSecondary
          ? `Bản tải lặp của Phân cảnh #${num}`
          : `Trùng phân cảnh #${num} (${sceneCounts.get(num)} bản)`;
      }

      // Check format
      if (!tc && durationMode === 'timecode') {
        isFormatError = true;
        formatErrorMsg = 'Thiếu timecode [MMSS] trong tên file';
        errorCount++;
      }

      // Check broken / 0 byte
      if (typeof img.size === 'number' && img.size <= 0) {
        isBroken = true;
        brokenMsg = 'File ảnh rỗng (0 bytes)';
        errorCount++;
      }

      // Check timeline inversion
      if (
        idx > 0 &&
        typeof img.startSeconds === 'number' &&
        typeof images[idx - 1].startSeconds === 'number'
      ) {
        if (img.startSeconds < images[idx - 1].startSeconds!) {
          isTimeInverted = true;
          timeInvertedMsg = `Lệch thứ tự: ${img.startTimeStr} sớm hơn ảnh trước (${images[idx - 1].startTimeStr})`;
          invertedCount++;
        }
      }

      const hasAnyIssue = isDuplicate || isFormatError || isBroken || isTimeInverted;
      if (!hasAnyIssue) {
        validCount++;
      }

      details.set(key, {
        isDuplicate,
        duplicateTag,
        isFormatError,
        formatErrorMsg,
        isBroken,
        brokenMsg,
        isTimeInverted,
        timeInvertedMsg,
        hasAnyIssue,
      });
    });

    // Check sequence gaps (e.g. 001, 002, 004 -> missing 003)
    const detectedSceneNumbers = Array.from(sceneCounts.keys())
      .map((n) => parseInt(n, 10))
      .filter((n) => !isNaN(n))
      .sort((a, b) => a - b);

    const missingSceneNumbers: number[] = [];
    if (detectedSceneNumbers.length > 1) {
      const min = detectedSceneNumbers[0];
      const max = detectedSceneNumbers[detectedSceneNumbers.length - 1];
      const set = new Set(detectedSceneNumbers);
      for (let s = min; s <= max; s++) {
        if (!set.has(s)) {
          missingSceneNumbers.push(s);
        }
      }
    }

    return {
      details,
      duplicateCount,
      duplicateSceneNumbers: Array.from(duplicateSceneNumbers),
      errorCount,
      invertedCount,
      validCount,
      missingSceneNumbers,
      hasIssues: duplicateCount > 0 || errorCount > 0 || invertedCount > 0,
    };
  }, [images, durationMode]);

  // Filtered images list according to filterView
  const filteredImages = useMemo(() => {
    if (filterView === 'all') return images;
    return images.filter((img, idx) => {
      const key = img.id || `${idx}_${img.originalName}`;
      const audit = auditAnalysis.details.get(key);
      if (filterView === 'duplicates') return audit?.isDuplicate;
      if (filterView === 'errors')
        return audit?.isFormatError || audit?.isBroken || audit?.isTimeInverted;
      if (filterView === 'valid') return !audit?.hasAnyIssue;
      return true;
    });
  }, [images, filterView, auditAnalysis]);

  // Duration calculations
  const totalDurationSeconds = useMemo(
    () => images.reduce((acc, img) => acc + (img.duration || defaultDuration), 0),
    [images, defaultDuration]
  );

  // 5. useEffect
  // Auto-select initial project from query
  useEffect(() => {
    if (projectsList.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projectsList[0]._id);
      setSaveTargetProjectId(projectsList[0]._id);
    }
  }, [projectsList, selectedProjectId]);

  // Auto-scroll terminal logs (only inside log container, never scroll outer page)
  useEffect(() => {
    if (logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [renderLogs]);

  // 6. Handlers
  const handleDeduplicateScenes = () => {
    const map = new Map<string, IToolImageItem>();
    const nonSceneImages: IToolImageItem[] = [];

    for (const img of images) {
      const num = extractSceneNumber(img.originalName);
      if (!num) {
        nonSceneImages.push(img);
        continue;
      }
      if (!map.has(num)) {
        map.set(num, img);
      } else {
        const existing = map.get(num)!;
        const existingIsDup =
          existing.originalName.includes('__1_') || existing.originalName.includes('(1)');
        const currentIsDup =
          img.originalName.includes('__1_') || img.originalName.includes('(1)');
        if (existingIsDup && !currentIsDup) {
          map.set(num, img);
        }
      }
    }

    const cleanList = [...Array.from(map.values()), ...nonSceneImages];
    setImages(recalculateTimecodeTimeline(cleanList, videoDurationInput));
    setFilterView('all');
  };

  const handleRemoveErrorImages = () => {
    const cleanList = images.filter((img, idx) => {
      const key = img.id || `${idx}_${img.originalName}`;
      const audit = auditAnalysis.details.get(key);
      return !audit?.isBroken && !audit?.isFormatError;
    });
    setImages(recalculateTimecodeTimeline(cleanList, videoDurationInput));
    setFilterView('all');
  };

  const processImportedImages = (
    newImgs: IToolImageItem[],
    options?: { replace?: boolean; audioOverride?: IToolAudioInfo | null }
  ) => {
    const baseImages = options?.replace ? [] : images;
    const combined = [...baseImages, ...newImgs];
    const effectiveAudio = options?.audioOverride !== undefined ? options.audioOverride : audio;
    const hasTimecode = combined.some(
      (img) => extractTimecodeFromFilename(img.originalName) !== null
    );

    if (hasTimecode) {
      setDurationMode('timecode');

      let targetInput = videoDurationInput;
      if (effectiveAudio && effectiveAudio.durationSeconds > 0) {
        targetInput = formatSecondsToMMSS(effectiveAudio.durationSeconds);
        setVideoDurationInput(targetInput);
      } else {
        const maxStart = combined.reduce((max, img) => {
          const tc = extractTimecodeFromFilename(img.originalName);
          return tc && tc.startSeconds > max ? tc.startSeconds : max;
        }, 0);
        if (maxStart > 0 && (!videoDurationInput || videoDurationInput === '05:00')) {
          targetInput = formatSecondsToMMSS(maxStart + 10);
          setVideoDurationInput(targetInput);
        }
      }

      const calculated = recalculateTimecodeTimeline(combined, targetInput);
      setImages(calculated);
    } else {
      setImages(combined.map((img) => ({ ...img, duration: defaultDuration })));
    }
  };

  const handleUploadImages = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    try {
      const res = await uploadImagesMutation.mutateAsync(files);
      if (res.success) {
        setImages([]);
        processImportedImages(res.images, { replace: true });
      }
    } catch (err: any) {
      console.error('Lỗi upload ảnh:', err);
      const detail = err.response?.data?.error || err.message || 'Lỗi không xác định';
      alert(`Lỗi khi tải ảnh lên: ${detail}`);
    }
  };

  const handleScanFolder = async () => {
    if (!folderPathInput.trim()) return;
    try {
      setIsScanning(true);
      const res = await scanFolderMutation.mutateAsync(folderPathInput.trim());
      if (res.success) {
        setImages([]);
        processImportedImages(res.images);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi quét thư mục');
    } finally {
      setIsScanning(false);
    }
  };

  const handleLoadFromProject = async () => {
    if (!selectedProjectId) return;
    try {
      setIsScanning(true);
      const res = await getProjectScenesForTool(selectedProjectId);
      if (res.data.success) {
        setImages([]);
        if (res.data.audio) {
          setAudio(res.data.audio);
          setIncludeAudio(true);
          const durStr = formatSecondsToMMSS(res.data.audio.durationSeconds);
          setVideoDurationInput(durStr);
        }
        processImportedImages(res.data.images, {
          replace: true,
          audioOverride: res.data.audio ?? null,
        });
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi lấy ảnh từ dự án');
    } finally {
      setIsScanning(false);
    }
  };

  const handleUploadAudio = async (file: File) => {
    try {
      const res = await uploadAudioMutation.mutateAsync(file);
      if (res.success) {
        setAudio(res.audio);
        setIncludeAudio(true);
        const durStr = formatSecondsToMMSS(res.audio.durationSeconds);
        setVideoDurationInput(durStr);
        if (durationMode === 'timecode') {
          setImages((prev) => recalculateTimecodeTimeline(prev, durStr));
        }
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi tải file âm thanh');
    }
  };

  const handleUploadBrandImage = async (file: File) => {
    try {
      const res = await uploadBrandImageMutation.mutateAsync(file);
      if (res.success) {
        setBrandImage(res.brandImage);
        setWatermarkEnabled(true);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi tải ảnh thương hiệu');
    }
  };

  const handleRemoveBrandImage = () => {
    setBrandImage(null);
    if (brandImageInputRef.current) {
      brandImageInputRef.current.value = '';
    }
  };

  const handleVideoDurationInputChange = (newVal: string) => {
    setVideoDurationInput(newVal);
    if (durationMode === 'timecode') {
      setImages((prev) => recalculateTimecodeTimeline(prev, newVal));
    }
  };

  const handleSwitchDurationMode = (mode: 'timecode' | 'fixed') => {
    setDurationMode(mode);
    if (mode === 'timecode') {
      setImages((prev) => recalculateTimecodeTimeline(prev, videoDurationInput));
    } else {
      setImages((prev) => prev.map((img) => ({ ...img, duration: defaultDuration })));
    }
  };

  const handleApplyDurationToAll = (newDur: number) => {
    setDefaultDuration(newDur);
    setImages((prev) => prev.map((img) => ({ ...img, duration: newDur })));
  };

  const handleSetDurationFromAudio = () => {
    if (!audio || audio.durationSeconds <= 0) return;
    const durStr = formatSecondsToMMSS(audio.durationSeconds);
    setVideoDurationInput(durStr);
    if (durationMode === 'timecode') {
      setImages((prev) => recalculateTimecodeTimeline(prev, durStr));
    } else {
      const durPerImg = parseFloat((audio.durationSeconds / (images.length || 1)).toFixed(2));
      setDefaultDuration(durPerImg);
      setImages((prev) => prev.map((img) => ({ ...img, duration: durPerImg })));
    }
  };

  const handleSortNatural = () => {
    if (durationMode === 'timecode') {
      setImages((prev) => recalculateTimecodeTimeline(prev, videoDurationInput));
    } else {
      setImages((prev) =>
        [...prev].sort((a, b) =>
          a.originalName.localeCompare(b.originalName, undefined, {
            numeric: true,
            sensitivity: 'base',
          })
        )
      );
    }
  };

  const handleReverseList = () => {
    setImages((prev) => [...prev].reverse());
  };

  const handleDeleteImage = (index: number) => {
    const remaining = images.filter((_, i) => i !== index);
    if (durationMode === 'timecode') {
      setImages(recalculateTimecodeTimeline(remaining, videoDurationInput));
    } else {
      setImages(remaining);
    }
  };

  const handleUpdateImageDuration = (index: number, dur: number) => {
    setImages((prev) =>
      prev.map((img, i) => (i === index ? { ...img, duration: Math.max(0.2, dur) } : img))
    );
  };

  const handleMoveImage = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === images.length - 1)
    ) {
      return;
    }
    const newIdx = direction === 'up' ? index - 1 : index + 1;
    const newImages = [...images];
    const temp = newImages[index];
    newImages[index] = newImages[newIdx];
    newImages[newIdx] = temp;
    if (durationMode === 'timecode') {
      setImages(recalculateTimecodeTimeline(newImages, videoDurationInput));
    } else {
      setImages(newImages);
    }
  };

  const handleStartRender = async () => {
    if (images.length === 0 || isRendering) return;

    if (auditAnalysis.errorCount > 0) {
      const proceed = window.confirm(
        `Phát hiện ${auditAnalysis.errorCount} ảnh bị lỗi (file hỏng hoặc sai định dạng timecode). Bạn có muốn tiếp tục ghép video không?`
      );
      if (!proceed) return;
    }

    if (auditAnalysis.duplicateCount > 0) {
      const proceed = window.confirm(
        `Phát hiện ${auditAnalysis.duplicateCount} ảnh bị trùng số phân cảnh. Hệ thống đã tự động cân chỉnh tổng độ dài ${videoDurationInput}, bạn có muốn ghép video ngay không? (Khuyến nghị bấm "Lọc trùng tự động" trước khi render).`
      );
      if (!proceed) return;
    }

    setIsRendering(true);
    setRenderProgress(0);
    setRenderLogs([]);
    setRenderedResult(null);

    const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    const url = `${API_BASE_URL}/tools/render-slideshow`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          images: images.map((img) => ({
            filePath: img.filePath,
            duration: img.duration || defaultDuration,
          })),
          audioFilePath: includeAudio && audio ? audio.filePath : null,
          watermark:
            watermarkEnabled && brandImage
              ? {
                  filePath: brandImage.filePath,
                  position: watermarkPosition,
                  scalePercent: watermarkScalePercent,
                  margin: watermarkOffsetX,
                  offsetX: watermarkOffsetX,
                  offsetY: watermarkOffsetY,
                  opacity: watermarkOpacity / 100,
                }
              : null,
          resolution,
          fps,
          outputFilename: outputFilename.trim() || `slideshow_${Date.now()}.mp4`,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Yêu cầu render thất bại');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      if (!reader) throw new Error('ReadableStream không được trình duyệt hỗ trợ');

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
                setRenderLogs((prev) => [...prev, data.message]);
              } else if (data.type === 'start') {
                setRenderLogs((prev) => [...prev, `🚀 ${data.message}`]);
              } else if (data.type === 'progress') {
                setRenderProgress(data.percent || 0);
              } else if (data.type === 'complete') {
                setRenderProgress(100);
                setRenderLogs((prev) => [...prev, `✅ ${data.message}: ${data.fileName}`]);
                setRenderedResult({
                  outputPath: data.outputPath,
                  fileName: data.fileName,
                  streamUrl: `${API_BASE_URL}/tools/stream-file?filePath=${encodeURIComponent(
                    data.outputPath
                  )}&t=${Date.now()}`,
                });
              } else if (data.type === 'error') {
                setRenderLogs((prev) => [...prev, `❌ Lỗi: ${data.message}`]);
                alert(`Lỗi render: ${data.message}`);
              }
            } catch (pErr) {
              console.error('Parse SSE error:', pErr);
            }
          }
        }
      }
    } catch (err: any) {
      setRenderLogs((prev) => [...prev, `❌ Thất bại: ${err.message}`]);
      alert(err.message || 'Lỗi trong quá trình render video');
    } finally {
      setIsRendering(false);
    }
  };

  const handleCopyPath = () => {
    if (!renderedResult) return;
    navigator.clipboard.writeText(renderedResult.outputPath);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 2000);
  };

  const handleSaveToProject = async () => {
    if (!renderedResult || !saveTargetProjectId) return;
    try {
      const res = await saveToProjectMutation.mutateAsync({
        sourceVideoPath: renderedResult.outputPath,
        projectId: saveTargetProjectId,
      });
      if (res.success) {
        setSaveSuccessMsg(`Đã cập nhật video vào Bước 6 của dự án "${res.project.title}"!`);
        onSavedToProject?.();
        setTimeout(() => setSaveSuccessMsg(null), 5000);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi lưu video vào dự án');
    }
  };

  const lastImage = images.length > 0 ? images[images.length - 1] : null;

  return (
    <div className={embedded ? 'space-y-4' : 'max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-6'}>
      {/* Top Banner & Tool Tabs */}
      <div className={embedded ? 'bg-studio-950/60 border border-studio-800 rounded-xl p-4' : 'bg-studio-900 border border-studio-800 rounded-2xl p-5 shadow-xl'}>
        {!embedded && (
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-studio-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30 text-white shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Studio Tiện Ích Video</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  Toolbox Nhanh
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Các công cụ xử lý video nhanh độc lập, tự động phát hiện ảnh trùng lặp & kiểm định lỗi file.
              </p>
            </div>
          </div>

          {/* Sub-actions Selector Pills */}
          <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto p-1 bg-studio-950/80 rounded-xl border border-studio-800">
            <button
              onClick={() => setActiveAction('raw-slideshow')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 ${
                activeAction === 'raw-slideshow'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-studio-850'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Ghép Video Ảnh Thô</span>
            </button>

            <button
              disabled
              title="Tính năng đang được phát triển"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 opacity-60 cursor-not-allowed shrink-0"
            >
              <Music className="w-3.5 h-3.5" />
              <span>Ghép Audio Nhanh</span>
              <span className="text-[9px] px-1.5 py-0.2 bg-studio-800 text-slate-400 rounded">Sắp có</span>
            </button>

            <button
              disabled
              title="Tính năng đang được phát triển"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 opacity-60 cursor-not-allowed shrink-0"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cắt Nối Video</span>
              <span className="text-[9px] px-1.5 py-0.2 bg-studio-800 text-slate-400 rounded">Sắp có</span>
            </button>
          </div>
        </div>
        )}

        {/* Action 1: Ghép Video Ảnh Thô */}
        {activeAction === 'raw-slideshow' && (
          <div className={`${embedded ? '' : 'pt-4 '}flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-300">Nguồn nạp ảnh:</span>
              <div className="flex items-center gap-1 bg-studio-950 rounded-xl p-1 border border-studio-800">
                <button
                  onClick={() => setImportMode('upload')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    importMode === 'upload'
                      ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tải lên máy tính
                </button>
                <button
                  onClick={() => setImportMode('folder')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    importMode === 'folder'
                      ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Quét thư mục máy
                </button>
                <button
                  onClick={() => setImportMode('project')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    importMode === 'project'
                      ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Lấy từ Dự Án
                </button>
              </div>
            </div>

            {/* Total info badge */}
            <div className="flex items-center gap-3 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-800 text-slate-300 font-mono">
                Số lượng: <strong className="text-indigo-400">{images.length}</strong> ảnh
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-studio-950 border border-studio-800 text-slate-300 font-mono">
                Tổng độ dài video: <strong className="text-emerald-400">{formatSecondsToMMSS(totalDurationSeconds)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Grid: Left Image Pipeline + Right Configuration & Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Import Zone & Images List (7 cols) */}
        <div className="lg:col-span-7 min-w-0 space-y-4">
          {/* Import Panel based on selected mode */}
          <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 shadow-lg">
            {importMode === 'upload' && (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files) handleUploadImages(e.dataTransfer.files);
                }}
                className="border-2 border-dashed border-studio-700 hover:border-indigo-500/80 rounded-xl p-6 text-center transition-all bg-studio-950/40 flex flex-col items-center justify-center gap-2 cursor-pointer"
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  ref={fileInputRef}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleUploadImages(e.target.files);
                  }}
                />
                <div className="w-12 h-12 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-semibold text-white">
                  Kéo thả hoặc Bấm để chọn danh sách ảnh
                </h4>
                <p className="text-xs text-slate-400 max-w-sm">
                  Tự động kiểm định trùng lặp phân cảnh, phát hiện ảnh lỗi, và khớp nối timecode <code className="text-indigo-300 font-mono">001_[0000]</code>...
                </p>
                {isUploading && (
                  <span className="text-xs text-indigo-400 font-medium flex items-center gap-1.5 animate-pulse mt-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Đang nạp file ảnh...
                  </span>
                )}
              </div>
            )}

            {importMode === 'folder' && (
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-300">
                  Nhập đường dẫn thư mục chứa ảnh trên máy tính:
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Folder className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={folderPathInput}
                      onChange={(e) => setFolderPathInput(e.target.value)}
                      placeholder="Ví dụ: D:\YouTube_Projects\scenes hoặc D:\HinhAnh"
                      className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                  <button
                    onClick={handleScanFolder}
                    disabled={isScanning || !folderPathInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isScanning ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5" />
                    )}
                    <span>Quét thư mục</span>
                  </button>
                </div>
              </div>
            )}

            {importMode === 'project' && (
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-300">
                  Chọn dự án có sẵn để nạp toàn bộ ảnh trong thư mục scenes/:
                </label>
                <div className="flex items-center gap-2 min-w-0">
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="flex-1 min-w-0 truncate bg-studio-950 border border-studio-700 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    {projectsList.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.title} ({p.slug})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleLoadFromProject}
                    disabled={isScanning || !selectedProjectId}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isScanning ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Nạp ảnh & audio</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Images List & Actions Bar */}
          <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 shadow-lg space-y-3">
            {/* Header Title & Sorting Actions */}
            <div className="flex items-center justify-between pb-3 border-b border-studio-800 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Danh sách ảnh ({images.length})
                </span>
                {images.length > 0 && (
                  <span className="text-[11px] text-slate-400">
                    {durationMode === 'timecode'
                      ? 'Đang ghép nối tiếp theo timecode [MMSS]'
                      : 'Đang dùng thời lượng cố định'}
                  </span>
                )}
              </div>

              {images.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleSortNatural}
                    title="Sắp xếp theo thứ tự timecode (001_[0000], 002_[0004]...)"
                    className="px-2.5 py-1.5 rounded-lg bg-studio-950 hover:bg-studio-850 border border-studio-800 text-[11px] text-slate-300 hover:text-white transition-colors flex items-center gap-1"
                  >
                    <ArrowUpDown className="w-3 h-3 text-indigo-400" />
                    <span>Sắp xếp timeline</span>
                  </button>
                  <button
                    onClick={handleReverseList}
                    title="Đảo ngược danh sách ảnh"
                    className="px-2.5 py-1.5 rounded-lg bg-studio-950 hover:bg-studio-850 border border-studio-800 text-[11px] text-slate-300 hover:text-white transition-colors flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3 text-slate-400" />
                    <span>Đảo</span>
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm('Bạn có chắc chắn muốn xóa tất cả ảnh khỏi danh sách?')) {
                        setImages([]);
                      }
                    }}
                    title="Xóa tất cả ảnh"
                    className="px-2.5 py-1.5 rounded-lg bg-red-950/30 hover:bg-red-900/50 border border-red-500/30 text-[11px] text-red-400 transition-colors flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Xóa hết</span>
                  </button>
                </div>
              )}
            </div>

            {/* AUDIT STATUS & FILTER BAR (KIỂM ĐỊNH CHẤT LƯỢNG BỘ ẢNH) */}
            {images.length > 0 && (
              <div className="p-3 rounded-xl bg-studio-950/90 border border-studio-800 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className={`w-4 h-4 ${
                        auditAnalysis.hasIssues ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    />
                    <span className="text-xs font-semibold text-slate-200">
                      Kiểm định bộ ảnh:
                    </span>
                    {auditAnalysis.hasIssues ? (
                      <span className="text-[11px] text-amber-300 font-medium">
                        Có vấn đề cần lưu ý ({auditAnalysis.duplicateCount} trùng lặp,{' '}
                        {auditAnalysis.errorCount} lỗi)
                      </span>
                    ) : (
                      <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                        <CheckCheck className="w-3.5 h-3.5" />
                        100% Ảnh hợp lệ & timeline chuẩn xác
                      </span>
                    )}
                  </div>

                  {/* Quick Fix Action Buttons */}
                  <div className="flex items-center gap-1.5">
                    {auditAnalysis.duplicateCount > 0 && (
                      <button
                        type="button"
                        onClick={handleDeduplicateScenes}
                        className="px-2.5 py-1 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/50 text-[11px] text-amber-300 font-medium transition-colors flex items-center gap-1 shadow-sm"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Lọc trùng ({auditAnalysis.duplicateCount})</span>
                      </button>
                    )}

                    {auditAnalysis.errorCount > 0 && (
                      <button
                        type="button"
                        onClick={handleRemoveErrorImages}
                        className="px-2.5 py-1 rounded-lg bg-red-600/30 hover:bg-red-600/50 border border-red-500/50 text-[11px] text-red-300 font-medium transition-colors flex items-center gap-1 shadow-sm"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Gỡ ảnh lỗi ({auditAnalysis.errorCount})</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter View Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-studio-800/80 text-[11px]">
                  <span className="text-slate-500 flex items-center gap-1 shrink-0 mr-1">
                    <Filter className="w-3 h-3" />
                    <span>Xem:</span>
                  </span>

                  <button
                    onClick={() => setFilterView('all')}
                    className={`px-2.5 py-1 rounded-lg transition-all shrink-0 ${
                      filterView === 'all'
                        ? 'bg-indigo-600 text-white font-semibold shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-studio-850'
                    }`}
                  >
                    Tất cả ({images.length})
                  </button>

                  <button
                    onClick={() => setFilterView('valid')}
                    className={`px-2.5 py-1 rounded-lg transition-all shrink-0 ${
                      filterView === 'valid'
                        ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                        : 'text-slate-400 hover:text-emerald-300 hover:bg-studio-850'
                    }`}
                  >
                    ✅ Hợp lệ ({auditAnalysis.validCount})
                  </button>

                  {auditAnalysis.duplicateCount > 0 && (
                    <button
                      onClick={() => setFilterView('duplicates')}
                      className={`px-2.5 py-1 rounded-lg transition-all shrink-0 ${
                        filterView === 'duplicates'
                          ? 'bg-amber-600 text-white font-semibold shadow-sm'
                          : 'text-amber-400 hover:bg-amber-950/40'
                      }`}
                    >
                      ⚠️ Trùng lặp ({auditAnalysis.duplicateCount})
                    </button>
                  )}

                  {auditAnalysis.errorCount > 0 && (
                    <button
                      onClick={() => setFilterView('errors')}
                      className={`px-2.5 py-1 rounded-lg transition-all shrink-0 ${
                        filterView === 'errors'
                          ? 'bg-red-600 text-white font-semibold shadow-sm'
                          : 'text-red-400 hover:bg-red-950/40'
                      }`}
                    >
                      ❌ Lỗi file ({auditAnalysis.errorCount})
                    </button>
                  )}
                </div>

                {/* Gap Warning */}
                {auditAnalysis.missingSceneNumbers.length > 0 && (
                  <div className="p-2 rounded-lg bg-indigo-950/40 border border-indigo-500/20 text-[11px] text-indigo-300 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span>
                      Gợi ý khuyết cảnh: Phát hiện thiếu phân cảnh{' '}
                      <strong className="text-white">
                        {auditAnalysis.missingSceneNumbers
                          .map((s) => `#${String(s).padStart(3, '0')}`)
                          .join(', ')}
                      </strong>{' '}
                      trong chuỗi số.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Images Grid */}
            {images.length === 0 ? (
              <div className="py-12 text-center text-slate-500 space-y-2">
                <Film className="w-10 h-10 mx-auto text-slate-700" />
                <p className="text-xs">Chưa có ảnh nào trong danh sách ghép video.</p>
                <p className="text-[11px] text-slate-600">
                  Hãy kéo thả các ảnh có định dạng <code className="text-slate-400 font-mono">001_[0000]-...</code> vào khung trên.
                </p>
              </div>
            ) : filteredImages.length === 0 ? (
              <div className="py-8 text-center text-slate-500 space-y-2">
                <p className="text-xs">Không có ảnh nào trong bộ lọc này.</p>
                <button
                  onClick={() => setFilterView('all')}
                  className="text-xs text-indigo-400 underline"
                >
                  Xem lại tất cả ảnh
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {filteredImages.map((img) => {
                  const realIdx = images.findIndex(
                    (x) => x.id === img.id || x.originalName === img.originalName
                  );
                  const isLast = realIdx === images.length - 1;
                  const key = img.id || `${realIdx}_${img.originalName}`;
                  const audit = auditAnalysis.details.get(key);

                  // Card styling depending on audit issues
                  let cardBorderClass = 'bg-studio-950/70 border-studio-800 hover:border-studio-700';
                  if (audit?.isBroken || audit?.isFormatError) {
                    cardBorderClass = 'bg-red-950/20 border-red-500/50 shadow-sm';
                  } else if (audit?.isDuplicate) {
                    cardBorderClass = 'bg-amber-950/20 border-amber-500/40 shadow-sm';
                  } else if (audit?.isTimeInverted) {
                    cardBorderClass = 'bg-purple-950/20 border-purple-500/40 shadow-sm';
                  } else if (isLast && durationMode === 'timecode') {
                    cardBorderClass = 'bg-emerald-950/20 border-emerald-500/40 shadow-sm';
                  }

                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-all ${cardBorderClass}`}
                    >
                      {/* Index badge & Thumbnail & Names */}
                      <div className="flex items-center gap-3 overflow-hidden flex-1">
                        <span className="w-6 text-center font-mono text-[11px] font-bold text-slate-500 shrink-0">
                          #{String(realIdx + 1).padStart(2, '0')}
                        </span>
                        <div className="w-16 h-10 rounded-lg bg-studio-900 border border-studio-800 overflow-hidden shrink-0 relative flex items-center justify-center">
                          <img
                            src={img.previewUrl}
                            alt={img.originalName}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        </div>
                        <div className="overflow-hidden">
                          <p className="text-xs font-medium text-slate-200 truncate max-w-[200px] md:max-w-[260px]">
                            {img.originalName}
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {/* Timecode Badge */}
                            {img.startTimeStr && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-950/90 text-indigo-300 border border-indigo-500/30">
                                <Clock className="w-2.5 h-2.5" />
                                <span>
                                  {img.startTimeStr} → {img.endTimeStr || '...'}
                                </span>
                              </span>
                            )}

                            {/* Duplicate Warning Badge */}
                            {audit?.isDuplicate && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
                                <span>{audit.duplicateTag}</span>
                              </span>
                            )}

                            {/* Format Error Badge */}
                            {audit?.isFormatError && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40">
                                <XCircle className="w-2.5 h-2.5 text-red-400" />
                                <span>{audit.formatErrorMsg}</span>
                              </span>
                            )}

                            {/* Broken file Badge */}
                            {audit?.isBroken && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40">
                                <XCircle className="w-2.5 h-2.5 text-red-400" />
                                <span>{audit.brokenMsg}</span>
                              </span>
                            )}

                            {/* Time Inverted Badge */}
                            {audit?.isTimeInverted && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40">
                                <AlertCircle className="w-2.5 h-2.5 text-purple-400" />
                                <span>{audit.timeInvertedMsg}</span>
                              </span>
                            )}

                            {/* Last Image Badge */}
                            {isLast && durationMode === 'timecode' && (
                              <span className="text-[10px] font-semibold text-emerald-400 font-mono">
                                ★ Kéo dài đến hết video
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Per-image duration input & controls */}
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1 bg-studio-900 px-2 py-1 rounded-lg border border-studio-800">
                          <Timer className="w-3 h-3 text-indigo-400" />
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max="600"
                            value={img.duration || defaultDuration}
                            onChange={(e) =>
                              handleUpdateImageDuration(realIdx, parseFloat(e.target.value) || 1)
                            }
                            className="w-14 bg-transparent text-right text-xs font-mono font-bold text-slate-100 focus:outline-none"
                          />
                          <span className="text-[10px] text-slate-400">s</span>
                        </div>

                        {/* Re-order arrows */}
                        <button
                          onClick={() => handleMoveImage(realIdx, 'up')}
                          disabled={realIdx === 0}
                          title="Di chuyển lên"
                          className="p-1 rounded text-slate-500 hover:text-white disabled:opacity-20 transition-colors"
                        >
                          ▲
                        </button>
                        <button
                          onClick={() => handleMoveImage(realIdx, 'down')}
                          disabled={realIdx === images.length - 1}
                          title="Di chuyển xuống"
                          className="p-1 rounded text-slate-500 hover:text-white disabled:opacity-20 transition-colors"
                        >
                          ▼
                        </button>

                        {/* Delete button */}
                        <button
                          onClick={() => handleDeleteImage(realIdx)}
                          title={audit?.isDuplicate ? 'Xóa bản trùng này' : 'Xóa ảnh này'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            audit?.isDuplicate
                              ? 'text-amber-400 hover:text-amber-300 hover:bg-amber-500/20'
                              : 'text-slate-500 hover:text-red-400 hover:bg-red-500/10'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Terminal Realtime Log */}
          <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 shadow-lg space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-studio-800">
              <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-indigo-400" />
                <span>Tiến trình FFmpeg SSE</span>
              </span>
              {isRendering && (
                <span className="text-[10px] font-mono text-indigo-400 animate-pulse">
                  Rendering: {renderProgress}%
                </span>
              )}
            </div>

            {/* Progress bar */}
            {isRendering && (
              <div className="w-full bg-studio-950 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-indigo-500 to-sky-400 h-full transition-all duration-300"
                  style={{ width: `${renderProgress}%` }}
                />
              </div>
            )}

            <div
              ref={logsContainerRef}
              className="bg-studio-950 rounded-xl p-3 h-40 overflow-y-auto font-mono text-[11px] space-y-1 text-slate-300 border border-studio-800/80"
            >
              {renderLogs.length === 0 ? (
                <p className="text-slate-600">Sẵn sàng. Bấm nút ghép video phía trên để bắt đầu.</p>
              ) : (
                renderLogs.map((log, i) => (
                  <div key={i} className="leading-relaxed">
                    {log}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Render Result & Video Player */}
          {renderedResult && (
            <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-4 shadow-xl space-y-3 animate-in fade-in slide-in-from-bottom-2">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-500/20">
                <span data-testid="assemble-video-completed-status" className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Video ghép thô đã hoàn tất!</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {renderedResult.fileName}
                </span>
              </div>

              {/* HTML5 Video Player */}
              <div className="rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-studio-800">
                <video
                  src={renderedResult.streamUrl}
                  controls
                  autoPlay
                  className="w-full h-full object-contain"
                />
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <a
                  href={renderedResult.streamUrl}
                  download={renderedResult.fileName}
                  className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-emerald-600/20 text-center"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải video về</span>
                </a>

                <button
                  onClick={() => openOutputFolderMutation.mutateAsync()}
                  className="py-2 px-3 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-studio-700"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                  <span>Mở thư mục</span>
                </button>
              </div>

              {/* Copy file path */}
              <button
                onClick={handleCopyPath}
                className="w-full py-1.5 px-3 rounded-lg bg-studio-900/60 hover:bg-studio-900 border border-studio-800 text-[11px] text-slate-400 hover:text-white transition-colors flex items-center justify-center gap-1 font-mono"
              >
                {copiedPath ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Đã sao chép đường dẫn file!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span className="truncate max-w-xs">{renderedResult.outputPath}</span>
                  </>
                )}
              </button>

              {/* Optional: Save to existing Project as raw_slideshow.mp4 (Step 6) */}
              {projectsList.length > 0 && (
                <div className="pt-2 border-t border-emerald-500/20 space-y-2">
                  <span className="text-[11px] text-slate-300 font-semibold block">
                    Hoặc lưu video này thành Bước 6 (raw_slideshow.mp4) cho một Dự Án:
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={saveTargetProjectId}
                      onChange={(e) => setSaveTargetProjectId(e.target.value)}
                      className="flex-1 min-w-0 truncate bg-studio-950 border border-studio-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                    >
                      {projectsList.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={handleSaveToProject}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shrink-0"
                    >
                      Lưu vào dự án
                    </button>
                  </div>
                  {saveSuccessMsg && (
                    <p className="text-[11px] text-emerald-400 font-medium animate-in fade-in">
                      {saveSuccessMsg}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Video Config, Audio Track, FFmpeg Live Render, Output (5 cols) */}
        <div className="lg:col-span-5 min-w-0 space-y-4">
          {/* Configuration Panel */}
          <div className="bg-studio-900 border border-studio-800 rounded-2xl p-5 shadow-lg space-y-4">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400" />
              <span>Cấu hình Render Video</span>
            </h3>

            {/* Duration Mode Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Chế độ tính thời lượng:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchDurationMode('timecode')}
                  className={`p-2.5 rounded-xl text-left border transition-all ${
                    durationMode === 'timecode'
                      ? 'bg-indigo-600/20 border-indigo-500/60 text-white shadow-sm'
                      : 'bg-studio-950/60 border-studio-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="block text-xs font-bold flex items-center gap-1.5 text-indigo-300">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Timecode [MMSS]</span>
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5 leading-tight">
                    Theo mốc thời gian tên ảnh, ảnh cuối kéo dài hết video
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchDurationMode('fixed')}
                  className={`p-2.5 rounded-xl text-left border transition-all ${
                    durationMode === 'fixed'
                      ? 'bg-indigo-600/20 border-indigo-500/60 text-white shadow-sm'
                      : 'bg-studio-950/60 border-studio-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="block text-xs font-bold flex items-center gap-1.5 text-sky-300">
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Thời lượng cố định</span>
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5 leading-tight">
                    Mỗi ảnh hiển thị đều nhau (vd: 3s, 4s, 5s)
                  </span>
                </button>
              </div>
            </div>

            {/* Video Total Duration Input (when in timecode mode) */}
            {durationMode === 'timecode' ? (
              <div className="space-y-2 bg-studio-950/80 p-4 rounded-xl border border-indigo-500/30">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <Timer className="w-4 h-4 text-indigo-400" />
                    <span>Độ dài video mong muốn:</span>
                  </label>
                  {audio && (
                    <button
                      type="button"
                      onClick={handleSetDurationFromAudio}
                      className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Lấy theo Audio ({formatSecondsToMMSS(audio.durationSeconds)})</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={videoDurationInput}
                    onChange={(e) => handleVideoDurationInputChange(e.target.value)}
                    placeholder="Ví dụ: 09:36 hoặc 576"
                    className="flex-1 bg-studio-900 border border-studio-700 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono font-bold tracking-wider"
                  />
                  <span className="px-3 py-2 bg-studio-900 border border-studio-800 rounded-xl text-xs font-mono text-indigo-300 font-semibold shrink-0">
                    = {parseDurationInputToSeconds(videoDurationInput)} giây
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Nhập định dạng phút:giây <code className="text-indigo-300 font-mono">MM:SS</code> (ví dụ: <code className="text-white font-mono">09:36</code>, <code className="text-white font-mono">05:00</code>) hoặc tổng số giây.
                </p>

                {/* Explanatory callout for last image */}
                {lastImage && (
                  <div className="mt-2 p-2.5 rounded-xl bg-indigo-950/50 border border-indigo-500/30 text-[11px] text-indigo-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Quy tắc kéo dài ảnh cuối cùng:</span>
                    </div>
                    <p className="text-slate-300">
                      Ảnh cuối cùng (#{images.length}) bắt đầu tại{' '}
                      <strong className="text-white font-mono">{lastImage.startTimeStr || '00:00'}</strong> và sẽ kéo dài{' '}
                      <strong className="text-emerald-400 font-mono">{lastImage.duration?.toFixed(1)}s</strong> để kết thúc chính xác tại{' '}
                      <strong className="text-white font-mono">{formatSecondsToMMSS(totalDurationSeconds)}</strong>.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              /* Fixed Duration Slider */
              <div className="space-y-2 bg-studio-950/60 p-3.5 rounded-xl border border-studio-800/80">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Thời lượng mỗi ảnh:</span>
                  <span className="font-mono text-indigo-400 font-bold">{defaultDuration} giây</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="15"
                  step="0.5"
                  value={defaultDuration}
                  onChange={(e) => handleApplyDurationToAll(parseFloat(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-slate-500">1s (Nhanh)</span>
                  <span className="text-[10px] text-slate-500">5s (Chuẩn)</span>
                  <span className="text-[10px] text-slate-500">15s (Chậm)</span>
                </div>
              </div>
            )}

            {/* Audio track option */}
            <div className="space-y-2 bg-studio-950/60 p-3.5 rounded-xl border border-studio-800/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-sky-400" />
                  <span>File Âm thanh (Audio nền/lời bình)</span>
                </span>
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline transition-colors"
                >
                  {audio ? 'Thay đổi' : '+ Chọn file audio'}
                </button>
              </div>

              <input
                type="file"
                accept="audio/mp3,audio/wav,audio/m4a,audio/mpeg"
                ref={audioInputRef}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleUploadAudio(e.target.files[0]);
                  }
                }}
              />

              {audio ? (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs p-2 rounded-lg bg-studio-900 border border-studio-800">
                    <span className="font-medium text-slate-200 truncate max-w-[180px]">
                      {audio.originalName || audio.fileName}
                    </span>
                    <span className="font-mono text-sky-400 text-[11px]">
                      {formatSecondsToMMSS(audio.durationSeconds)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAudio}
                        onChange={(e) => setIncludeAudio(e.target.checked)}
                        className="rounded accent-indigo-500"
                      />
                      <span>Hòa trộn audio này vào video xuất ra</span>
                    </label>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Chưa nạp âm thanh. Video sẽ được render dạng thô không tiếng (như Bước 6).
                </p>
              )}
            </div>

            {/* Brand Image / Watermark Overlay */}
            <div className="space-y-3 bg-studio-950/60 p-3.5 rounded-xl border border-studio-800/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <BadgeCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>Ảnh Thương Hiệu / Logo (Chân Video)</span>
                </span>
                {brandImage ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => brandImageInputRef.current?.click()}
                      className="text-[11px] text-amber-400 hover:text-amber-300 hover:underline transition-colors"
                    >
                      Thay ảnh
                    </button>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={handleRemoveBrandImage}
                      className="text-[11px] text-rose-400 hover:text-rose-300 hover:underline transition-colors flex items-center gap-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Gỡ bỏ</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => brandImageInputRef.current?.click()}
                    className="text-[11px] text-amber-400 hover:text-amber-300 hover:underline transition-colors font-medium flex items-center gap-1"
                  >
                    <Upload className="w-3 h-3" />
                    <span>+ Chọn 1 ảnh</span>
                  </button>
                )}
              </div>

              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                ref={brandImageInputRef}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleUploadBrandImage(e.target.files[0]);
                  }
                }}
              />

              {!brandImage ? (
                <div
                  onClick={() => brandImageInputRef.current?.click()}
                  className="border border-dashed border-studio-700 hover:border-amber-500/60 rounded-xl p-4 text-center cursor-pointer bg-studio-900/40 hover:bg-studio-900/80 transition-all group"
                >
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <div className="w-8 h-8 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                      {isUploadingBrandImage ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                      ) : (
                        <ImageIcon className="w-4 h-4" />
                      )}
                    </div>
                    <p className="text-xs text-slate-300 font-medium">
                      {isUploadingBrandImage ? 'Đang tải ảnh lên...' : 'Bấm để chọn 1 ảnh thương hiệu (PNG, JPG)'}
                    </p>
                    <p className="text-[10px] text-slate-500 leading-tight">
                      Ảnh sẽ được tự động ghim vào chân/góc video (khuyên dùng PNG trong suốt)
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Interactive Enlarged Video Canvas Preview with Real Image Background */}
                  <div className="relative rounded-xl overflow-hidden border border-studio-700 bg-slate-950/90 shadow-inner p-3">
                    <div className="text-[11px] font-mono font-semibold text-slate-400 flex items-center justify-between pb-2 border-b border-studio-800/80 mb-2.5">
                      <div className="flex items-center gap-1.5 text-amber-300">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem trước ({resolution}):</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {images.length > 0 && (
                          <div className="flex items-center gap-1 bg-studio-900 border border-studio-800 rounded px-1.5 py-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setPreviewSceneIndex((prev) => Math.max(0, prev - 1))}
                              disabled={previewSceneIndex === 0}
                              className="text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Ảnh trước"
                            >
                              <ChevronLeft className="w-3 h-3" />
                            </button>
                            <span className="font-mono text-slate-300 px-1">
                              Ảnh {Math.min(previewSceneIndex + 1, images.length)}/{images.length}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPreviewSceneIndex((prev) => Math.min(images.length - 1, prev + 1))}
                              disabled={previewSceneIndex >= images.length - 1}
                              className="text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Ảnh tiếp theo"
                            >
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setIsPreviewModalOpen(true)}
                          className="flex items-center gap-1 text-[10px] text-sky-400 hover:text-sky-300 bg-sky-950/60 hover:bg-sky-900/60 border border-sky-800/60 rounded px-2 py-0.5 transition-colors font-medium cursor-pointer"
                          title="Mở to toàn màn hình để trực quan hóa rõ nét"
                        >
                          <Maximize2 className="w-3 h-3" />
                          <span>Mở to</span>
                        </button>
                      </div>
                    </div>

                    {/* Video Canvas Box - Enlarged to full card width and exact aspect ratio */}
                    <div
                      className={`relative mx-auto rounded-lg overflow-hidden bg-black border border-slate-700 shadow-md flex items-center justify-center select-none ${
                        resolution === '1080x1920' ? 'h-80 aspect-[9/16]' : 'w-full aspect-video'
                      }`}
                    >
                      {/* Real Input Image as Background (matches FFmpeg aspect ratio & black padding) */}
                      {activePreviewImage ? (
                        <img
                          src={activePreviewImage.previewUrl}
                          alt={activePreviewImage.originalName}
                          className="absolute inset-0 w-full h-full object-contain bg-black select-none pointer-events-none"
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-slate-900 to-slate-950 text-slate-500 p-4 text-center">
                          <ImageIcon className="w-8 h-8 text-slate-600 mb-1.5" />
                          <p className="text-xs text-slate-400 font-medium">Chưa có ảnh trong danh sách</p>
                          <p className="text-[10px] text-slate-500 max-w-[200px] mt-0.5">
                            Kéo thả danh sách ảnh ở cột bên trái để hiển thị ảnh thật tại đây
                          </p>
                        </div>
                      )}

                      {/* Scene Name Badge at Top-Left */}
                      <div className="absolute top-2 left-2 z-10 px-2 py-0.5 bg-black/70 backdrop-blur-sm rounded text-[9px] font-mono text-slate-300 border border-white/10 select-none flex items-center gap-1.5 max-w-[85%]">
                        <span className="text-amber-400 font-bold">[00:00]</span>
                        <span className="truncate">
                          {activePreviewImage ? activePreviewImage.originalName : 'Chưa có ảnh đầu vào'}
                        </span>
                      </div>

                      {/* Player seekbar mockup at bottom */}
                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60 z-10">
                        <div className="w-1/4 h-full bg-rose-500/80"></div>
                      </div>

                      {/* Watermark Element placed with exact percentage scaling and coordinates matching FFmpeg */}
                      <div
                        className="absolute z-20 pointer-events-none flex flex-col items-center select-none"
                        style={{
                          height: `${watermarkScalePercent}%`,
                          opacity: watermarkOpacity / 100,
                          transition: 'all 100ms ease-out',
                          ...(watermarkPosition === 'bottom-right'
                            ? {
                                bottom: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                                right: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                              }
                            : watermarkPosition === 'bottom-left'
                            ? {
                                bottom: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                                left: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                              }
                            : watermarkPosition === 'top-right'
                            ? {
                                top: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                                right: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                              }
                            : {
                                top: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                                left: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                              }),
                        }}
                      >
                        <div className="relative h-full ring-2 ring-rose-500/90 rounded bg-black/40 backdrop-blur-[1px] shadow-2xl flex items-center justify-center">
                          <img
                            src={brandImage.previewUrl}
                            alt="Brand Preview"
                            className="h-full w-auto object-contain"
                            onError={handleRemoveBrandImage}
                          />
                          <span className="absolute -top-3.5 right-0 text-[8px] bg-rose-600 text-white font-bold px-1 rounded shadow scale-90 whitespace-nowrap">
                            Góc này (Y: {watermarkOffsetY}px)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Brand image metadata badge */}
                  <div className="flex items-center justify-between p-2 rounded-lg bg-studio-900 border border-studio-800 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded bg-studio-950 border border-studio-700 shrink-0 p-0.5 flex items-center justify-center overflow-hidden">
                        <img src={brandImage.previewUrl} alt={brandImage.originalName} className="max-w-full max-h-full object-contain" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-slate-200 font-medium truncate max-w-[150px]">{brandImage.originalName}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{(brandImage.size / 1024).toFixed(1)} KB</p>
                      </div>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-amber-300 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={watermarkEnabled}
                        onChange={(e) => setWatermarkEnabled(e.target.checked)}
                        className="rounded accent-amber-500"
                      />
                      <span>Chèn vào video</span>
                    </label>
                  </div>

                  {/* Controls: Position, Size, Opacity */}
                  {watermarkEnabled && (
                    <div className="space-y-2.5 p-3 rounded-xl bg-studio-900/60 border border-studio-800/60">
                      {/* Position Selector */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Vị trí đặt ảnh:
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setWatermarkPosition('bottom-right')}
                            className={`py-1.5 px-2 rounded-lg border text-left flex items-center justify-between transition-colors ${
                              watermarkPosition === 'bottom-right'
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                                : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            <span>Dưới - Phải (Chân video)</span>
                            {watermarkPosition === 'bottom-right' && <Check className="w-3.5 h-3.5 text-amber-400" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setWatermarkPosition('bottom-left')}
                            className={`py-1.5 px-2 rounded-lg border text-left flex items-center justify-between transition-colors ${
                              watermarkPosition === 'bottom-left'
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                                : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            <span>Dưới - Trái</span>
                            {watermarkPosition === 'bottom-left' && <Check className="w-3.5 h-3.5 text-amber-400" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setWatermarkPosition('top-right')}
                            className={`py-1.5 px-2 rounded-lg border text-left flex items-center justify-between transition-colors ${
                              watermarkPosition === 'top-right'
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                                : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            <span>Trên - Phải</span>
                            {watermarkPosition === 'top-right' && <Check className="w-3.5 h-3.5 text-amber-400" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setWatermarkPosition('top-left')}
                            className={`py-1.5 px-2 rounded-lg border text-left flex items-center justify-between transition-colors ${
                              watermarkPosition === 'top-left'
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                                : 'bg-studio-950 border-studio-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            <span>Trên - Trái</span>
                            {watermarkPosition === 'top-left' && <Check className="w-3.5 h-3.5 text-amber-400" />}
                          </button>
                        </div>
                      </div>

                      {/* 2 Sliders kéo Tịnh tiến tọa độ X, Y */}
                      <div className="p-2.5 rounded-lg bg-studio-950/80 border border-studio-800 space-y-2.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                          <span className="flex items-center gap-1.5 text-amber-300">
                            <Move className="w-3.5 h-3.5" />
                            <span>Tịnh tiến vị trí X, Y (Pixel):</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setWatermarkOffsetX(24);
                              setWatermarkOffsetY(40);
                            }}
                            className="text-[10px] text-slate-500 hover:text-slate-300 underline"
                          >
                            Mặc định (24, 40)
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          {/* Slider Y (Chiều dọc - Tịnh tiến lên trên chân video) */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-400 font-medium flex items-center gap-1">
                                <ArrowUpDown className="w-3 h-3 text-sky-400" />
                                <span>Trục Y (Độ cao):</span>
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max="600"
                                  value={watermarkOffsetY}
                                  onChange={(e) => setWatermarkOffsetY(Math.max(0, parseInt(e.target.value, 10) || 0))}
                                  className="w-12 bg-studio-900 border border-studio-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 text-right focus:outline-none focus:border-amber-500"
                                />
                                <span className="text-[10px] font-mono text-slate-500">px</span>
                              </div>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="300"
                              step="2"
                              value={watermarkOffsetY}
                              onChange={(e) => setWatermarkOffsetY(Number(e.target.value))}
                              className="w-full accent-amber-500 cursor-pointer"
                            />
                            <div className="flex justify-between text-[9px] text-slate-500">
                              <span>Sát đáy (0px)</span>
                              <span className="text-amber-400 font-medium">Nhích lên (+px)</span>
                              <span>300px</span>
                            </div>
                          </div>

                          {/* Slider X (Chiều ngang - Tịnh tiến từ mép vào) */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-400 font-medium flex items-center gap-1">
                                <Move className="w-3 h-3 text-emerald-400" />
                                <span>Trục X (Cách mép):</span>
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max="600"
                                  value={watermarkOffsetX}
                                  onChange={(e) => setWatermarkOffsetX(Math.max(0, parseInt(e.target.value, 10) || 0))}
                                  className="w-12 bg-studio-900 border border-studio-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 text-right focus:outline-none focus:border-amber-500"
                                />
                                <span className="text-[10px] font-mono text-slate-500">px</span>
                              </div>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="300"
                              step="2"
                              value={watermarkOffsetX}
                              onChange={(e) => setWatermarkOffsetX(Number(e.target.value))}
                              className="w-full accent-amber-500 cursor-pointer"
                            />
                            <div className="flex justify-between text-[9px] text-slate-500">
                              <span>Sát mép (0px)</span>
                              <span className="text-amber-400 font-medium">Vào trong (+px)</span>
                              <span>300px</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Size & Opacity sliders */}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">Kích thước:</span>
                            <span className="font-mono text-amber-400 font-bold">{watermarkScalePercent}%</span>
                          </div>
                          <input
                            type="range"
                            min="8"
                            max="30"
                            step="1"
                            value={watermarkScalePercent}
                            onChange={(e) => setWatermarkScalePercent(Number(e.target.value))}
                            className="w-full accent-amber-500 cursor-pointer"
                          />
                          <div className="flex justify-between text-[9px] text-slate-500">
                            <span>Nhỏ (10%)</span>
                            <span>Chuẩn (15%)</span>
                            <span>Lớn (25%)</span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">Độ rõ nét:</span>
                            <span className="font-mono text-amber-400 font-bold">{watermarkOpacity}%</span>
                          </div>
                          <input
                            type="range"
                            min="30"
                            max="100"
                            step="5"
                            value={watermarkOpacity}
                            onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                            className="w-full accent-amber-500 cursor-pointer"
                          />
                          <div className="flex justify-between text-[9px] text-slate-500">
                            <span>Mờ (30%)</span>
                            <span>Rõ (100%)</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Resolution & Aspect ratio */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Tỷ lệ & Kích thước
                </label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as any)}
                  className="w-full bg-studio-950 border border-studio-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="1920x1080">16:9 Ngang (1920x1080)</option>
                  <option value="1080x1920">9:16 Dọc (Shorts/TikTok)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Tốc độ khung hình (FPS)
                </label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full bg-studio-950 border border-studio-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="30">30 FPS (Chuẩn mượt)</option>
                  <option value="24">24 FPS (Điện ảnh)</option>
                  <option value="60">60 FPS (Siêu mượt)</option>
                </select>
              </div>
            </div>

            {/* Output filename */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Tên file video xuất ra
              </label>
              <input
                type="text"
                value={outputFilename}
                onChange={(e) => setOutputFilename(e.target.value)}
                placeholder="slideshow_output.mp4"
                className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Start Render Button */}
            <button
              data-testid="assemble-video-start-btn"
              onClick={handleStartRender}
              disabled={isRendering || images.length === 0}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 via-sky-600 to-indigo-600 hover:from-indigo-500 hover:to-sky-500 text-white text-xs font-bold uppercase tracking-wider shadow-lg shadow-indigo-600/30 transition-all hover:scale-[1.01] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isRendering ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Đang ghép video ({renderProgress}%)...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-white" />
                  <span>Bắt đầu ghép video bằng FFmpeg ({formatSecondsToMMSS(totalDurationSeconds)})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Large Preview Modal for Pixel-Perfect Brand Watermark Positioning */}
      {isPreviewModalOpen && brandImage && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 lg:p-6 animate-in fade-in duration-150">
          <div className="bg-studio-900 border border-studio-700 rounded-2xl max-w-5xl w-full max-h-[95vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-studio-800 bg-studio-950/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <Maximize2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>Xem Trước Vị Trí Ảnh Thương Hiệu (Khung Lớn)</span>
                    <span className="text-xs font-normal font-mono px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      {resolution}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Trực quan hóa vị trí thực tế trên phân cảnh video trước khi render
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {images.length > 0 && (
                  <div className="flex items-center gap-1.5 bg-studio-900 border border-studio-800 rounded-lg px-2 py-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewSceneIndex((prev) => Math.max(0, prev - 1))}
                      disabled={previewSceneIndex === 0}
                      className="text-slate-400 hover:text-white disabled:opacity-30 p-0.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="font-mono text-slate-200 px-1 font-semibold">
                      Phân cảnh: {previewSceneIndex + 1} / {images.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewSceneIndex((prev) => Math.min(images.length - 1, prev + 1))}
                      disabled={previewSceneIndex >= images.length - 1}
                      className="text-slate-400 hover:text-white disabled:opacity-30 p-0.5 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsPreviewModalOpen(false)}
                  className="p-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
                  title="Đóng xem trước"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body - Large Video Canvas */}
            <div className="flex-1 overflow-y-auto p-4 lg:p-6 flex flex-col items-center justify-center bg-studio-950/40">
              <div
                className={`relative mx-auto rounded-xl overflow-hidden bg-black border border-studio-700 shadow-2xl flex items-center justify-center select-none ${
                  resolution === '1080x1920'
                    ? 'w-full max-w-[calc(58vh*9/16)] aspect-[9/16]'
                    : 'w-full max-w-[calc(58vh*16/9)] aspect-video'
                }`}
              >
                {/* Real input scene image */}
                {activePreviewImage ? (
                  <img
                    src={activePreviewImage.previewUrl}
                    alt={activePreviewImage.originalName}
                    className="absolute inset-0 w-full h-full object-contain bg-black select-none pointer-events-none"
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-slate-900 to-slate-950 text-slate-500 p-6 text-center">
                    <ImageIcon className="w-12 h-12 text-slate-600 mb-2" />
                    <p className="text-sm text-slate-300 font-medium">Chưa có ảnh trong danh sách ghép</p>
                    <p className="text-xs text-slate-500 max-w-sm mt-1">
                      Hãy thêm ảnh vào danh sách để xem trước ảnh thương hiệu trên cảnh video thật
                    </p>
                  </div>
                )}

                {/* Info tag top-left */}
                <div className="absolute top-3 left-3 z-10 px-2.5 py-1 bg-black/75 backdrop-blur-md rounded-lg text-xs font-mono text-slate-200 border border-white/10 select-none flex items-center gap-2">
                  <span className="text-amber-400 font-bold">[00:00]</span>
                  <span className="truncate max-w-md">
                    {activePreviewImage ? activePreviewImage.originalName : 'Chưa có ảnh đầu vào'}
                  </span>
                </div>

                {/* Subtitle simulation bar */}
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 px-4 py-1 bg-black/60 backdrop-blur-sm rounded-lg text-[11px] font-mono text-slate-300 select-none pointer-events-none border border-white/5">
                  Phụ đề mẫu (Vị trí phụ đề ở chân video)
                </div>

                {/* Player seekbar mockup at bottom */}
                <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/70 z-10">
                  <div className="w-1/4 h-full bg-rose-500/80"></div>
                </div>

                {/* Watermark Element placed absolute with percentage calculations */}
                <div
                  className="absolute z-20 pointer-events-none flex flex-col items-center select-none"
                  style={{
                    height: `${watermarkScalePercent}%`,
                    opacity: watermarkOpacity / 100,
                    transition: 'all 80ms ease-out',
                    ...(watermarkPosition === 'bottom-right'
                      ? {
                          bottom: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                          right: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                        }
                      : watermarkPosition === 'bottom-left'
                      ? {
                          bottom: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                          left: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                        }
                      : watermarkPosition === 'top-right'
                      ? {
                          top: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                          right: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                        }
                      : {
                          top: `${(watermarkOffsetY / (resolution === '1080x1920' ? 1920 : 1080)) * 100}%`,
                          left: `${(watermarkOffsetX / (resolution === '1080x1920' ? 1080 : 1920)) * 100}%`,
                        }),
                  }}
                >
                  <div className="relative h-full ring-2 ring-rose-500/90 rounded backdrop-blur-[1px] shadow-2xl flex items-center justify-center">
                    <img
                      src={brandImage.previewUrl}
                      alt="Brand Watermark"
                      className="h-full w-auto object-contain"
                    />
                    <span className="absolute -top-4 right-0 text-[9px] bg-rose-600 text-white font-bold px-1.5 py-0.5 rounded shadow scale-90 whitespace-nowrap">
                      X: {watermarkOffsetX}px | Y: {watermarkOffsetY}px
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Controls Bar at Bottom */}
            <div className="p-4 bg-studio-950 border-t border-studio-800 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
                {/* Position Quick Selector */}
                <div>
                  <span className="text-[11px] font-semibold text-slate-400 block mb-1">Vị trí góc:</span>
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setWatermarkPosition('bottom-right')}
                      className={`px-2 py-1 rounded text-center text-[11px] border transition-colors cursor-pointer ${
                        watermarkPosition === 'bottom-right'
                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                          : 'bg-studio-900 border-studio-800 text-slate-400'
                      }`}
                    >
                      Dưới - Phải (Chân)
                    </button>
                    <button
                      type="button"
                      onClick={() => setWatermarkPosition('bottom-left')}
                      className={`px-2 py-1 rounded text-center text-[11px] border transition-colors cursor-pointer ${
                        watermarkPosition === 'bottom-left'
                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                          : 'bg-studio-900 border-studio-800 text-slate-400'
                      }`}
                    >
                      Dưới - Trái
                    </button>
                    <button
                      type="button"
                      onClick={() => setWatermarkPosition('top-right')}
                      className={`px-2 py-1 rounded text-center text-[11px] border transition-colors cursor-pointer ${
                        watermarkPosition === 'top-right'
                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                          : 'bg-studio-900 border-studio-800 text-slate-400'
                      }`}
                    >
                      Trên - Phải
                    </button>
                    <button
                      type="button"
                      onClick={() => setWatermarkPosition('top-left')}
                      className={`px-2 py-1 rounded text-center text-[11px] border transition-colors cursor-pointer ${
                        watermarkPosition === 'top-left'
                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                          : 'bg-studio-900 border-studio-800 text-slate-400'
                      }`}
                    >
                      Trên - Trái
                    </button>
                  </div>
                </div>

                {/* Slider Y (Độ cao / Tịnh tiến lên) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium flex items-center gap-1">
                      <ArrowUpDown className="w-3.5 h-3.5 text-sky-400" />
                      <span>Trục Y (Độ cao):</span>
                    </span>
                    <div className="flex items-center gap-1 font-mono text-amber-400 font-bold">
                      <input
                        type="number"
                        min="0"
                        max="600"
                        value={watermarkOffsetY}
                        onChange={(e) => setWatermarkOffsetY(Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="w-14 bg-studio-900 border border-studio-700 rounded px-1.5 py-0.5 text-xs text-right text-amber-300 focus:outline-none focus:border-amber-500"
                      />
                      <span className="text-[10px] text-slate-500">px</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="300"
                    step="2"
                    value={watermarkOffsetY}
                    onChange={(e) => setWatermarkOffsetY(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>Sát đáy (0px)</span>
                    <span className="text-amber-400 font-semibold">Tịnh tiến lên (+px)</span>
                    <span>300px</span>
                  </div>
                </div>

                {/* Slider X (Chiều ngang) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium flex items-center gap-1">
                      <Move className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Trục X (Cách mép):</span>
                    </span>
                    <div className="flex items-center gap-1 font-mono text-amber-400 font-bold">
                      <input
                        type="number"
                        min="0"
                        max="600"
                        value={watermarkOffsetX}
                        onChange={(e) => setWatermarkOffsetX(Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="w-14 bg-studio-900 border border-studio-700 rounded px-1.5 py-0.5 text-xs text-right text-amber-300 focus:outline-none focus:border-amber-500"
                      />
                      <span className="text-[10px] text-slate-500">px</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="300"
                    step="2"
                    value={watermarkOffsetX}
                    onChange={(e) => setWatermarkOffsetX(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>Sát mép (0px)</span>
                    <span className="text-amber-400 font-semibold">Vào trong (+px)</span>
                    <span>300px</span>
                  </div>
                </div>

                {/* Size & Done */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">Kích thước logo:</span>
                    <span className="font-mono text-amber-400 font-bold">{watermarkScalePercent}%</span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="30"
                    step="1"
                    value={watermarkScalePercent}
                    onChange={(e) => setWatermarkScalePercent(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between items-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setWatermarkOffsetX(24);
                        setWatermarkOffsetY(40);
                      }}
                      className="text-[10px] text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Đặt lại mặc định
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPreviewModalOpen(false)}
                      className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow transition-colors cursor-pointer"
                    >
                      Áp dụng & Đóng
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
