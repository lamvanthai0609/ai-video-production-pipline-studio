import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Gauge,
  Sliders,
  AudioLines,
} from 'lucide-react';

interface AudioWaveformPlayerProps {
  src: string;
  initialDuration?: number | null;
  className?: string;
}

const formatTime = (seconds: number): string => {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${pad(hrs)}:${pad(remMins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
};

export const AudioWaveformPlayer: React.FC<AudioWaveformPlayerProps> = ({
  src,
  initialDuration,
  className = '',
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  // Playback states
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(initialDuration || 0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [volume, setVolume] = useState(1.0);
  const [isMuted, setIsMuted] = useState(false);
  const [showNativeControls, setShowNativeControls] = useState(false);

  // Scrubbing & Hover states
  const [isDragging, setIsDragging] = useState(false);
  const [hoverPosition, setHoverPosition] = useState<{ x: number; time: number } | null>(null);

  // Sync initial duration if provided or changed
  useEffect(() => {
    if (initialDuration && initialDuration > 0) {
      setDuration(initialDuration);
    }
  }, [initialDuration]);

  // Reset states on src change
  useEffect(() => {
    setCurrentTime(0);
    setIsPlaying(false);
    setBufferedEnd(0);
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.playbackRate = playbackRate;
    }
  }, [src]);

  // Update buffer progress
  const updateBuffer = () => {
    const audio = audioRef.current;
    if (audio && audio.buffered.length > 0) {
      try {
        const end = audio.buffered.end(audio.buffered.length - 1);
        setBufferedEnd(end);
      } catch {
        // Ignore buffer error on range query
      }
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else {
      audio.play().catch((err) => {
        console.warn('[AudioPlayer] Playback was prevented:', err);
      });
    }
  };

  const seekTo = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || duration <= 0) return;
    const target = Math.max(0, Math.min(duration, ratio * duration));
    audio.currentTime = target;
    setCurrentTime(target);
  };

  const handleSkip = (seconds: number) => {
    const audio = audioRef.current;
    if (!audio || duration <= 0) return;
    const target = Math.max(0, Math.min(duration, audio.currentTime + seconds));
    audio.currentTime = target;
    setCurrentTime(target);
  };

  const cyclePlaybackRate = () => {
    const speeds = [1.0, 1.25, 1.5, 2.0, 0.75];
    const nextIndex = (speeds.indexOf(playbackRate) + 1) % speeds.length;
    const nextSpeed = speeds[nextIndex];
    setPlaybackRate(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const toggleMute = () => {
    if (audioRef.current) {
      const nextMuted = !isMuted;
      audioRef.current.muted = nextMuted;
      setIsMuted(nextMuted);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (audioRef.current) {
      audioRef.current.volume = val;
      audioRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  // Scrubber events
  const calculateScrubRatio = (clientX: number) => {
    const bar = progressBarRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    return rect.width > 0 ? x / rect.width : 0;
  };

  const handleScrubberMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsDragging(true);
    const ratio = calculateScrubRatio(e.clientX);
    seekTo(ratio);
  };

  const handleScrubberMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = progressBarRef.current;
    if (!bar || duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const ratio = rect.width > 0 ? x / rect.width : 0;
    setHoverPosition({ x, time: ratio * duration });

    if (isDragging) {
      seekTo(ratio);
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
    setHoverPosition(null);
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferPercent = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      className={`p-4 bg-studio-950/90 rounded-xl border border-studio-800 space-y-3.5 select-none shadow-sm ${className}`}
      onMouseUp={handleMouseUp}
    >
      {/* Native Audio Element (Lightweight Streaming: Range Requests, RAM < 15MB) */}
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={() => {
          if (audioRef.current && !isDragging) {
            setCurrentTime(audioRef.current.currentTime);
          }
          updateBuffer();
        }}
        onProgress={updateBuffer}
        onLoadedMetadata={() => {
          if (audioRef.current?.duration && !isNaN(audioRef.current.duration)) {
            setDuration(audioRef.current.duration);
          }
          updateBuffer();
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        controls={showNativeControls}
        className={showNativeControls ? 'w-full mb-2' : 'hidden'}
      />

      {/* Custom Stream Player UI (Visible when not in native mode) */}
      {!showNativeControls && (
        <>
          {/* Progress Timeline & Scrubber */}
          <div className="relative group">
            <div
              ref={progressBarRef}
              onMouseDown={handleScrubberMouseDown}
              onMouseMove={handleScrubberMouseMove}
              onMouseLeave={handleMouseLeave}
              className="relative w-full h-8 flex items-center cursor-pointer"
            >
              {/* Track Background */}
              <div className="w-full h-2.5 bg-studio-900 rounded-full overflow-hidden border border-studio-800/80 relative shadow-inner">
                {/* Buffer Fill */}
                <div
                  className="absolute top-0 left-0 bottom-0 bg-studio-700/60 transition-all duration-150"
                  style={{ width: `${bufferPercent}%` }}
                />
                {/* Played Fill */}
                <div
                  className="absolute top-0 left-0 bottom-0 bg-gradient-to-r from-indigo-500 to-indigo-400 shadow-sm transition-all duration-75"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Scrubber Playhead Handle */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -ml-2 w-4 h-4 rounded-full bg-white border-2 border-indigo-600 shadow-md pointer-events-none transition-transform duration-75 group-hover:scale-125"
                style={{ left: `${progressPercent}%` }}
              />
            </div>

            {/* Hover Tooltip */}
            {hoverPosition && (
              <div
                className="absolute -top-7 transform -translate-x-1/2 px-2 py-0.5 rounded bg-studio-850 text-white font-mono text-[11px] pointer-events-none shadow-lg border border-studio-700 z-10"
                style={{ left: hoverPosition.x }}
              >
                {formatTime(hoverPosition.time)}
              </div>
            )}
          </div>

          {/* Controls & Metrics Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            {/* Playback Action Buttons */}
            <div className="flex items-center gap-2">
              {/* Play / Pause */}
              <button
                type="button"
                onClick={togglePlay}
                className="w-9 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95"
                title={isPlaying ? 'Tạm dừng (Pause)' : 'Phát âm thanh (Play)'}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              {/* Skip -5s */}
              <button
                type="button"
                onClick={() => handleSkip(-5)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-850 transition-colors"
                title="Tua lùi 5 giây"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {/* Skip +5s */}
              <button
                type="button"
                onClick={() => handleSkip(5)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-850 transition-colors"
                title="Tua tới 5 giây"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              {/* Live Playing Wave Equalizer Animation (0 RAM / CSS only) */}
              <div className="flex items-center gap-0.5 ml-1 px-2 py-1 bg-studio-900/80 rounded-lg border border-studio-800">
                <AudioLines className={`w-3.5 h-3.5 ${isPlaying ? 'text-indigo-400 animate-pulse' : 'text-slate-600'}`} />
                <div className="flex items-end gap-0.5 h-3 w-7 pl-1">
                  <span
                    className={`w-1 bg-indigo-500 rounded-full transition-all duration-200 ${
                      isPlaying ? 'h-3 animate-pulse' : 'h-1 bg-slate-700'
                    }`}
                  />
                  <span
                    className={`w-1 bg-indigo-400 rounded-full transition-all duration-150 delay-75 ${
                      isPlaying ? 'h-2 animate-bounce' : 'h-1 bg-slate-700'
                    }`}
                  />
                  <span
                    className={`w-1 bg-indigo-500 rounded-full transition-all duration-300 ${
                      isPlaying ? 'h-3.5 animate-pulse' : 'h-1 bg-slate-700'
                    }`}
                  />
                  <span
                    className={`w-1 bg-indigo-400 rounded-full transition-all duration-200 delay-100 ${
                      isPlaying ? 'h-2 animate-bounce' : 'h-1 bg-slate-700'
                    }`}
                  />
                </div>
              </div>

              {/* Time Display */}
              <div className="font-mono text-xs font-semibold text-slate-200 ml-1.5 flex items-center gap-1">
                <span className="text-indigo-400">{formatTime(currentTime)}</span>
                <span className="text-slate-600">/</span>
                <span className="text-slate-400">{formatTime(duration)}</span>
              </div>
            </div>

            {/* Extra Controls: Speed, Volume, Native Toggle */}
            <div className="flex items-center gap-2.5">
              {/* Playback Speed */}
              <button
                type="button"
                onClick={cyclePlaybackRate}
                title="Đổi tốc độ phát"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-studio-900 hover:bg-studio-850 text-slate-300 hover:text-white text-[11px] font-mono font-semibold border border-studio-800 transition-colors"
              >
                <Gauge className="w-3 h-3 text-slate-400" />
                <span>{playbackRate}x</span>
              </button>

              {/* Volume Slider & Mute */}
              <div className="flex items-center gap-1.5 bg-studio-900 px-2 py-1 rounded-lg border border-studio-800">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="text-slate-400 hover:text-white transition-colors"
                  title={isMuted ? 'Bật tiếng' : 'Tắt tiếng'}
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-14 h-1 bg-studio-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                  title={`Âm lượng: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
                />
              </div>

              {/* Toggle Native Browser Player button */}
              <button
                type="button"
                onClick={() => setShowNativeControls(true)}
                title="Chuyển sang trình phát mặc định của trình duyệt"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-studio-850 border border-transparent hover:border-studio-800 transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Switch back from native player */}
      {showNativeControls && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setShowNativeControls(false)}
            className="text-[11px] text-indigo-400 hover:text-indigo-300 underline"
          >
            Quay lại giao diện Studio Player
          </button>
        </div>
      )}
    </div>
  );
};
