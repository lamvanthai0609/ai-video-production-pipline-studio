import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  X,
  Minimize2,
  Maximize2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Film,
  Music,
  Type,
  Sparkles,
  Scissors,
  Trash2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Clock,
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronLeft,
  Settings,
  Sliders,
  FolderOpen,
  ArrowRight,
  ExternalLink,
  Plus,
  MousePointer,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  FolderUp,
} from 'lucide-react';
import {
  useToolProjectScenesQuery,
  useSaveToolVideoToProjectMutation,
} from '../../lib/hook/queries/index.js';
import { IToolImageItem, IToolAudioInfo } from '../../lib/interface/index.js';
import { formatSecondsToMMSS } from '../TabVideoTools/common.js';

interface SubtitleCue {
  id: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
}

interface TimelineClip {
  id: string;
  originalName: string;
  fileName: string;
  filePath: string;
  previewUrl: string;
  mediaType?: 'image' | 'video';
  duration: number; // in seconds
  startSeconds?: number;
  sourceOffsetSeconds?: number;
  trackId?: string; // e.g. 'video_1', 'video_2'
  fitMode?: 'cover' | 'contain';
  transition?: 'none' | 'fade' | 'zoom';
}

interface AudioClipSegment {
  id: string;
  fileName: string;
  filePath: string;
  streamUrl?: string;
  startSeconds: number; // start time on timeline
  duration: number; // duration on timeline
  sourceOffsetSeconds: number; // offset from original file start
  volume: number; // 0 to 2 (1 = 100%, 2 = 200%)
  speed: number;
  fadeIn: number;
  fadeOut: number;
  isMuted: boolean;
  trackId?: string; // e.g. 'audio_1', 'audio_2'
}

interface EditorTrack {
  id: string;
  type: 'video' | 'audio' | 'subtitle';
  name: string;
}

interface ImportedMediaItem {
  id: string;
  name: string;
  type: 'image' | 'video' | 'audio';
  url: string;
  duration: number;
  filePath?: string;
  size?: number;
}

interface SelectedItem {
  type: 'video' | 'audio' | 'subtitle';
  id: string;
}

// Draw an Image or Video element onto canvas with 'cover' or 'contain' fit mode
function drawMediaElementFit(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  mediaWidth: number,
  mediaHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  fitMode: 'cover' | 'contain' = 'cover'
) {
  if (!mediaWidth || !mediaHeight) return;
  const mediaAspect = mediaWidth / mediaHeight;
  const canvasAspect = canvasWidth / canvasHeight;

  let renderWidth = canvasWidth;
  let renderHeight = canvasHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (fitMode === 'contain') {
    if (mediaAspect > canvasAspect) {
      renderHeight = canvasWidth / mediaAspect;
      offsetY = (canvasHeight - renderHeight) / 2;
    } else {
      renderWidth = canvasHeight * mediaAspect;
      offsetX = (canvasWidth - renderWidth) / 2;
    }
  } else {
    if (mediaAspect > canvasAspect) {
      renderWidth = canvasHeight * mediaAspect;
      offsetX = (canvasWidth - renderWidth) / 2;
    } else {
      renderHeight = canvasWidth / mediaAspect;
      offsetY = (canvasHeight - renderHeight) / 2;
    }
  }

  ctx.drawImage(media, offsetX, offsetY, renderWidth, renderHeight);
}

// Helper to wrap text into multiple lines on canvas based on maxWidth
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return [];
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (let i = 0; i < words.length; i++) {
    const testLine = currentLine ? `${currentLine} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = words[i];
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
}

// Draw cinematic wrapped subtitle with background box on canvas
function drawCanvasSubtitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  canvasWidth: number,
  canvasHeight: number,
  isPortrait: boolean
) {
  if (!text) return;

  ctx.save();
  const fontSize = isPortrait ? 36 : 28;
  const lineHeight = fontSize * 1.35;
  ctx.font = `bold ${fontSize}px Inter, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxTextWidth = canvasWidth * 0.82; // Max 82% of width so text never spills out
  const lines = wrapCanvasText(ctx, text, maxTextWidth);

  const totalTextHeight = lines.length * lineHeight;
  const bgPaddingX = 24;
  const bgPaddingY = 16;
  const boxHeight = totalTextHeight + bgPaddingY * 2;
  const bottomMargin = isPortrait ? 180 : 70;
  const boxCenterY = canvasHeight - bottomMargin - boxHeight / 2;

  // Measure max width of wrapped lines
  let actualMaxWidth = 0;
  for (const line of lines) {
    const w = ctx.measureText(line).width;
    if (w > actualMaxWidth) actualMaxWidth = w;
  }
  const boxWidth = actualMaxWidth + bgPaddingX * 2;
  const boxX = canvasWidth / 2 - boxWidth / 2;
  const boxY = boxCenterY - boxHeight / 2;

  // Draw rounded dark translucent background box
  ctx.fillStyle = 'rgba(10, 10, 14, 0.82)';
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 14);
    ctx.fill();
  } else {
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
  }

  // Draw text with subtle drop shadow for crisp readability
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2;

  const firstLineY = boxCenterY - ((lines.length - 1) * lineHeight) / 2;
  for (let i = 0; i < lines.length; i++) {
    const lineY = firstLineY + i * lineHeight;
    ctx.fillText(lines[i], canvasWidth / 2, lineY);
  }

  ctx.restore();
}

interface CapCutEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectTitle: string;
  targetStep?: 'final_video' | 'assembled_video';
  onSuccess?: () => void;
}

