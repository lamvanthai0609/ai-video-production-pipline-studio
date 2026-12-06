export interface ISrtCue {
  id: number;
  startSeconds: number;
  endSeconds: number;
  startTimeStr: string;
  endTimeStr: string;
  text: string;
}

export interface ISrtParseResult {
  cues: ISrtCue[];
  cueCount: number;
  totalDurationSeconds: number;
  rawText: string;
}

// Helper to convert "00:01:23,456" into seconds
export function srtTimeToSeconds(timeStr: string): number {
  if (!timeStr) return 0;
  const normalized = timeStr.trim().replace(',', '.');
  const parts = normalized.split(':');
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const minutes = parseFloat(parts[1]) || 0;
    const seconds = parseFloat(parts[2]) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  }
  return 0;
}

// Convert seconds back to MM:SS format
export function formatSecondsToMMSS(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function parseSrt(srtContent: string): ISrtParseResult {
  if (!srtContent || !srtContent.trim()) {
    return {
      cues: [],
      cueCount: 0,
      totalDurationSeconds: 0,
      rawText: '',
    };
  }

  // Normalize line breaks
  const normalized = srtContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.trim().split(/\n\s*\n/);

  const cues: ISrtCue[] = [];
  let maxEndTime = 0;

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length >= 2) {
      // Line 1 may be index number
      let timeLineIndex = 0;
      if (/^\d+$/.test(lines[0].trim())) {
        timeLineIndex = 1;
      }

      const timeLine = lines[timeLineIndex] || '';
      const timeMatch = timeLine.match(/(\d{2}:\d{2}:\d{2}[,\.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,\.]\d{3})/);

      if (timeMatch) {
        const startTimeStr = timeMatch[1];
        const endTimeStr = timeMatch[2];
        const startSeconds = srtTimeToSeconds(startTimeStr);
        const endSeconds = srtTimeToSeconds(endTimeStr);

        const textLines = lines.slice(timeLineIndex + 1);
        const text = textLines.join(' ').replace(/<[^>]+>/g, '').trim();

        if (endSeconds > maxEndTime) {
          maxEndTime = endSeconds;
        }

        cues.push({
          id: cues.length + 1,
          startSeconds,
          endSeconds,
          startTimeStr,
          endTimeStr,
          text,
        });
      }
    }
  }

  return {
    cues,
    cueCount: cues.length,
    totalDurationSeconds: maxEndTime,
    rawText: srtContent,
  };
}
