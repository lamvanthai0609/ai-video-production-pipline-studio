import { IToolImageItem } from '../../lib/interface/index.js';

/**
 * Extract scene number (e.g. "001_[0004]-name.jpg" -> "001")
 */
export function extractSceneNumber(filename: string): string | null {
  const match = filename.match(/(?:^|_)(\d{3})_\[/);
  if (match) return match[1];
  const simpleMatch = filename.match(/^(\d{3})_/);
  return simpleMatch ? simpleMatch[1] : null;
}

/**
 * Extract [MMSS] timecode from filename (e.g. "001_[0004]-name.jpg" -> startSeconds = 4, timeStr = "00:04")
 */
export function extractTimecodeFromFilename(
  filename: string
): { startSeconds: number; timeStr: string } | null {
  const match = filename.match(/\[(\d{2})(\d{2})\]/);
  if (match) {
    const mm = parseInt(match[1], 10);
    const ss = parseInt(match[2], 10);
    return {
      startSeconds: mm * 60 + ss,
      timeStr: `${match[1]}:${match[2]}`,
    };
  }
  const altMatch = filename.match(/_(\d{2})(\d{2})[-_.]/);
  if (altMatch) {
    const mm = parseInt(altMatch[1], 10);
    const ss = parseInt(altMatch[2], 10);
    return {
      startSeconds: mm * 60 + ss,
      timeStr: `${altMatch[1]}:${altMatch[2]}`,
    };
  }
  return null;
}

/**
 * Parse string like "09:36", "9:36", "576", "576s" into total seconds
 */
export function parseDurationInputToSeconds(input: string): number {
  if (!input || !input.trim()) return 0;
  const cleaned = input.trim().replace(/s$/i, '');
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map((p) => parseInt(p, 10) || 0);
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    } else if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val;
}

/**
 * Format numeric seconds to MM:SS string
 */
export function formatSecondsToMMSS(seconds: number): string {
  if (seconds < 0) seconds = 0;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Recalculate timeline for all images based on [MMSS] timecode and total video duration
 */
export function recalculateTimecodeTimeline(
  rawImages: IToolImageItem[],
  targetDurationInput?: string
): IToolImageItem[] {
  if (rawImages.length === 0) return [];

  // Parse timecodes & initial startSeconds
  const enriched = rawImages.map((img) => {
    const tc = extractTimecodeFromFilename(img.originalName);
    return {
      ...img,
      startSeconds: tc ? tc.startSeconds : (img.startSeconds ?? 0),
      startTimeStr: tc ? tc.timeStr : (img.startTimeStr ?? '00:00'),
    };
  });

  // Sort by startSeconds, then natural filename
  enriched.sort((a, b) => {
    if ((a.startSeconds ?? 0) !== (b.startSeconds ?? 0)) {
      return (a.startSeconds ?? 0) - (b.startSeconds ?? 0);
    }
    return a.originalName.localeCompare(b.originalName, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });

  const durationStr = targetDurationInput !== undefined ? targetDurationInput : '05:00';
  const targetTotalSec = parseDurationInputToSeconds(durationStr);
  const n = enriched.length;

  // Step 1: Compute durations for all segments 0 to n-2
  const intermediateDurations: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const currStart = enriched[i].startSeconds ?? 0;
    const nextStart = enriched[i + 1].startSeconds ?? (currStart + 4);
    const diff = nextStart - currStart;
    // If two consecutive images share the same timestamp (duplicate/overlapping), give 1.0s minimum
    const dur = diff > 0 ? parseFloat(diff.toFixed(2)) : 1.0;
    intermediateDurations.push(dur);
  }

  // Cumulative sum of previous durations
  const prevSum = intermediateDurations.reduce((acc, d) => acc + d, 0);

  // Step 2: Compute duration for LAST IMAGE
  // The last image guarantees the sum of all durations matches targetTotalSec EXACTLY
  let lastDur = 5.0;
  if (targetTotalSec > prevSum) {
    lastDur = parseFloat((targetTotalSec - prevSum).toFixed(2));
  } else if (targetTotalSec > 0 && targetTotalSec <= prevSum) {
    lastDur = 1.0;
  }

  const allDurations = [...intermediateDurations, Math.max(0.5, lastDur)];

  // Step 3: Compute running timeline for accurate visual display
  let runningTimeline = 0;
  return enriched.map((img, i) => {
    const dur = allDurations[i];
    const startSec = runningTimeline;
    const endSec = runningTimeline + dur;
    runningTimeline += dur;

    return {
      ...img,
      duration: dur,
      startTimeStr: formatSecondsToMMSS(startSec),
      endTimeStr: formatSecondsToMMSS(endSec),
    };
  });
}