export const CapCutEditorModal: React.FC<CapCutEditorModalProps> = ({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  targetStep = 'final_video',
  onSuccess,
}) => {
  // Query project data (scenes, audio, subtitles)
  const { data: projectScenesData, isLoading: isLoadingScenes } = useToolProjectScenesQuery(
    isOpen ? projectId : null
  );

  const saveToProjectMutation = useSaveToolVideoToProjectMutation();

  // Modal display states
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeLeftTab, setActiveLeftTab] = useState<'media' | 'audio' | 'captions' | 'transitions'>('media');

  // Video Settings
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [resolution, setResolution] = useState<'1920x1080' | '1080x1920'>('1920x1080');
  const [fps, setFps] = useState<number>(30);

  // Timeline & Clip state
  const [timelineClips, setTimelineClips] = useState<TimelineClip[]>([]);
  const [audioTrack, setAudioTrack] = useState<IToolAudioInfo | null>(null);
  const [audioClips, setAudioClips] = useState<AudioClipSegment[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([]);
  const [importedMedia, setImportedMedia] = useState<ImportedMediaItem[]>([]);

  // Multi-track system
  const [tracks, setTracks] = useState<EditorTrack[]>([
    { id: 'subtitle', type: 'subtitle', name: 'Phụ đề (Subtitles)' },
    { id: 'video_2', type: 'video', name: 'Video 2 (Overlay / Chèn)' },
    { id: 'video_1', type: 'video', name: 'Video 1 (Chính)' },
    { id: 'audio_1', type: 'audio', name: 'Audio 1 (Voiceover)' },
    { id: 'audio_2', type: 'audio', name: 'Audio 2 (Nhạc nền BGM)' },
  ]);
  const [hiddenTracks, setHiddenTracks] = useState<Set<string>>(new Set());

  // Selection state
  const [selectedItem, setSelectedItem] = useState<SelectedItem | null>(null);

  // Player & Timeline control
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(10); // pixels per second (0.5 to 150)
  const [masterVolume, setMasterVolume] = useState<number>(1);
  const [masterMuted, setMasterMuted] = useState<boolean>(false);

  // Render & Export states
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportStage, setExportStage] = useState<string>('idle');
  const [exportLogs, setExportLogs] = useState<string[]>([]);
  const [exportFinished, setExportFinished] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);

  // References
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const playAnimFrameRef = useRef<number | null>(null);
  const lastPlayTimestampRef = useRef<number | null>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const secondaryAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const [renderTrigger, setRenderTrigger] = useState(0);

  // Dragging & Resizing states
  const [draggingPlayhead, setDraggingPlayhead] = useState(false);
  const [draggedClipIndex, setDraggedClipIndex] = useState<number | null>(null);
  const [isDragOverTimeline, setIsDragOverTimeline] = useState(false);
  const [movingClip, setMovingClip] = useState<{
    type: 'video' | 'audio';
    id: string;
    startX: number;
    originalStart: number;
  } | null>(null);
  const [resizingClip, setResizingClip] = useState<{
    type: 'video' | 'audio';
    id: string;
    edge: 'left' | 'right';
    startX: number;
    originalDuration: number;
    originalStart: number;
    originalOffset?: number;
  } | null>(null);

  // Map clips with their start and end timecodes per track
  const mappedTimelineClips = useMemo(() => {
    let mainTrackAccumulator = 0;
    return timelineClips.map((clip) => {
      const trackId = clip.trackId || 'video_1';
      if (trackId === 'video_1') {
        const start = typeof clip.startSeconds === 'number' ? clip.startSeconds : mainTrackAccumulator;
        const end = start + (clip.duration || 0);
        mainTrackAccumulator = end;
        return {
          ...clip,
          trackId,
          startSeconds: start,
          endSeconds: end,
        };
      } else {
        const start = typeof clip.startSeconds === 'number' ? clip.startSeconds : 0;
        const end = start + (clip.duration || 0);
        return {
          ...clip,
          trackId,
          startSeconds: start,
          endSeconds: end,
        };
      }
    });
  }, [timelineClips]);

  // Calculate total duration across all tracks, clips, audio & subtitles
  const totalDuration = useMemo(() => {
    let maxTime = audioTrack?.durationSeconds || 0;
    mappedTimelineClips.forEach((c) => {
      const end = (c.startSeconds || 0) + (c.duration || 0);
      if (end > maxTime) maxTime = end;
    });
    audioClips.forEach((a) => {
      const end = a.startSeconds + a.duration;
      if (end > maxTime) maxTime = end;
    });
    if (subtitles.length > 0) {
      const lastSubEnd = subtitles[subtitles.length - 1].endSeconds;
      if (lastSubEnd > maxTime) maxTime = lastSubEnd;
    }
    return Math.max(maxTime, 0);
  }, [mappedTimelineClips, audioClips, subtitles, audioTrack]);

  // Resolve proper full streaming URL for audio (using range-supporting project media endpoint)
  const resolvedAudioUrl = useMemo(() => {
    if (!audioTrack) return '';
    const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    if (projectId && audioTrack.fileName) {
      return `${API_BASE_URL}/projects/${projectId}/media/${encodeURIComponent(audioTrack.fileName)}`;
    }
    if (audioTrack.streamUrl) {
      if (audioTrack.streamUrl.startsWith('http://') || audioTrack.streamUrl.startsWith('https://')) {
        return audioTrack.streamUrl;
      }
      const origin = API_BASE_URL.replace(/\/api\/?$/, '');
      return `${origin}${audioTrack.streamUrl.startsWith('/') ? '' : '/'}${audioTrack.streamUrl}`;
    }
    return '';
  }, [audioTrack, projectId]);

  // Adjust default zoom based on duration
  useEffect(() => {
    if (totalDuration > 3600) {
      setZoom(2); // very long (1h+)
    } else if (totalDuration > 600) {
      setZoom(6); // medium (10m - 1h)
    } else {
      setZoom(20); // short (< 10m)
    }
  }, [totalDuration]);

  // Selected object references
  const selectedVideoClip = useMemo(() => {
    if (selectedItem?.type !== 'video') return null;
    return mappedTimelineClips.find((c) => c.id === selectedItem.id) || null;
  }, [mappedTimelineClips, selectedItem]);

  const selectedAudioClip = useMemo(() => {
    if (selectedItem?.type !== 'audio') return null;
    return audioClips.find((c) => c.id === selectedItem.id) || null;
  }, [audioClips, selectedItem]);

  const selectedSubtitleCue = useMemo(() => {
    if (selectedItem?.type !== 'subtitle') return null;
    return subtitles.find((s) => String(s.id) === selectedItem.id) || null;
  }, [subtitles, selectedItem]);

  // Active video clip at current playhead time
  const currentActiveClip = useMemo(() => {
    if (mappedTimelineClips.length === 0) return null;
    return (
      mappedTimelineClips.find((c) => currentTime >= c.startSeconds && currentTime < c.endSeconds) ||
      mappedTimelineClips[mappedTimelineClips.length - 1] ||
      null
    );
  }, [mappedTimelineClips, currentTime]);

  // Active audio clip at current playhead time
  const currentActiveAudioClip = useMemo(() => {
    return audioClips.find((c) => currentTime >= c.startSeconds && currentTime < c.startSeconds + c.duration) || null;
  }, [audioClips, currentTime]);

  // Active subtitle cue at current playhead time
  const currentSubtitle = useMemo(() => {
    return subtitles.find((s) => currentTime >= s.startSeconds && currentTime <= s.endSeconds) || null;
  }, [subtitles, currentTime]);

  // Sync aspect ratio with resolution
  useEffect(() => {
    if (aspectRatio === '9:16') {
      setResolution('1080x1920');
    } else {
      setResolution('1920x1080');
    }
  }, [aspectRatio]);

  // Initialize timeline from project data when loaded
  useEffect(() => {
    if (projectScenesData) {
      if (projectScenesData.images && projectScenesData.images.length > 0) {
        const initialClips: TimelineClip[] = projectScenesData.images.map((img, idx) => ({
          id: `clip_${idx}_${Date.now()}`,
          originalName: img.originalName,
          fileName: img.fileName,
          filePath: img.filePath,
          previewUrl: img.previewUrl,
          duration: typeof img.duration === 'number' && img.duration > 0 ? img.duration : 4,
          fitMode: 'cover',
          transition: 'none',
        }));
        setTimelineClips(initialClips);
      }

      if (projectScenesData.audio) {
        setAudioTrack(projectScenesData.audio);
        const initialAudio: AudioClipSegment = {
          id: `audio_0_${Date.now()}`,
          fileName: projectScenesData.audio.fileName,
          filePath: projectScenesData.audio.filePath,
          startSeconds: 0,
          duration: projectScenesData.audio.durationSeconds,
          sourceOffsetSeconds: 0,
          volume: 1,
          speed: 1,
          fadeIn: 0,
          fadeOut: 0,
          isMuted: false,
        };
        setAudioClips([initialAudio]);
      }

      if (projectScenesData.subtitles && Array.isArray(projectScenesData.subtitles)) {
        setSubtitles(projectScenesData.subtitles);
      }
    }
  }, [projectScenesData]);

  // Scroll logs to bottom
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [exportLogs]);

  // Multi-track management
  const handleAddVideoTrack = () => {
    const videoTrackCount = tracks.filter((t) => t.type === 'video').length;
    const newId = `video_${Date.now()}`;
    const newTrack: EditorTrack = {
      id: newId,
      type: 'video',
      name: `Video ${videoTrackCount + 1} (Overlay)`,
    };
    setTracks((prev) => {
      const subIdx = prev.findIndex((t) => t.type === 'subtitle');
      const next = [...prev];
      next.splice(subIdx >= 0 ? subIdx + 1 : 0, 0, newTrack);
      return next;
    });
  };

  const handleAddAudioTrack = () => {
    const audioTrackCount = tracks.filter((t) => t.type === 'audio').length;
    const newId = `audio_${Date.now()}`;
    const newTrack: EditorTrack = {
      id: newId,
      type: 'audio',
      name: `Audio ${audioTrackCount + 1}`,
    };
    setTracks((prev) => [...prev, newTrack]);
  };

  const handleDeleteTrack = (trackId: string) => {
    if (trackId === 'video_1' || trackId === 'audio_1' || trackId === 'subtitle') {
      return; // Protect base tracks
    }
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    setTimelineClips((prev) => prev.filter((c) => (c.trackId || 'video_1') !== trackId));
    setAudioClips((prev) => prev.filter((a) => (a.trackId || 'audio_1') !== trackId));
  };

  // Move Track Up / Down to reorder layer stacking
  const moveTrack = (trackId: string, direction: -1 | 1) => {
    setTracks((prev) => {
      const idx = prev.findIndex((t) => t.id === trackId);
      if (idx === -1) return prev;
      const newIdx = idx + direction;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const updated = [...prev];
      const [moved] = updated.splice(idx, 1);
      updated.splice(newIdx, 0, moved);
      return updated;
    });
  };

  const toggleHideTrack = (trackId: string) => {
    setHiddenTracks((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) {
        next.delete(trackId);
      } else {
        next.add(trackId);
      }
      return next;
    });
  };

  // Preload timeline clips & imported media (images + videos) to RAM cache
  useEffect(() => {
    timelineClips.forEach((clip) => {
      if (!clip.previewUrl) return;
      if (clip.mediaType === 'video') {
        if (!videoCacheRef.current.has(clip.previewUrl)) {
          const video = document.createElement('video');
          video.src = clip.previewUrl;
          video.preload = 'metadata';
          video.playsInline = true;
          video.muted = true;
          video.onloadeddata = () => setRenderTrigger((v) => v + 1);
          video.onseeked = () => setRenderTrigger((v) => v + 1);
          videoCacheRef.current.set(clip.previewUrl, video);
        }
      } else if (!imageCacheRef.current.has(clip.previewUrl)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = clip.previewUrl;
        img.onload = () => setRenderTrigger((v) => v + 1);
        imageCacheRef.current.set(clip.previewUrl, img);
      }
    });
  }, [timelineClips]);

  useEffect(() => {
    importedMedia.forEach((item) => {
      if (!item.url) return;
      if (item.type === 'image' && !imageCacheRef.current.has(item.url)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = item.url;
        img.onload = () => setRenderTrigger((v) => v + 1);
        imageCacheRef.current.set(item.url, img);
      } else if (item.type === 'video' && !videoCacheRef.current.has(item.url)) {
        const video = document.createElement('video');
        video.src = item.url;
        video.preload = 'metadata';
        video.playsInline = true;
        video.muted = true;
        video.onloadeddata = () => setRenderTrigger((v) => v + 1);
        video.onseeked = () => setRenderTrigger((v) => v + 1);
        videoCacheRef.current.set(item.url, video);
      }
    });
  }, [importedMedia]);

  // Sync HTMLVideoElement playback & seeking with currentTime / isPlaying
  useEffect(() => {
    const activeVideoUrls = new Map<string, { clip: (typeof mappedTimelineClips)[number]; trackHidden: boolean }>();

    tracks
      .filter((t) => t.type === 'video')
      .forEach((vTrack) => {
        const trackHidden = hiddenTracks.has(vTrack.id);
        const activeClip = mappedTimelineClips.find(
          (c) =>
            (c.trackId || 'video_1') === vTrack.id &&
            c.mediaType === 'video' &&
            currentTime >= c.startSeconds &&
            currentTime < c.endSeconds
        );
        if (activeClip && activeClip.previewUrl) {
          activeVideoUrls.set(activeClip.previewUrl, { clip: activeClip, trackHidden });
        }
      });

    videoCacheRef.current.forEach((videoEl, url) => {
      const activeEntry = activeVideoUrls.get(url);
      if (!activeEntry || activeEntry.trackHidden) {
        if (!videoEl.paused) videoEl.pause();
        return;
      }

      const { clip } = activeEntry;
      const offset = clip.sourceOffsetSeconds || 0;
      const targetTime = Math.max(0, offset + (currentTime - (clip.startSeconds || 0)));

      if (isPlaying) {
        videoEl.muted = masterMuted;
        if (!masterMuted) {
          videoEl.volume = Math.max(0, Math.min(1, masterVolume));
        }
        if (Math.abs(videoEl.currentTime - targetTime) > 0.35) {
          videoEl.currentTime = targetTime;
        }
        if (videoEl.paused) {
          videoEl.play().catch(() => {});
        }
      } else {
        if (!videoEl.paused) videoEl.pause();
        if (Math.abs(videoEl.currentTime - targetTime) > 0.08 && videoEl.readyState >= 1) {
          videoEl.currentTime = targetTime;
        }
      }
    });
  }, [mappedTimelineClips, tracks, hiddenTracks, currentTime, isPlaying, masterMuted, masterVolume]);

  // Canvas drawing loop based on Layer Stacking Order & Visibility
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear background
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, width, height);

    // Get all visible video tracks in reverse order (bottom in UI drawn first as base, top drawn last as overlay)
    const videoTracks = tracks
      .filter((t) => t.type === 'video' && !hiddenTracks.has(t.id))
      .slice()
      .reverse();

    let hasDrawnAnyVideo = false;

    // Draw video tracks in order (synchronously without async delay flicker)
    for (const vTrack of videoTracks) {
      // Find active clip on this track at currentTime
      const activeClip = mappedTimelineClips.find(
        (c) => (c.trackId || 'video_1') === vTrack.id && currentTime >= c.startSeconds && currentTime < c.endSeconds
      );

      if (activeClip && activeClip.previewUrl) {
        if (activeClip.mediaType === 'video') {
          let cachedVideo = videoCacheRef.current.get(activeClip.previewUrl);
          if (!cachedVideo) {
            cachedVideo = document.createElement('video');
            cachedVideo.src = activeClip.previewUrl;
            cachedVideo.preload = 'metadata';
            cachedVideo.playsInline = true;
            cachedVideo.muted = true;
            cachedVideo.onloadeddata = () => setRenderTrigger((v) => v + 1);
            cachedVideo.onseeked = () => setRenderTrigger((v) => v + 1);
            videoCacheRef.current.set(activeClip.previewUrl, cachedVideo);
          }

          if (cachedVideo.readyState >= 2 && cachedVideo.videoWidth > 0) {
            hasDrawnAnyVideo = true;
            drawMediaElementFit(
              ctx,
              cachedVideo,
              cachedVideo.videoWidth,
              cachedVideo.videoHeight,
              width,
              height,
              activeClip.fitMode
            );
          }
        } else {
          let cachedImg = imageCacheRef.current.get(activeClip.previewUrl);
          if (!cachedImg) {
            cachedImg = new Image();
            cachedImg.crossOrigin = 'anonymous';
            cachedImg.src = activeClip.previewUrl;
            cachedImg.onload = () => setRenderTrigger((v) => v + 1);
            imageCacheRef.current.set(activeClip.previewUrl, cachedImg);
          }

          if (cachedImg.complete && cachedImg.naturalWidth > 0) {
            hasDrawnAnyVideo = true;
            drawMediaElementFit(
              ctx,
              cachedImg,
              cachedImg.naturalWidth,
              cachedImg.naturalHeight,
              width,
              height,
              activeClip.fitMode
            );
          }
        }
      }
    }

    // If no video was drawn (audio-only mode or empty segment)
    if (!hasDrawnAnyVideo) {
      ctx.fillStyle = '#0f1117';
      ctx.fillRect(0, 0, width, height);

      // Title & Subtitle
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 24px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎵 Voiceover Audio Mode', width / 2, height / 2 - 60);

      if (audioTrack && !hiddenTracks.has('audio_1')) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = '16px Inter, sans-serif';
        const audioTitle =
          audioTrack.fileName.length > 45
            ? `${audioTrack.fileName.substring(0, 42)}...`
            : audioTrack.fileName;
        ctx.fillText(
          `${audioTitle} (${formatSecondsToMMSS(currentTime)} / ${formatSecondsToMMSS(totalDuration)})`,
          width / 2,
          height / 2 - 20
        );

        // Animated sound wave bars on canvas
        const numBars = 48;
        const barWidth = 8;
        const gap = 6;
        const totalW = numBars * (barWidth + gap);
        const startX = (width - totalW) / 2;
        const centerY = height / 2 + 40;

        ctx.fillStyle = isPlaying ? '#22c55e' : '#334155';
        for (let i = 0; i < numBars; i++) {
          const factor = isPlaying ? Math.sin(currentTime * 8 + i * 0.45) : Math.sin(i * 0.4);
          const barHeight = Math.max(8, Math.abs(factor) * 55);
          ctx.fillRect(startX + i * (barWidth + gap), centerY - barHeight / 2, barWidth, barHeight);
        }
      }
    }

    // Finally, draw Subtitle on top if visible
    if (!hiddenTracks.has('subtitle') && currentSubtitle) {
      drawCanvasSubtitle(ctx, currentSubtitle.text, width, height, aspectRatio === '9:16');
    }
  }, [
    mappedTimelineClips,
    currentSubtitle,
    aspectRatio,
    isPlaying,
    currentTime,
    audioTrack,
    totalDuration,
    tracks,
    hiddenTracks,
    renderTrigger,
  ]);

  // Multi-track Audio Playback Sync
  useEffect(() => {
    const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

    if (!isPlaying) {
      secondaryAudioRefs.current.forEach((el) => {
        if (!el.paused) el.pause();
      });
      return;
    }

    audioClips.forEach((seg) => {
      const trackId = seg.trackId || 'audio_1';
      const isMuted = hiddenTracks.has(trackId) || seg.isMuted || masterMuted;

      // Primary voiceover audio on audio_1 is handled by audioRef
      if (trackId === 'audio_1' && seg.fileName === audioTrack?.fileName) {
        return;
      }

      const audioUrl =
        seg.streamUrl ||
        (projectId && seg.filePath
          ? `${API_BASE_URL}/projects/${projectId}/media/${encodeURIComponent(seg.fileName)}`
          : '');

      if (!audioUrl) return;

      let el = secondaryAudioRefs.current.get(seg.id);
      if (!el) {
        el = new Audio(audioUrl);
        secondaryAudioRefs.current.set(seg.id, el);
      }

      const isActive = currentTime >= seg.startSeconds && currentTime < seg.startSeconds + seg.duration;
      if (isActive && !isMuted) {
        const expectedTime = seg.sourceOffsetSeconds + (currentTime - seg.startSeconds);
        if (Math.abs(el.currentTime - expectedTime) > 0.3) {
          el.currentTime = Math.max(0, expectedTime);
        }
        el.volume = Math.max(0, Math.min(1, masterVolume * (seg.volume || 1)));
        el.playbackRate = seg.speed || 1;
        if (el.paused) {
          el.play().catch(() => {});
        }
      } else {
        if (!el.paused) el.pause();
      }
    });
  }, [
    isPlaying,
    currentTime,
    audioClips,
    hiddenTracks,
    masterVolume,
    masterMuted,
    projectId,
    audioTrack,
  ]);

  // Cleanup secondary audios & video elements on unmount
  useEffect(() => {
    return () => {
      secondaryAudioRefs.current.forEach((el) => el.pause());
      secondaryAudioRefs.current.clear();
      videoCacheRef.current.forEach((el) => el.pause());
      videoCacheRef.current.clear();
    };
  }, []);

  // Sync Volume & Mute to Primary Audio Element based on current active clip
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (masterMuted || hiddenTracks.has('audio_1') || !currentActiveAudioClip || currentActiveAudioClip.isMuted) {
      audio.muted = true;
    } else {
      audio.muted = false;
      const effectiveVol = Math.max(0, Math.min(1, masterVolume * (currentActiveAudioClip.volume || 1)));
      audio.volume = effectiveVol;
      audio.playbackRate = currentActiveAudioClip.speed || 1;
    }
  }, [masterMuted, masterVolume, currentActiveAudioClip, hiddenTracks]);

  // Master Seek Handler: Updates currentTime & aligns audio element immediately
  const handleSeek = useCallback(
    (newTime: number) => {
      const clamped = Math.max(0, Math.min(newTime, totalDuration));
      setCurrentTime(clamped);
      const audio = audioRef.current;
      if (audio && resolvedAudioUrl) {
        const seg = audioClips.find((c) => clamped >= c.startSeconds && clamped < c.startSeconds + c.duration);
        if (seg) {
          const targetAudioTime = seg.sourceOffsetSeconds + (clamped - seg.startSeconds);
          audio.currentTime = Math.max(0, targetAudioTime);
        } else {
          audio.currentTime = clamped;
        }
      }
    },
    [totalDuration, resolvedAudioUrl, audioClips]
  );

  // Master Play / Pause Toggle
  const handleTogglePlay = useCallback(() => {
    const nextState = !isPlaying;
    setIsPlaying(nextState);

    const audio = audioRef.current;
    if (nextState) {
      if (audio && resolvedAudioUrl && !hiddenTracks.has('audio')) {
        const seg = audioClips.find((c) => currentTime >= c.startSeconds && currentTime < c.startSeconds + c.duration);
        if (seg) {
          const targetAudioTime = seg.sourceOffsetSeconds + (currentTime - seg.startSeconds);
          audio.currentTime = Math.max(0, targetAudioTime);
          audio.play().catch((err) => console.warn('Audio play error:', err));
        } else if (audioClips.length === 0) {
          audio.currentTime = currentTime;
          audio.play().catch((err) => console.warn('Audio play error:', err));
        }
      }
    } else {
      if (audio) {
        audio.pause();
      }
    }
  }, [isPlaying, currentTime, resolvedAudioUrl, audioClips, hiddenTracks]);

  // Play / Pause Animation Loop
  const handleTick = useCallback(
    (now: number) => {
      if (!lastPlayTimestampRef.current) {
        lastPlayTimestampRef.current = now;
      }
      const delta = (now - lastPlayTimestampRef.current) / 1000;
      lastPlayTimestampRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + delta;
        if (next >= totalDuration && totalDuration > 0) {
          setIsPlaying(false);
          if (audioRef.current) audioRef.current.pause();
          return 0;
        }

        // Align audio if playing
        const audio = audioRef.current;
        if (audio && resolvedAudioUrl && !audio.paused && !hiddenTracks.has('audio')) {
          const seg = audioClips.find((c) => next >= c.startSeconds && next < c.startSeconds + c.duration);
          if (seg) {
            const expectedTime = seg.sourceOffsetSeconds + (next - seg.startSeconds);
            if (Math.abs(audio.currentTime - expectedTime) > 0.25) {
              audio.currentTime = expectedTime;
            }
          } else {
            // Gap in audio
            audio.pause();
          }
        }

        return next;
      });

      playAnimFrameRef.current = requestAnimationFrame(handleTick);
    },
    [totalDuration, resolvedAudioUrl, audioClips, hiddenTracks]
  );

  useEffect(() => {
    if (isPlaying) {
      lastPlayTimestampRef.current = null;
      playAnimFrameRef.current = requestAnimationFrame(handleTick);
    } else {
      if (playAnimFrameRef.current) {
        cancelAnimationFrame(playAnimFrameRef.current);
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
    }
    return () => {
      if (playAnimFrameRef.current) {
        cancelAnimationFrame(playAnimFrameRef.current);
      }
    };
  }, [isPlaying, handleTick]);

  // Split Clip at current playhead (Video or Audio)
  const handleSplit = useCallback(() => {
    if (selectedItem?.type === 'audio') {
      const seg = audioClips.find(
        (c) => c.id === selectedItem.id && currentTime > c.startSeconds + 0.3 && currentTime < c.startSeconds + c.duration - 0.3
      );
      if (!seg) return;

      const dur1 = Math.round((currentTime - seg.startSeconds) * 10) / 10;
      const dur2 = Math.round((seg.duration - dur1) * 10) / 10;

      const seg1: AudioClipSegment = { ...seg, duration: dur1 };
      const seg2: AudioClipSegment = {
        ...seg,
        id: `audio_split_${Date.now()}`,
        startSeconds: seg.startSeconds + dur1,
        sourceOffsetSeconds: seg.sourceOffsetSeconds + dur1,
        duration: dur2,
      };

      const idx = audioClips.findIndex((c) => c.id === seg.id);
      const updated = [...audioClips];
      updated.splice(idx, 1, seg1, seg2);
      setAudioClips(updated);
      setSelectedItem({ type: 'audio', id: seg2.id });
      return;
    }

    if (selectedItem?.type === 'video' || currentActiveClip) {
      const clip = selectedVideoClip || currentActiveClip;
      if (!clip) return;
      const clipStart = clip.startSeconds;
      const splitPoint = currentTime - clipStart;

      if (splitPoint <= 0.3 || clip.duration - splitPoint <= 0.3) return;

      const clip1Duration = Math.round(splitPoint * 10) / 10;
      const clip2Duration = Math.round((clip.duration - splitPoint) * 10) / 10;

      const clipIndex = timelineClips.findIndex((c) => c.id === clip.id);
      if (clipIndex === -1) return;

      const clip1: TimelineClip = { ...clip, duration: clip1Duration };
      const clip2: TimelineClip = {
        ...clip,
        id: `clip_split_${Date.now()}`,
        startSeconds: clip.startSeconds + clip1Duration,
        sourceOffsetSeconds: (clip.sourceOffsetSeconds || 0) + clip1Duration,
        duration: clip2Duration,
      };

      const newClips = [...timelineClips];
      newClips.splice(clipIndex, 1, clip1, clip2);
      setTimelineClips(newClips);
      setSelectedItem({ type: 'video', id: clip2.id });
    }
  }, [selectedItem, selectedVideoClip, currentActiveClip, currentTime, audioClips, timelineClips]);

  // Delete selected item (Video clip, Audio segment, or Subtitle)
  const handleDelete = useCallback(() => {
    if (!selectedItem) return;

    if (selectedItem.type === 'video') {
      setTimelineClips((prev) => prev.filter((c) => c.id !== selectedItem.id));
      setSelectedItem(null);
    } else if (selectedItem.type === 'audio') {
      setAudioClips((prev) => prev.filter((c) => c.id !== selectedItem.id));
      setSelectedItem(null);
    } else if (selectedItem.type === 'subtitle') {
      setSubtitles((prev) => prev.filter((s) => String(s.id) !== selectedItem.id));
      setSelectedItem(null);
    }
  }, [selectedItem]);

  // Keyboard Shortcuts: Space, +, -, S, Ctrl+B, Delete
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        setZoom((prev) => Math.min(150, prev * 1.3));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoom((prev) => Math.max(0.5, prev * 0.7));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleSplit();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSplit();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDelete();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleTogglePlay, handleSplit, handleDelete]);

  // Mouse Wheel Zoom centered on cursor position (Alt + Wheel or Ctrl + Wheel)
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const cursorX = e.clientX - rect.left + el.scrollLeft;
        const timeAtCursor = cursorX / zoom;

        const zoomFactor = e.deltaY < 0 ? 1.25 : 0.8;
        const newZoom = Math.max(0.5, Math.min(150, zoom * zoomFactor));

        setZoom(newZoom);

        requestAnimationFrame(() => {
          el.scrollLeft = timeAtCursor * newZoom - (e.clientX - rect.left);
        });
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoom]);

  // Playhead scrubber pointer drag
  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const ruler = e.currentTarget;
    const rect = ruler.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const newTime = Math.max(0, Math.min(clickX / zoom, totalDuration));
    handleSeek(newTime);
    setDraggingPlayhead(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (draggingPlayhead && timelineScrollRef.current) {
        const rect = timelineScrollRef.current.getBoundingClientRect();
        const offsetX = e.clientX - rect.left + timelineScrollRef.current.scrollLeft;
        const newTime = Math.max(0, Math.min(offsetX / zoom, totalDuration));
        handleSeek(newTime);
      }

      if (movingClip) {
        const deltaX = e.clientX - movingClip.startX;
        const deltaSeconds = deltaX / zoom;
        const newStart = Math.max(0, Math.round((movingClip.originalStart + deltaSeconds) * 10) / 10);
        if (movingClip.type === 'video') {
          setTimelineClips((prev) =>
            prev.map((c) => (c.id === movingClip.id ? { ...c, startSeconds: newStart } : c))
          );
        } else if (movingClip.type === 'audio') {
          setAudioClips((prev) =>
            prev.map((a) => (a.id === movingClip.id ? { ...a, startSeconds: newStart } : a))
          );
        }
      }

      if (resizingClip) {
        const deltaX = e.clientX - resizingClip.startX;
        const deltaSeconds = deltaX / zoom;

        if (resizingClip.type === 'video') {
          const newDuration = Math.max(
            0.5,
            resizingClip.originalDuration + (resizingClip.edge === 'right' ? deltaSeconds : -deltaSeconds)
          );
          setTimelineClips((prev) =>
            prev.map((c) => (c.id === resizingClip.id ? { ...c, duration: Math.round(newDuration * 10) / 10 } : c))
          );
        } else if (resizingClip.type === 'audio') {
          if (resizingClip.edge === 'right') {
            const newDuration = Math.max(0.5, resizingClip.originalDuration + deltaSeconds);
            setAudioClips((prev) =>
              prev.map((c) => (c.id === resizingClip.id ? { ...c, duration: Math.round(newDuration * 10) / 10 } : c))
            );
          } else {
            const shift = Math.min(deltaSeconds, resizingClip.originalDuration - 0.5);
            setAudioClips((prev) =>
              prev.map((c) =>
                c.id === resizingClip.id
                  ? {
                      ...c,
                      startSeconds: Math.max(0, resizingClip.originalStart + shift),
                      sourceOffsetSeconds: Math.max(0, (resizingClip.originalOffset || 0) + shift),
                      duration: Math.max(0.5, resizingClip.originalDuration - shift),
                    }
                  : c
              )
            );
          }
        }
      }
    };

    const handleMouseUp = () => {
      if (draggingPlayhead) setDraggingPlayhead(false);
      if (movingClip) setMovingClip(null);
      if (resizingClip) setResizingClip(null);
    };

    if (draggingPlayhead || resizingClip || movingClip) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingPlayhead, resizingClip, movingClip, zoom, totalDuration, handleSeek]);

  // Timeline Clip Reorder (Drag & Drop)
  const handleClipDragStart = (idx: number) => {
    setDraggedClipIndex(idx);
  };

  const handleClipDragOver = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    if (draggedClipIndex === null || draggedClipIndex === targetIdx) return;
    const updated = [...timelineClips];
    const [moved] = updated.splice(draggedClipIndex, 1);
    updated.splice(targetIdx, 0, moved);
    setTimelineClips(updated);
    setDraggedClipIndex(targetIdx);
  };

  // Import files from computer into Media Pool (reading actual video/audio metadata duration)
  const handleImportFiles = (files: FileList | File[]) => {
    const newItems: ImportedMediaItem[] = [];
    Array.from(files).forEach((file, i) => {
      const objectUrl = URL.createObjectURL(file);
      const lowerName = file.name.toLowerCase();
      let type: 'image' | 'video' | 'audio' = 'image';
      let duration = 4;

      if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(lowerName)) {
        type = 'audio';
        duration = 10;
      } else if (file.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(lowerName)) {
        type = 'video';
        duration = 5;
      }

      const itemId = `imp_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
      newItems.push({
        id: itemId,
        name: file.name,
        type,
        url: objectUrl,
        duration,
        size: file.size,
      });

      if (type === 'video' || type === 'audio') {
        const probeEl = document.createElement(type);
        probeEl.preload = 'metadata';
        probeEl.src = objectUrl;
        probeEl.onloadedmetadata = () => {
          const actualDur = Number.isFinite(probeEl.duration) && probeEl.duration > 0
            ? Math.round(probeEl.duration * 10) / 10
            : duration;
          setImportedMedia((prev) =>
            prev.map((m) => (m.id === itemId ? { ...m, duration: actualDur } : m))
          );
        };
      }
    });

    setImportedMedia((prev) => [...prev, ...newItems]);
  };

  // Shared helper to place an imported/scene media item onto a specific timeline track
  const addMediaItemToTimeline = (
    item: {
      name: string;
      url: string;
      type: 'image' | 'video' | 'audio';
      duration?: number;
      filePath?: string;
    },
    startSeconds: number,
    explicitTrackId?: string
  ) => {
    if (item.type === 'audio') {
      const targetTrackId =
        explicitTrackId && explicitTrackId.startsWith('audio')
          ? explicitTrackId
          : tracks.some((t) => t.id === 'audio_2')
          ? 'audio_2'
          : 'audio_1';
      const newAudioSeg: AudioClipSegment = {
        id: `audio_imp_${Date.now()}`,
        fileName: item.name,
        filePath: item.filePath || '',
        streamUrl: item.url,
        startSeconds,
        duration: item.duration || 10,
        sourceOffsetSeconds: 0,
        volume: 1,
        speed: 1,
        fadeIn: 0,
        fadeOut: 0,
        isMuted: false,
        trackId: targetTrackId,
      };
      setAudioClips((prev) => [...prev, newAudioSeg]);
      setSelectedItem({ type: 'audio', id: newAudioSeg.id });
    } else {
      const targetTrackId =
        explicitTrackId && explicitTrackId.startsWith('video')
          ? explicitTrackId
          : timelineClips.length > 0 && tracks.some((t) => t.id === 'video_2')
          ? 'video_2'
          : 'video_1';
      const newClip: TimelineClip = {
        id: `clip_imp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        originalName: item.name,
        fileName: item.name,
        filePath: item.filePath || '',
        previewUrl: item.url,
        mediaType: item.type === 'video' ? 'video' : 'image',
        duration: item.duration || 4,
        startSeconds,
        sourceOffsetSeconds: 0,
        trackId: targetTrackId,
        fitMode: 'cover',
        transition: 'none',
      };
      setTimelineClips((prev) => [...prev, newClip]);
      setSelectedItem({ type: 'video', id: newClip.id });
    }
  };

  // Add an item from Media Bin directly to timeline
  const handleAddMediaToTimeline = (item: {
    name: string;
    url: string;
    type: 'image' | 'video' | 'audio';
    duration?: number;
    filePath?: string;
  }) => {
    addMediaItemToTimeline(item, currentTime);
  };

  // Handle Drag & Drop from Media Bin onto a specific track
  const handleTrackDrop = (
    e: React.DragEvent,
    targetTrackId: string,
    targetTrackType: 'video' | 'audio' | 'subtitle'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOverTimeline(false);
    try {
      const dataStr = e.dataTransfer.getData('media_item');
      if (!dataStr) return;
      const item = JSON.parse(dataStr);

      const timelineEl = timelineScrollRef.current;
      if (!timelineEl) return;
      const rect = timelineEl.getBoundingClientRect();
      const dropX = e.clientX - rect.left + timelineEl.scrollLeft;
      const dropTime = Math.max(0, Math.round((dropX / zoom) * 10) / 10);

      const normalizedItem =
        targetTrackType === 'audio' && item.type !== 'audio'
          ? { ...item, type: 'audio' as const }
          : item;
      addMediaItemToTimeline(normalizedItem, dropTime, targetTrackId);
    } catch (err) {
      console.warn('Track drop error:', err);
    }
  };

  // Handle Drag & Drop from Media Bin onto general Timeline area
  const handleTimelineDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverTimeline(false);
    try {
      const dataStr = e.dataTransfer.getData('media_item');
      if (!dataStr) return;
      const item = JSON.parse(dataStr);

      const timelineEl = timelineScrollRef.current;
      if (!timelineEl) return;
      const rect = timelineEl.getBoundingClientRect();
      const dropX = e.clientX - rect.left + timelineEl.scrollLeft;
      const dropTime = Math.max(0, Math.round((dropX / zoom) * 10) / 10);

      addMediaItemToTimeline(item, dropTime);
    } catch (err) {
      console.warn('Drop timeline error:', err);
    }
  };

  // Auto-fit clip durations to match audio duration
  const handleAutoFitDurationToAudio = () => {
    if (!audioTrack || audioTrack.durationSeconds <= 0 || timelineClips.length === 0) return;
    const durationPerScene = audioTrack.durationSeconds / timelineClips.length;
    const roundedDuration = Math.round(durationPerScene * 10) / 10;
    setTimelineClips((prev) =>
      prev.map((c) => ({
        ...c,
        duration: roundedDuration,
      }))
    );
  };

  // Start FFmpeg Render & Export to project final_video.mp4
  const handleStartExport = async () => {
    if (isExporting) return;

    setIsExporting(true);
    setExportProgress(5);
    setExportStage('rendering');
    setExportLogs(['Khởi động tiến trình ghép video chuẩn CapCut...']);
    setExportFinished(false);
    setExportError(null);
    setExportedVideoUrl(null);

    const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    const renderUrl = `${API_BASE_URL}/tools/render-slideshow`;

    try {
      const response = await fetch(renderUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: timelineClips.map((c) => ({
            filePath: c.filePath,
            duration: c.duration,
          })),
          audioFilePath: audioTrack ? audioTrack.filePath : null,
          resolution,
          fps,
          outputFilename: targetStep === 'final_video' ? `final_${Date.now()}.mp4` : `slideshow_${Date.now()}.mp4`,
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || 'Lỗi khi khởi chạy render');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      let renderedOutputPath: string | null = null;

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.substring(6));

                if (data.type === 'start') {
                  setExportLogs((prev) => [...prev, `🚀 ${data.message}`]);
                } else if (data.type === 'log') {
                  setExportLogs((prev) => [...prev, data.message]);
                } else if (data.type === 'progress') {
                  setExportProgress(Math.min(95, Math.round(data.percent || 0)));
                } else if (data.type === 'complete') {
                  renderedOutputPath = data.outputPath;
                  setExportProgress(98);
                  setExportLogs((prev) => [...prev, `✅ Hoàn tất render: ${data.outputPath}`]);
                } else if (data.type === 'error') {
                  throw new Error(data.message || 'Render thất bại');
                }
              } catch (e: any) {
                // Ignore parse errors on partial SSE chunks
              }
            }
          }
        }
      }

      if (!renderedOutputPath) {
        throw new Error('Không nhận được file video sau render');
      }

      // Step 2: Auto save to project as final_video.mp4
      setExportStage('saving');
      setExportLogs((prev) => [...prev, '📁 Đang lưu video vào thư mục dự án (final_video.mp4)...']);

      await saveToProjectMutation.mutateAsync({
        sourceVideoPath: renderedOutputPath,
        projectId,
        asFinalVideo: targetStep === 'final_video',
      });

      setExportProgress(100);
      setExportStage('completed');
      setExportFinished(true);
      setExportedVideoUrl(`${API_BASE_URL}/projects/${projectId}/media/final_video.mp4?t=${Date.now()}`);
      setExportLogs((prev) => [...prev, '🎉 Video thành phẩm đã được lưu và cập nhật hoàn tất!']);

      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      console.error('Export video error:', err);
      setExportError(err.message || 'Lỗi không xác định khi xuất video');
      setExportStage('error');
      setExportLogs((prev) => [...prev, `❌ Lỗi: ${err.message}`]);
    } finally {
      setIsExporting(false);
    }
  };

  // Adaptive ruler tick interval based on zoom scale
  const tickInterval = useMemo(() => {
    if (zoom >= 50) return 1;
    if (zoom >= 20) return 5;
    if (zoom >= 8) return 15;
    if (zoom >= 3) return 30;
    if (zoom >= 1) return 60;
    if (zoom >= 0.5) return 120;
    return 300;
  }, [zoom]);

  if (!isOpen) return null;

  // Floating Minimized Dock Widget (Chạy ẩn)
  if (isMinimized) {
    return (
      <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3.5 px-4 py-3 rounded-2xl bg-[#14151a]/95 backdrop-blur-md border border-studio-700 shadow-2xl text-white animate-in slide-in-from-bottom duration-300">
        <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 shadow-lg shadow-indigo-600/30">
          <Film className="w-5 h-5 text-white animate-pulse" />
          {isExporting && (
            <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full border-2 border-[#14151a] animate-ping" />
          )}
        </div>

        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white">CapCut Studio (Đang chạy ẩn)</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-studio-800 text-sky-400 font-mono">
              {formatSecondsToMMSS(currentTime)} / {formatSecondsToMMSS(totalDuration)}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            {isExporting
              ? `Đang xuất video... ${exportProgress}%`
              : exportFinished
              ? '✅ Đã xuất video hoàn tất'
              : 'Dự án: ' + projectTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 ml-2 border-l border-studio-800 pl-3">
          <button
            onClick={() => setIsMinimized(false)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-all"
            title="Mở lại giao diện đầy đủ"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Mở lại</span>
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition-colors"
            title="Đóng modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Full CapCut Modal
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 md:p-4 select-none">
      {/* Hidden audio element for preview synchronization */}
      {resolvedAudioUrl && (
        <audio
          ref={audioRef}
          src={resolvedAudioUrl}
          preload="auto"
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onError={(e) => {
            console.warn('Audio playback error:', e);
          }}
        />
      )}

      {/* Hidden file input for importing external media */}
      <input
        type="file"
        ref={fileInputRef}
        multiple
        accept="image/*,video/*,audio/*"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      <div className="relative w-full h-[96vh] max-w-[98vw] bg-[#121316] rounded-2xl border border-[#25272e] shadow-2xl flex flex-col overflow-hidden text-slate-200">
        {/* ===================== TOP HEADER BAR ===================== */}
        <div className="h-12 border-b border-[#22242b] bg-[#16171c] px-4 flex items-center justify-between shrink-0">
          {/* Left branding & project info */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center shadow-md">
                <Film className="w-4 h-4 text-white" />
              </div>
              <span className="font-bold text-sm tracking-wide text-white">CapCut Studio</span>
            </div>
            <span className="text-[#3a3d47]">|</span>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-300 max-w-[200px] truncate" title={projectTitle}>
                {projectTitle}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                {targetStep === 'final_video' ? 'final_video.mp4' : 'raw_slideshow.mp4'}
              </span>
            </div>
          </div>

          {/* Center Format & Aspect controls */}
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-[#1c1e24] p-1 rounded-xl border border-[#2c2f38]">
              <button
                onClick={() => setAspectRatio('16:9')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                  aspectRatio === '16:9' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                16:9 Ngang
              </button>
              <button
                onClick={() => setAspectRatio('9:16')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                  aspectRatio === '9:16' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                9:16 Dọc (TikTok)
              </button>
              <button
                onClick={() => setAspectRatio('1:1')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                  aspectRatio === '1:1' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                1:1 Vuông
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#1c1e24] border border-[#2c2f38] text-xs font-mono text-sky-400">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{formatSecondsToMMSS(currentTime)}</span>
              <span className="text-slate-600">/</span>
              <span className="text-slate-400">{formatSecondsToMMSS(totalDuration)}</span>
            </div>
          </div>

          {/* Right Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsMinimized(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#20222a] hover:bg-[#282a35] text-slate-300 text-xs font-medium transition-colors border border-[#2f323e]"
              title="Chạy ẩn xuống thanh mini dock để làm việc khác"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chạy ẩn</span>
            </button>

            <button
              onClick={handleStartExport}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/30 transition-all hover:scale-[1.02] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? `Đang Xuất (${exportProgress}%)` : 'Xuất Final Video'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-[#252833] transition-colors ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ===================== MAIN 3-COLUMN WORKSPACE ===================== */}
        <div className="flex-1 flex overflow-hidden">
          {/* 1. LEFT PANEL: Media Bin & Assets with IMPORT */}
          <div className="w-72 md:w-80 border-r border-[#22242b] bg-[#141519] flex flex-col shrink-0">
            {/* Nav Tabs */}
            <div className="flex items-center border-b border-[#22242b] px-2 py-1.5 gap-1 bg-[#16171c]">
              <button
                onClick={() => setActiveLeftTab('media')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  activeLeftTab === 'media' ? 'bg-[#22242e] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Film className="w-3.5 h-3.5 text-indigo-400" />
                <span>Media</span>
              </button>
              <button
                onClick={() => setActiveLeftTab('audio')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  activeLeftTab === 'audio' ? 'bg-[#22242e] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Music className="w-3.5 h-3.5 text-emerald-400" />
                <span>Audio</span>
              </button>
              <button
                onClick={() => setActiveLeftTab('captions')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  activeLeftTab === 'captions' ? 'bg-[#22242e] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Type className="w-3.5 h-3.5 text-sky-400" />
                <span>Phụ đề</span>
              </button>
              <button
                onClick={() => setActiveLeftTab('transitions')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  activeLeftTab === 'transitions' ? 'bg-[#22242e] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Hiệu ứng</span>
              </button>
            </div>

            {/* Tab Body Content */}
            <div className="flex-1 overflow-y-auto p-3 space-y-4 custom-scrollbar">
              {activeLeftTab === 'media' && (
                <div className="space-y-4">
                  {/* CapCut-style Big Import Box */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        handleImportFiles(e.dataTransfer.files);
                      }
                    }}
                    className="p-4 rounded-xl border border-dashed border-[#3a3d4d] hover:border-indigo-500 bg-[#171922] hover:bg-[#1c1f2b] cursor-pointer transition-all text-center group"
                  >
                    <div className="w-10 h-10 rounded-full bg-indigo-600/20 group-hover:bg-indigo-600/30 text-indigo-400 flex items-center justify-center mx-auto mb-2 transition-transform group-hover:scale-110">
                      <Plus className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-white block">Import File Bên Ngoài</span>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Kéo thả ảnh, video, âm thanh từ máy tính vào đây
                    </p>
                  </div>

                  {/* Imported Media Pool Section (if any) */}
                  {importedMedia.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-semibold text-emerald-400">File Đã Nhập ({importedMedia.length})</span>
                        <span className="text-[10px] text-slate-500">Kéo xuống timeline</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {importedMedia.map((item) => (
                          <div
                            key={item.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'media_item',
                                JSON.stringify({
                                  type: item.type,
                                  name: item.name,
                                  url: item.url,
                                  duration: item.duration,
                                })
                              );
                            }}
                            className="group relative rounded-xl overflow-hidden border border-[#292b36] hover:border-indigo-500 bg-[#1a1b22] cursor-grab active:cursor-grabbing transition-all"
                          >
                            <div className="aspect-video w-full bg-black/70 relative flex items-center justify-center overflow-hidden">
                              {item.type === 'image' ? (
                                <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                              ) : item.type === 'audio' ? (
                                <Music className="w-6 h-6 text-emerald-400" />
                              ) : (
                                <video
                                  src={item.url}
                                  muted
                                  preload="metadata"
                                  className="w-full h-full object-cover"
                                />
                              )}

                              {/* Hover Quick Add Button */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAddMediaToTimeline({
                                    name: item.name,
                                    url: item.url,
                                    type: item.type,
                                    duration: item.duration,
                                  });
                                }}
                                className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
                                title="Thêm ngay vào timeline"
                              >
                                <span className="flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 text-[10px] font-bold">
                                  <Plus className="w-3 h-3" /> Add
                                </span>
                              </button>

                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-emerald-300">
                                {item.duration >= 60 ? formatSecondsToMMSS(item.duration) : `${item.duration}s`}
                              </span>
                            </div>
                            <div className="p-1.5 text-[10px] font-medium text-slate-300 truncate">{item.name}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Project Scenes Section */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-semibold text-slate-300">Phân cảnh dự án ({timelineClips.length})</span>
                      <button
                        onClick={handleAutoFitDurationToAudio}
                        disabled={!audioTrack || timelineClips.length === 0}
                        title="Tự động chia đều thời lượng ảnh khớp với file voiceover"
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium hover:underline disabled:opacity-40"
                      >
                        Dàn đều theo Audio
                      </button>
                    </div>

                    {isLoadingScenes ? (
                      <div className="text-center py-6 text-xs text-slate-500">Đang quét phân cảnh...</div>
                    ) : timelineClips.length === 0 && importedMedia.length === 0 ? (
                      <div className="text-center py-8 px-4 rounded-xl border border-dashed border-[#2d303b] text-slate-500">
                        <Film className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p className="text-xs">Chưa có ảnh phân cảnh trong scenes/</p>
                        <p className="text-[10px] text-indigo-400 mt-1 font-medium">
                          Bấm nút Import ở trên để nạp ảnh/video từ máy tính
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {timelineClips.map((clip, idx) => (
                          <div
                            key={clip.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'media_item',
                                JSON.stringify({
                                  type: 'image',
                                  name: clip.fileName,
                                  url: clip.previewUrl,
                                  duration: clip.duration,
                                  filePath: clip.filePath,
                                })
                              );
                            }}
                            onClick={() => {
                              setSelectedItem({ type: 'video', id: clip.id });
                              if (clip.duration > 0) {
                                const match = mappedTimelineClips.find((m) => m.id === clip.id);
                                if (match) handleSeek(match.startSeconds);
                              }
                            }}
                            className={`group relative rounded-xl overflow-hidden border bg-[#1a1b22] cursor-grab active:cursor-grabbing transition-all ${
                              selectedItem?.type === 'video' && selectedItem?.id === clip.id
                                ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                                : 'border-[#292b36] hover:border-slate-500'
                            }`}
                          >
                            <div className="aspect-video w-full bg-black/60 relative">
                              <img src={clip.previewUrl} alt={clip.fileName} className="w-full h-full object-cover" />
                              <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                                #{idx + 1}
                              </span>
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-sky-300">
                                {clip.duration}s
                              </span>
                            </div>
                            <div className="p-1.5 text-[11px] font-medium text-slate-300 truncate">{clip.fileName}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeLeftTab === 'audio' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-300">Âm thanh lồng tiếng (Voiceover)</div>
                  {audioTrack ? (
                    <div className="p-3 rounded-xl bg-[#1a1b22] border border-[#292b36] space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                          <Music className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-semibold text-white truncate">{audioTrack.fileName}</h4>
                          <span className="text-[11px] text-slate-400 font-mono">
                            Thời lượng: {formatSecondsToMMSS(audioTrack.durationSeconds)} ({audioTrack.durationSeconds.toFixed(1)}s)
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1 border-t border-[#292b36]">
                        <button
                          onClick={() => setMasterMuted((prev) => !prev)}
                          className="p-1.5 rounded-lg bg-[#22242e] text-slate-300 hover:text-white"
                          title={masterMuted ? 'Bật âm' : 'Tắt âm'}
                        >
                          {masterMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                        </button>
                        <input
                          type="range"
                          min="0"
                          max="2"
                          step="0.05"
                          value={masterMuted ? 0 : masterVolume}
                          onChange={(e) => {
                            setMasterVolume(parseFloat(e.target.value));
                            if (masterMuted) setMasterMuted(false);
                          }}
                          className="w-full accent-indigo-500 h-1.5 bg-[#2d303b] rounded-lg cursor-pointer"
                        />
                        <span className="text-[10px] font-mono text-slate-400 w-9 text-right">
                          {Math.round(masterVolume * 100)}%
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-10 px-4 rounded-xl border border-dashed border-[#2d303b] text-slate-500">
                      <Music className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p className="text-xs">Dự án chưa có file âm thanh audio.mp3</p>
                    </div>
                  )}
                </div>
              )}

              {activeLeftTab === 'captions' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-300">
                    Phụ đề SRT ({subtitles.length} câu)
                  </div>
                  {subtitles.length === 0 ? (
                    <div className="text-center py-10 px-4 rounded-xl border border-dashed border-[#2d303b] text-slate-500">
                      <Type className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p className="text-xs">Không tìm thấy file subtitles.srt</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                      {subtitles.map((sub) => (
                        <div
                          key={sub.id}
                          onClick={() => {
                            setSelectedItem({ type: 'subtitle', id: String(sub.id) });
                            handleSeek(sub.startSeconds);
                          }}
                          className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                            selectedItem?.type === 'subtitle' && selectedItem?.id === String(sub.id)
                              ? 'bg-indigo-600/20 border-indigo-500 text-white ring-1 ring-indigo-500/50'
                              : currentTime >= sub.startSeconds && currentTime <= sub.endSeconds
                              ? 'bg-indigo-600/10 border-indigo-500 text-white'
                              : 'bg-[#1a1b22] border-[#292b36] text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                            <span>#{sub.id}</span>
                            <span>
                              {formatSecondsToMMSS(sub.startSeconds)} - {formatSecondsToMMSS(sub.endSeconds)}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed">{sub.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeLeftTab === 'transitions' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-300">Hiệu ứng chuyển cảnh</div>
                  <div className="grid grid-cols-2 gap-2">
                    {['none', 'fade', 'zoom'].map((trans) => (
                      <button
                        key={trans}
                        onClick={() => {
                          if (selectedVideoClip) {
                            setTimelineClips((prev) =>
                              prev.map((c) => (c.id === selectedVideoClip.id ? { ...c, transition: trans as any } : c))
                            );
                          }
                        }}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          selectedVideoClip?.transition === trans
                            ? 'bg-indigo-600/15 border-indigo-500 text-white'
                            : 'bg-[#1a1b22] border-[#292b36] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold uppercase">{trans}</div>
                        <span className="text-[10px] text-slate-500">
                          {trans === 'none' ? 'Mặc định (Cắt bén)' : trans === 'fade' ? 'Hòa tan mờ dần' : 'Phóng to nhẹ'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. CENTER PANEL: Video Canvas Player Preview */}
          <div className="flex-1 flex flex-col bg-[#0d0e12] relative overflow-hidden">
            {/* Viewport Area */}
            <div className="flex-1 flex items-center justify-center p-4 overflow-hidden relative">
              <div
                className={`relative shadow-2xl rounded-xl overflow-hidden border border-[#2a2d38] bg-black flex items-center justify-center ${
                  aspectRatio === '16:9'
                    ? 'aspect-video w-[82%] max-w-[850px]'
                    : aspectRatio === '9:16'
                    ? 'aspect-[9/16] h-[92%] max-h-[500px]'
                    : 'aspect-square h-[85%] max-h-[500px]'
                }`}
              >
                <canvas
                  ref={canvasRef}
                  width={aspectRatio === '9:16' ? 1080 : 1920}
                  height={aspectRatio === '9:16' ? 1920 : 1080}
                  className="w-full h-full object-contain"
                />

                {/* Big center play icon if paused */}
                {!isPlaying && (
                  <button
                    onClick={handleTogglePlay}
                    className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 flex items-center justify-center text-white backdrop-blur-sm transition-transform hover:scale-110 shadow-2xl"
                  >
                    <Play className="w-6 h-6 fill-current ml-1" />
                  </button>
                )}
              </div>
            </div>

            {/* Player Transport Bar */}
            <div className="h-12 border-t border-[#22242b] bg-[#14151a] px-6 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => handleSeek(currentTime - 1)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#232530] transition-colors"
                  title="Lùi lại 1 giây"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={handleTogglePlay}
                  className="w-8 h-8 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-600/30 transition-all hover:scale-105"
                  title="Phát / Tạm dừng (Phím Space)"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  onClick={() => handleSeek(currentTime + 1)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#232530] transition-colors"
                  title="Tiến 1 giây"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Center timeline playhead text */}
              <div className="text-xs font-mono text-slate-300">
                <span className="text-indigo-400 font-bold">{formatSecondsToMMSS(currentTime)}</span>
                <span className="text-slate-600 mx-1.5">/</span>
                <span>{formatSecondsToMMSS(totalDuration)}</span>
              </div>

              {/* Right view utilities */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">
                  {currentActiveClip
                    ? `Phân cảnh #${mappedTimelineClips.indexOf(currentActiveClip) + 1}`
                    : audioTrack
                    ? 'Chế độ Audio'
                    : 'Hết video'}
                </span>
              </div>
            </div>
          </div>

          {/* 3. RIGHT PANEL: Inspector & Details (Dynamic by Selected Layer) */}
          <div className="w-64 md:w-72 border-l border-[#22242b] bg-[#141519] flex flex-col shrink-0 overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {selectedItem?.type === 'audio'
                  ? 'Thuộc tính Audio Layer'
                  : selectedItem?.type === 'subtitle'
                  ? 'Thuộc tính Phụ Đề'
                  : selectedItem?.type === 'video'
                  ? 'Thuộc tính Video Layer'
                  : 'Thông tin Dự Án'}
              </h3>
              {selectedItem && (
                <button
                  onClick={() => setSelectedItem(null)}
                  className="text-[10px] text-slate-500 hover:text-slate-300"
                >
                  Bỏ chọn
                </button>
              )}
            </div>

            {/* A. AUDIO LAYER SELECTED */}
            {selectedItem?.type === 'audio' && selectedAudioClip && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <Music className="w-4 h-4" />
                    <span className="text-xs font-bold truncate">{selectedAudioClip.fileName}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 flex justify-between">
                    <span>Vị trí timeline:</span>
                    <span className="text-white">
                      {formatSecondsToMMSS(selectedAudioClip.startSeconds)} →{' '}
                      {formatSecondsToMMSS(selectedAudioClip.startSeconds + selectedAudioClip.duration)}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 flex justify-between">
                    <span>Thời lượng phân đoạn:</span>
                    <span className="text-emerald-400 font-bold">{selectedAudioClip.duration.toFixed(1)}s</span>
                  </div>
                </div>

                {/* Audio Track Selector & Position */}
                <div className="space-y-3 p-3 rounded-xl bg-[#1c1e26] border border-[#2c2f3d]">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 font-semibold block">Rãnh âm thanh (Track):</label>
                    <select
                      value={selectedAudioClip.trackId || 'audio_1'}
                      onChange={(e) => {
                        const newTrackId = e.target.value;
                        setAudioClips((prev) =>
                          prev.map((c) => (c.id === selectedAudioClip.id ? { ...c, trackId: newTrackId } : c))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#252834] border border-[#373a4b] text-xs text-white focus:outline-none focus:border-emerald-500 font-medium"
                    >
                      {tracks
                        .filter((t) => t.type === 'audio')
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Thời điểm bắt đầu:</span>
                      <span className="font-mono text-emerald-400 font-bold">{selectedAudioClip.startSeconds.toFixed(1)}s</span>
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={selectedAudioClip.startSeconds}
                      onChange={(e) => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setAudioClips((prev) =>
                          prev.map((c) => (c.id === selectedAudioClip.id ? { ...c, startSeconds: val } : c))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#252834] border border-[#373a4b] text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Thời lượng (Duration):</span>
                      <span className="font-mono text-emerald-400 font-bold">{selectedAudioClip.duration.toFixed(1)}s</span>
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={selectedAudioClip.duration}
                      onChange={(e) => {
                        const val = Math.max(0.5, parseFloat(e.target.value) || 0.5);
                        setAudioClips((prev) =>
                          prev.map((c) => (c.id === selectedAudioClip.id ? { ...c, duration: val } : c))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#252834] border border-[#373a4b] text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="pt-1 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Vị trí Track:</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => moveTrack(selectedAudioClip.trackId || 'audio_1', -1)}
                        className="px-2 py-0.5 rounded bg-[#2c2f3d] hover:bg-[#35394a] text-slate-300 flex items-center gap-1"
                        title="Đưa rãnh lên trên"
                      >
                        <ArrowUp className="w-3 h-3 text-emerald-400" />
                        <span>Lên</span>
                      </button>
                      <button
                        onClick={() => moveTrack(selectedAudioClip.trackId || 'audio_1', 1)}
                        className="px-2 py-0.5 rounded bg-[#2c2f3d] hover:bg-[#35394a] text-slate-300 flex items-center gap-1"
                        title="Đưa rãnh xuống dưới"
                      >
                        <ArrowDown className="w-3 h-3 text-emerald-400" />
                        <span>Xuống</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Audio Volume Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Âm lượng layer này:</span>
                    </span>
                    <span className="font-mono text-emerald-400 font-bold">
                      {Math.round(selectedAudioClip.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.05"
                    value={selectedAudioClip.volume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setAudioClips((prev) =>
                        prev.map((c) => (c.id === selectedAudioClip.id ? { ...c, volume: val } : c))
                      );
                    }}
                    className="w-full accent-emerald-500 h-1.5 bg-[#2d303b] rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[9px] text-slate-500 font-mono">
                    <span>0% (Tắt)</span>
                    <span>100% (Chuẩn)</span>
                    <span>200% (Kích âm)</span>
                  </div>
                </div>

                {/* Audio Speed */}
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-400">Tốc độ phát đoạn này:</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0.75, 1.0, 1.25, 1.5].map((spd) => (
                      <button
                        key={spd}
                        onClick={() => {
                          setAudioClips((prev) =>
                            prev.map((c) => (c.id === selectedAudioClip.id ? { ...c, speed: spd } : c))
                          );
                        }}
                        className={`py-1 rounded-lg text-xs font-mono font-medium border transition-colors ${
                          selectedAudioClip.speed === spd
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-[#1c1e26] border-[#2c2f3d] text-slate-400 hover:text-white'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Split & Delete Actions */}
                <div className="pt-2 border-t border-[#292b36] space-y-2">
                  <button
                    onClick={handleSplit}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-medium transition-colors"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Cắt Audio tại con trỏ (Phím S)</span>
                  </button>

                  <button
                    onClick={handleDelete}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 text-xs font-medium transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa phân đoạn Audio này (Phím Delete)</span>
                  </button>
                </div>
              </div>
            )}

            {/* B. SUBTITLE LAYER SELECTED */}
            {selectedItem?.type === 'subtitle' && selectedSubtitleCue && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl border border-sky-500/30 bg-sky-950/20 space-y-2">
                  <div className="flex items-center gap-2 text-sky-400">
                    <Type className="w-4 h-4" />
                    <span className="text-xs font-bold">Phụ đề câu #{selectedSubtitleCue.id}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 flex justify-between">
                    <span>Thời gian hiển thị:</span>
                    <span className="text-white">
                      {formatSecondsToMMSS(selectedSubtitleCue.startSeconds)} →{' '}
                      {formatSecondsToMMSS(selectedSubtitleCue.endSeconds)}
                    </span>
                  </div>
                </div>

                {/* Layer Stacking Order in Inspector */}
                <div className="space-y-1.5 p-2.5 rounded-xl bg-[#1c1e26] border border-[#2c2f3d]">
                  <span className="text-xs text-slate-300 font-semibold block">Vị trí Layer Phụ Đề:</span>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      onClick={() => moveTrack('subtitle', -1)}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-[#252834] hover:bg-[#2e3240] text-[11px] text-slate-300 transition-colors"
                      title="Đưa Layer lên trên"
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-sky-400" />
                      <span>Lên trên</span>
                    </button>
                    <button
                      onClick={() => moveTrack('subtitle', 1)}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-[#252834] hover:bg-[#2e3240] text-[11px] text-slate-300 transition-colors"
                      title="Đưa Layer xuống dưới"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-sky-400" />
                      <span>Xuống dưới</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300">Nội dung câu phụ đề:</label>
                  <textarea
                    rows={4}
                    value={selectedSubtitleCue.text}
                    onChange={(e) => {
                      const txt = e.target.value;
                      setSubtitles((prev) =>
                        prev.map((s) => (s.id === selectedSubtitleCue.id ? { ...s, text: txt } : s))
                      );
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#1c1e26] border border-[#2c2f3d] text-xs text-white focus:outline-none focus:border-sky-500 custom-scrollbar leading-relaxed"
                  />
                </div>

                <div className="pt-2 border-t border-[#292b36] space-y-2">
                  <button
                    onClick={handleDelete}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 text-xs font-medium transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa câu phụ đề này</span>
                  </button>
                </div>
              </div>
            )}

            {/* C. VIDEO CLIP LAYER SELECTED */}
            {selectedItem?.type === 'video' && selectedVideoClip && (
              <div className="space-y-4">
                <div className="rounded-xl overflow-hidden border border-[#2b2d38] bg-[#1a1b22]">
                  <div className="aspect-video w-full bg-black">
                    {selectedVideoClip.mediaType === 'video' ? (
                      <video
                        src={selectedVideoClip.previewUrl}
                        muted
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img src={selectedVideoClip.previewUrl} alt={selectedVideoClip.fileName} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="p-2.5">
                    <h4 className="text-xs font-semibold text-white truncate">{selectedVideoClip.fileName}</h4>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {formatSecondsToMMSS(selectedVideoClip.startSeconds || 0)} →{' '}
                      {formatSecondsToMMSS(selectedVideoClip.endSeconds || 0)}
                    </span>
                  </div>
                </div>

                {/* Video Track Selector & Position */}
                <div className="space-y-3 p-3 rounded-xl bg-[#1c1e26] border border-[#2c2f3d]">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 font-semibold block">Rãnh video (Track):</label>
                    <select
                      value={selectedVideoClip.trackId || 'video_1'}
                      onChange={(e) => {
                        const newTrackId = e.target.value;
                        setTimelineClips((prev) =>
                          prev.map((c) => (c.id === selectedVideoClip.id ? { ...c, trackId: newTrackId } : c))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#252834] border border-[#373a4b] text-xs text-white focus:outline-none focus:border-indigo-500 font-medium"
                    >
                      {tracks
                        .filter((t) => t.type === 'video')
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Thời điểm bắt đầu:</span>
                      <span className="font-mono text-indigo-400 font-bold">{(selectedVideoClip.startSeconds || 0).toFixed(1)}s</span>
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={selectedVideoClip.startSeconds || 0}
                      onChange={(e) => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setTimelineClips((prev) =>
                          prev.map((c) => (c.id === selectedVideoClip.id ? { ...c, startSeconds: val } : c))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#252834] border border-[#373a4b] text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Thời lượng hiển thị:</span>
                      <span className="font-mono text-indigo-400 font-bold">{selectedVideoClip.duration}s</span>
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="7200"
                      value={selectedVideoClip.duration}
                      onChange={(e) => {
                        const val = Math.max(0.5, parseFloat(e.target.value) || 0.5);
                        setTimelineClips((prev) =>
                          prev.map((c) => (c.id === selectedVideoClip.id ? { ...c, duration: val } : c))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#252834] border border-[#373a4b] text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="pt-1 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Vị trí Track:</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => moveTrack(selectedVideoClip.trackId || 'video_1', -1)}
                        className="px-2 py-0.5 rounded bg-[#2c2f3d] hover:bg-[#35394a] text-slate-300 flex items-center gap-1"
                        title="Đưa rãnh lên trên"
                      >
                        <ArrowUp className="w-3 h-3 text-indigo-400" />
                        <span>Lên</span>
                      </button>
                      <button
                        onClick={() => moveTrack(selectedVideoClip.trackId || 'video_1', 1)}
                        className="px-2 py-0.5 rounded bg-[#2c2f3d] hover:bg-[#35394a] text-slate-300 flex items-center gap-1"
                        title="Đưa rãnh xuống dưới"
                      >
                        <ArrowDown className="w-3 h-3 text-indigo-400" />
                        <span>Xuống</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Fit Mode */}
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-400">Khung hình (Fit)</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => {
                        setTimelineClips((prev) =>
                          prev.map((c) => (c.id === selectedVideoClip.id ? { ...c, fitMode: 'cover' } : c))
                        );
                      }}
                      className={`py-1.5 rounded-lg text-xs font-medium border ${
                        selectedVideoClip.fitMode !== 'contain'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-[#1a1b22] border-[#292b36] text-slate-400'
                      }`}
                    >
                      Cover (Tràn viền)
                    </button>
                    <button
                      onClick={() => {
                        setTimelineClips((prev) =>
                          prev.map((c) => (c.id === selectedVideoClip.id ? { ...c, fitMode: 'contain' } : c))
                        );
                      }}
                      className={`py-1.5 rounded-lg text-xs font-medium border ${
                        selectedVideoClip.fitMode === 'contain'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-[#1a1b22] border-[#292b36] text-slate-400'
                      }`}
                    >
                      Contain (Đủ góc)
                    </button>
                  </div>
                </div>

                {/* Split & Delete Actions */}
                <div className="pt-2 border-t border-[#292b36] space-y-2">
                  <button
                    onClick={handleSplit}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-medium transition-colors"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Cắt Clip tại con trỏ (Phím S)</span>
                  </button>

                  <button
                    onClick={handleDelete}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 text-xs font-medium transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa phân cảnh khỏi timeline</span>
                  </button>
                </div>
              </div>
            )}

            {/* D. GLOBAL PROJECT STATS (WHEN NOTHING SELECTED) */}
            {!selectedItem && (
              <div className="space-y-3 text-xs text-slate-400">
                <div className="p-3 rounded-xl bg-[#1a1b22] border border-[#292b36] space-y-2">
                  <div className="text-slate-300 font-semibold">Thông số dự án:</div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Độ phân giải:</span>
                    <span className="font-mono text-white">{resolution}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Tỷ lệ:</span>
                    <span className="font-mono text-white">{aspectRatio}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Tốc độ khung hình:</span>
                    <span className="font-mono text-white">{fps} FPS</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Tổng phân cảnh:</span>
                    <span className="font-mono text-white">{timelineClips.length} clips</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Phân đoạn Audio:</span>
                    <span className="font-mono text-emerald-400">{audioClips.length} segments</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Tổng thời lượng:</span>
                    <span className="font-mono text-emerald-400">{formatSecondsToMMSS(totalDuration)}</span>
                  </div>
                </div>

                {/* Layer Stacking Order in Global Details */}
                <div className="p-3 rounded-xl bg-[#161822] border border-[#262838] space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-300">🥞 Thứ tự Layer Trên / Dưới:</span>
                    <span className="text-[10px] text-slate-500">({tracks.length} tracks)</span>
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                    {tracks.map((track, idx) => (
                      <div
                        key={track.id}
                        className="flex items-center justify-between p-1.5 rounded-lg bg-[#1f212c] border border-[#2e3140]"
                      >
                        <div className="flex items-center gap-2 truncate pr-1">
                          <span className="w-4 h-4 rounded bg-[#2c2f3d] text-[10px] flex items-center justify-center font-bold text-slate-300 shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-white font-medium truncate">
                            {track.type === 'subtitle' ? '💬 ' : track.type === 'video' ? '🎬 ' : '🎵 '}
                            {track.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => moveTrack(track.id, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-[#2c2f3d] disabled:opacity-30 text-slate-400 hover:text-white"
                            title="Di chuyển lên trên"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => moveTrack(track.id, 1)}
                            disabled={idx === tracks.length - 1}
                            className="p-1 rounded hover:bg-[#2c2f3d] disabled:opacity-30 text-slate-400 hover:text-white"
                            title="Di chuyển xuống dưới"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => toggleHideTrack(track.id)}
                            className="p-1 rounded hover:bg-[#2c2f3d] text-slate-400 hover:text-white"
                            title={hiddenTracks.has(track.id) ? 'Hiện' : 'Ẩn'}
                          >
                            {hiddenTracks.has(track.id) ? (
                              <EyeOff className="w-3 h-3 text-rose-400" />
                            ) : (
                              <Eye className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#161822] border border-[#262838] space-y-1.5 text-[11px]">
                  <span className="font-bold text-slate-300 block">⌨️ Phím tắt nhanh:</span>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Phát / Tạm dừng:</span>
                    <span className="font-mono text-indigo-400">Space</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Cắt layer chọn:</span>
                    <span className="font-mono text-indigo-400">S / Ctrl+B</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Xóa đoạn chọn:</span>
                    <span className="font-mono text-rose-400">Delete / Backspace</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Zoom in / out:</span>
                    <span className="font-mono text-indigo-400">+ / - hoặc Alt+Lăn chuột</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ===================== BOTTOM TIMELINE EDITOR ===================== */}
        <div className="h-64 border-t border-[#22242b] bg-[#121317] flex flex-col shrink-0 select-none">
          {/* Timeline Toolbar */}
          <div className="h-9 border-b border-[#22242b] bg-[#16171c] px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleSplit}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#22242e] hover:bg-[#2b2d3a] text-slate-300 text-xs font-medium transition-colors"
                title="Cắt layer tại vị trí con trỏ (Phím S hoặc Ctrl+B)"
              >
                <Scissors className="w-3.5 h-3.5 text-indigo-400" />
                <span>Cắt (Split - S)</span>
              </button>

              <button
                onClick={handleDelete}
                disabled={!selectedItem}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#22242e] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 text-xs font-medium disabled:opacity-40 transition-colors"
                title="Xóa layer đang chọn (Phím Delete)"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Xóa (Del)</span>
              </button>

              <div className="h-4 w-[1px] bg-[#2b2d38] mx-1" />

              <button
                onClick={() => handleSeek(0)}
                className="p-1 rounded-lg hover:bg-[#22242e] text-slate-400 hover:text-slate-200 transition-colors"
                title="Về đầu timeline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-[1px] bg-[#2b2d38] mx-1" />

              <button
                onClick={handleAddVideoTrack}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-[11px] font-semibold text-indigo-300 transition-colors"
                title="Thêm một layer Video/Ảnh mới (Overlay)"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Track Video</span>
              </button>

              <button
                onClick={handleAddAudioTrack}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300 transition-colors"
                title="Thêm một rãnh Âm thanh mới (BGM/SFX)"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Track Audio</span>
              </button>

              <span className="text-[11px] text-slate-500 ml-2 hidden md:inline">
                💡 Kéo thả file vào từng Track | ⬆ ⬇ để chỉnh thứ tự Layer
              </span>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setZoom((prev) => Math.max(0.5, prev * 0.7))}
                className="p-1 text-slate-400 hover:text-white rounded hover:bg-[#22242e]"
                title="Thu nhỏ timeline (-)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min="0.5"
                max="150"
                step="0.5"
                value={zoom}
                onChange={(e) => setZoom(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                className="w-24 accent-indigo-500 h-1 bg-[#2b2e38] rounded-lg cursor-pointer"
                title="Tỉ lệ phóng to timeline (Alt + Lăn chuột)"
              />
              <button
                onClick={() => setZoom((prev) => Math.min(150, prev * 1.3))}
                className="p-1 text-slate-400 hover:text-white rounded hover:bg-[#22242e]"
                title="Phóng to timeline (+)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono text-slate-500 w-12 text-right">
                {zoom.toFixed(1)}x
              </span>
            </div>
          </div>

          {/* Timeline Tracks Viewport with Drop Zone */}
          <div
            ref={timelineScrollRef}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              setIsDragOverTimeline(true);
            }}
            onDragLeave={() => setIsDragOverTimeline(false)}
            onDrop={handleTimelineDrop}
            className={`flex-1 overflow-x-auto overflow-y-auto relative bg-[#0e0f14] custom-scrollbar transition-all ${
              isDragOverTimeline ? 'ring-2 ring-indigo-500/60 bg-[#141522]' : ''
            }`}
          >
            <div
              className="relative min-w-full"
              style={{ width: `${Math.max(1200, (totalDuration + 20) * zoom)}px` }}
            >
              {/* 1. Time Ruler Bar */}
              <div
                onMouseDown={handleRulerMouseDown}
                className="h-6 border-b border-[#22242b] bg-[#14151b] sticky top-0 z-30 cursor-pointer flex items-end select-none"
              >
                {Array.from({ length: Math.ceil((totalDuration + tickInterval * 2) / tickInterval) }).map((_, i) => {
                  const sec = i * tickInterval;
                  const left = sec * zoom;
                  return (
                    <div
                      key={sec}
                      className="absolute bottom-0 text-[10px] font-mono text-slate-500 pl-1 border-l border-[#2e313d] h-3 flex items-start"
                      style={{ left: `${left}px` }}
                    >
                      {formatSecondsToMMSS(sec)}
                    </div>
                  );
                })}
              </div>

              {/* 2. Red Playhead Vertical Needle */}
              <div
                ref={playheadRef}
                className="absolute top-0 bottom-0 z-40 pointer-events-none flex flex-col items-center"
                style={{ left: `${currentTime * zoom}px` }}
              >
                <div className="w-3 h-3 bg-rose-500 rotate-45 -mt-1.5 shadow-md shadow-rose-500/50" />
                <div className="w-[1.5px] flex-1 bg-rose-500/90 shadow-[0_0_8px_rgba(244,63,94,0.6)]" />
              </div>

              {/* 3. Multi-track container - Dynamically Sorted by tracks */}
              <div className="p-2 space-y-2.5">
                {tracks.map((track, trackIdx) => {
                  const isTrackHidden = hiddenTracks.has(track.id);

                  if (track.type === 'subtitle') {
                    return (
                      <div
                        key={track.id}
                        className={`h-9 bg-[#161720]/80 rounded-xl relative border border-[#242633] flex items-center px-1 transition-opacity ${
                          isTrackHidden ? 'opacity-40' : ''
                        }`}
                      >
                        {/* Track Control Header */}
                        <div className="sticky left-2 z-20 flex items-center gap-1 bg-[#121317]/95 px-2 py-0.5 rounded-lg border border-[#2d3040] shadow-md shrink-0 mr-2">
                          <span className="text-[9px] uppercase font-bold text-sky-400">
                            💬 {track.name}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveTrack(track.id, -1);
                            }}
                            disabled={trackIdx === 0}
                            className="text-slate-400 hover:text-white disabled:opacity-20 p-0.5"
                            title="Đưa layer phụ đề lên trên"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveTrack(track.id, 1);
                            }}
                            disabled={trackIdx === tracks.length - 1}
                            className="text-slate-400 hover:text-white disabled:opacity-20 p-0.5"
                            title="Đưa layer phụ đề xuống dưới"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleHideTrack(track.id);
                            }}
                            className="text-slate-400 hover:text-white p-0.5"
                            title={isTrackHidden ? 'Hiện layer phụ đề' : 'Ẩn layer phụ đề'}
                          >
                            {isTrackHidden ? (
                              <EyeOff className="w-3 h-3 text-rose-400" />
                            ) : (
                              <Eye className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        </div>

                        {subtitles.length > 0 ? (
                          subtitles.map((sub) => {
                            const left = sub.startSeconds * zoom;
                            const width = (sub.endSeconds - sub.startSeconds) * zoom;
                            const isSelected = selectedItem?.type === 'subtitle' && selectedItem?.id === String(sub.id);

                            return (
                              <div
                                key={sub.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedItem({ type: 'subtitle', id: String(sub.id) });
                                  handleSeek(sub.startSeconds);
                                }}
                                className={`absolute top-1 bottom-1 rounded border text-[10px] px-1.5 truncate flex items-center cursor-pointer transition-all ${
                                  isSelected
                                    ? 'bg-sky-600/40 border-sky-400 text-white ring-1 ring-sky-400/50 z-10'
                                    : 'bg-sky-900/40 border-sky-500/30 text-sky-200 hover:bg-sky-800/50'
                                }`}
                                style={{ left: `${left}px`, width: `${Math.max(16, width)}px` }}
                                title={sub.text}
                              >
                                {sub.text}
                              </div>
                            );
                          })
                        ) : (
                          <div className="w-full text-center text-[10px] text-slate-500 italic pl-24">
                            Chưa có file phụ đề SRT
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (track.type === 'video') {
                    const clipsOnThisTrack = mappedTimelineClips.filter(
                      (c) => (c.trackId || 'video_1') === track.id
                    );

                    return (
                      <div
                        key={track.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                        }}
                        onDrop={(e) => handleTrackDrop(e, track.id, 'video')}
                        className={`h-20 bg-[#15171f] rounded-xl relative border flex items-center p-1 transition-all ${
                          isTrackHidden ? 'opacity-40 border-[#262836]' : 'border-[#262836] hover:border-indigo-500/40'
                        }`}
                      >
                        {/* Track Control Header */}
                        <div className="sticky left-2 z-20 flex items-center gap-1.5 bg-[#121317]/95 px-2 py-0.5 rounded-lg border border-[#2d3040] shadow-md shrink-0 mr-2">
                          <span className="text-[8px] uppercase font-bold text-indigo-400">
                            🎬 {track.name}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveTrack(track.id, -1);
                            }}
                            disabled={trackIdx === 0}
                            className="text-slate-400 hover:text-white disabled:opacity-20 p-0.5"
                            title="Đưa video layer lên trên"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveTrack(track.id, 1);
                            }}
                            disabled={trackIdx === tracks.length - 1}
                            className="text-slate-400 hover:text-white disabled:opacity-20 p-0.5"
                            title="Đưa video layer xuống dưới"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleHideTrack(track.id);
                            }}
                            className="text-slate-400 hover:text-white p-0.5"
                            title={isTrackHidden ? 'Hiện layer video' : 'Ẩn layer video'}
                          >
                            {isTrackHidden ? (
                              <EyeOff className="w-3 h-3 text-rose-400" />
                            ) : (
                              <Eye className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                          {track.id !== 'video_1' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTrack(track.id);
                              }}
                              className="text-slate-500 hover:text-rose-400 p-0.5 ml-0.5"
                              title="Xóa rãnh video này"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {clipsOnThisTrack.length === 0 ? (
                          <div className="w-full text-center text-xs text-slate-500 italic pl-32 pointer-events-none">
                            Rãnh trống. Kéo ảnh từ Media Bin vào đây hoặc bấm nút Add.
                          </div>
                        ) : (
                          clipsOnThisTrack.map((clip, idx) => {
                            const left = (clip.startSeconds || 0) * zoom;
                            const width = clip.duration * zoom;
                            const isSelected = selectedItem?.type === 'video' && selectedItem?.id === clip.id;

                            return (
                              <div
                                key={clip.id}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  setSelectedItem({ type: 'video', id: clip.id });
                                  setMovingClip({
                                    type: 'video',
                                    id: clip.id,
                                    startX: e.clientX,
                                    originalStart: clip.startSeconds || 0,
                                  });
                                }}
                                className={`absolute top-1.5 bottom-1.5 rounded-lg overflow-hidden border cursor-grab active:cursor-grabbing flex items-center transition-shadow select-none ${
                                  isSelected
                                    ? 'border-indigo-400 ring-2 ring-indigo-500/40 z-20 shadow-xl'
                                    : 'border-[#303344] hover:border-slate-400 bg-[#1e202a]'
                                }`}
                                style={{
                                  left: `${left}px`,
                                  width: `${Math.max(20, width)}px`,
                                }}
                              >
                                {/* Left edge resize handle */}
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setResizingClip({
                                      type: 'video',
                                      id: clip.id,
                                      edge: 'left',
                                      startX: e.clientX,
                                      originalDuration: clip.duration,
                                      originalStart: clip.startSeconds || 0,
                                    });
                                  }}
                                  className="absolute left-0 top-0 bottom-0 w-2 hover:w-3 bg-indigo-500/30 hover:bg-indigo-500 cursor-ew-resize z-20 transition-all"
                                  title="Kéo mép trái để cắt / chỉnh độ dài"
                                />

                                {/* Thumbnail & Title */}
                                <div className="w-full h-full relative overflow-hidden flex items-center pointer-events-none">
                                  {clip.mediaType === 'video' ? (
                                    <video
                                      src={clip.previewUrl}
                                      muted
                                      preload="metadata"
                                      className="w-full h-full object-cover opacity-70 pointer-events-none"
                                    />
                                  ) : (
                                    <img
                                      src={clip.previewUrl}
                                      alt={clip.fileName}
                                      className="w-full h-full object-cover opacity-70 pointer-events-none"
                                    />
                                  )}
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                                  <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between text-[10px] font-mono text-white pointer-events-none">
                                    <span className="truncate">
                                      #{idx + 1} {clip.fileName}
                                    </span>
                                    <span className="text-sky-300 font-bold ml-1">
                                      {clip.duration >= 60 ? formatSecondsToMMSS(clip.duration) : `${clip.duration}s`}
                                    </span>
                                  </div>
                                </div>

                                {/* Right edge resize handle */}
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setResizingClip({
                                      type: 'video',
                                      id: clip.id,
                                      edge: 'right',
                                      startX: e.clientX,
                                      originalDuration: clip.duration,
                                      originalStart: clip.startSeconds || 0,
                                    });
                                  }}
                                  className="absolute right-0 top-0 bottom-0 w-2 hover:w-3 bg-indigo-500/30 hover:bg-indigo-500 cursor-ew-resize z-20 transition-all"
                                  title="Kéo mép phải để kéo dài phân cảnh"
                                />
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  }

                  if (track.type === 'audio') {
                    const audioOnThisTrack = audioClips.filter(
                      (c) => (c.trackId || 'audio_1') === track.id
                    );

                    return (
                      <div
                        key={track.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                        }}
                        onDrop={(e) => handleTrackDrop(e, track.id, 'audio')}
                        className={`h-12 bg-[#15171f] rounded-xl relative border flex items-center px-2 transition-all ${
                          isTrackHidden ? 'opacity-40 border-[#262836]' : 'border-[#262836] hover:border-emerald-500/40'
                        }`}
                      >
                        {/* Track Control Header */}
                        <div className="sticky left-2 z-20 flex items-center gap-1.5 bg-[#121317]/95 px-2 py-0.5 rounded-lg border border-[#2d3040] shadow-md shrink-0 mr-2">
                          <span className="text-[8px] uppercase font-bold text-emerald-400">
                            🎵 {track.name}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveTrack(track.id, -1);
                            }}
                            disabled={trackIdx === 0}
                            className="text-slate-400 hover:text-white disabled:opacity-20 p-0.5"
                            title="Đưa audio layer lên trên"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveTrack(track.id, 1);
                            }}
                            disabled={trackIdx === tracks.length - 1}
                            className="text-slate-400 hover:text-white disabled:opacity-20 p-0.5"
                            title="Đưa audio layer xuống dưới"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleHideTrack(track.id);
                            }}
                            className="text-slate-400 hover:text-white p-0.5"
                            title={isTrackHidden ? 'Bật tiếng layer audio' : 'Tắt tiếng layer audio'}
                          >
                            {isTrackHidden ? (
                              <VolumeX className="w-3 h-3 text-rose-400" />
                            ) : (
                              <Volume2 className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                          {track.id !== 'audio_1' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTrack(track.id);
                              }}
                              className="text-slate-500 hover:text-rose-400 p-0.5 ml-0.5"
                              title="Xóa rãnh audio này"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {audioOnThisTrack.length > 0 ? (
                          audioOnThisTrack.map((seg, idx) => {
                            const left = seg.startSeconds * zoom;
                            const width = seg.duration * zoom;
                            const isSelected = selectedItem?.type === 'audio' && selectedItem?.id === seg.id;

                            return (
                              <div
                                key={seg.id}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  setSelectedItem({ type: 'audio', id: seg.id });
                                  setMovingClip({
                                    type: 'audio',
                                    id: seg.id,
                                    startX: e.clientX,
                                    originalStart: seg.startSeconds,
                                  });
                                }}
                                className={`absolute top-1.5 bottom-1.5 rounded-lg border flex items-center px-2 text-[10px] font-mono relative overflow-hidden cursor-grab active:cursor-grabbing transition-all select-none ${
                                  isSelected
                                    ? 'bg-emerald-900/60 border-emerald-400 text-white ring-2 ring-emerald-500/40 z-20 shadow-xl'
                                    : 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300 hover:border-emerald-400'
                                }`}
                                style={{
                                  left: `${left}px`,
                                  width: `${Math.max(20, width)}px`,
                                }}
                              >
                                {/* Left Trim Handle for Audio */}
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setResizingClip({
                                      type: 'audio',
                                      id: seg.id,
                                      edge: 'left',
                                      startX: e.clientX,
                                      originalDuration: seg.duration,
                                      originalStart: seg.startSeconds,
                                      originalOffset: seg.sourceOffsetSeconds,
                                    });
                                  }}
                                  className="absolute left-0 top-0 bottom-0 w-2 hover:w-3 bg-emerald-500/40 hover:bg-emerald-400 cursor-ew-resize z-30 transition-all"
                                  title="Kéo mép trái để cắt tỉa đoạn đầu"
                                />

                                {/* Segment Label */}
                                <div className="flex items-center gap-1.5 z-10 pointer-events-none truncate pr-2">
                                  <Music className="w-3 h-3 text-emerald-400 shrink-0" />
                                  <span className="truncate">
                                    #{idx + 1} {seg.fileName}
                                  </span>
                                  <span className="text-emerald-400/80 font-bold">
                                    ({seg.duration.toFixed(1)}s - {Math.round(seg.volume * 100)}%)
                                  </span>
                                </div>

                                {/* Waveform visuals */}
                                <div className="absolute inset-0 flex items-center gap-0.5 opacity-25 px-2 pointer-events-none">
                                  {Array.from({ length: 80 }).map((_, i) => (
                                    <div
                                      key={i}
                                      className="flex-1 bg-emerald-400 rounded-full"
                                      style={{ height: `${20 + ((i * 11 + idx * 7) % 75)}%` }}
                                    />
                                  ))}
                                </div>

                                {/* Right Trim Handle for Audio */}
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setResizingClip({
                                      type: 'audio',
                                      id: seg.id,
                                      edge: 'right',
                                      startX: e.clientX,
                                      originalDuration: seg.duration,
                                      originalStart: seg.startSeconds,
                                    });
                                  }}
                                  className="absolute right-0 top-0 bottom-0 w-2 hover:w-3 bg-emerald-500/40 hover:bg-emerald-400 cursor-ew-resize z-30 transition-all"
                                  title="Kéo mép phải để cắt tỉa đoạn đuôi"
                                />
                              </div>
                            );
                          })
                        ) : (
                          <div className="w-full text-center text-xs text-slate-500 italic pl-32 pointer-events-none">
                            Rãnh âm thanh trống. Kéo file audio từ Media Bin vào đây.
                          </div>
                        )}
                      </div>
                    );
                  }

                  return null;
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ===================== EXPORT MODAL POPUP OVERLAY ===================== */}
        {isExporting && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-6 animate-in fade-in duration-200">
            <div className="w-full max-w-lg bg-[#181920] rounded-2xl border border-[#2f3240] p-6 shadow-2xl space-y-5 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 animate-spin">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">Đang render & ghép video chuẩn CapCut</h3>
                    <p className="text-xs text-slate-400">FFmpeg đang xử lý đa luồng (Độ phân giải: {resolution})</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsMinimized(true)}
                  className="px-3 py-1 rounded-lg bg-[#252834] hover:bg-[#2d3140] text-xs text-sky-400 transition-colors"
                  title="Cho tiến trình chạy ẩn"
                >
                  Chạy ẩn
                </button>
              </div>

              {/* Progress bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-400">Tiến độ xuất</span>
                  <span className="text-indigo-400 font-bold">{exportProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#272a38] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 to-indigo-600 rounded-full transition-all duration-300"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>

              {/* Realtime Terminal Logs */}
              <div className="p-3 rounded-xl bg-[#0e0f14] border border-[#232633] h-36 overflow-y-auto font-mono text-[11px] text-slate-400 space-y-1 custom-scrollbar">
                {exportLogs.map((log, i) => (
                  <div key={i} className="leading-relaxed">
                    {log}
                  </div>
                ))}
                <div ref={logsEndRef} />
              </div>
            </div>
          </div>
        )}

        {/* ===================== EXPORT COMPLETED POPUP ===================== */}
        {exportFinished && exportedVideoUrl && (
          <div className="absolute inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-6 animate-in fade-in duration-200">
            <div className="w-full max-w-xl bg-[#181920] rounded-2xl border border-[#2f3240] p-6 shadow-2xl space-y-5 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Ghép Video Thành Phẩm Thành Công!</h3>
                  <p className="text-xs text-slate-400">File final_video.mp4 đã được lưu và cập nhật vào bước dự án.</p>
                </div>
              </div>

              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-[#2f3240]">
                <video controls className="w-full h-full object-contain" src={exportedVideoUrl} autoPlay />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <a
                  href={exportedVideoUrl}
                  download="final_video.mp4"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#252834] hover:bg-[#2e3240] text-xs font-semibold text-white transition-colors"
                >
                  <Download className="w-4 h-4 text-sky-400" />
                  <span>Tải video về máy</span>
                </a>
                <button
                  onClick={() => {
                    setExportFinished(false);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-md shadow-indigo-600/30 transition-all"
                >
                  <span>Hoàn tất & Đóng</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};