import { Volume2 } from 'lucide-react';

interface TtsLoudnessControlProps {
  enabled: boolean;
  targetLufs: number;
  disabled?: boolean;
  onToggle: (enabled: boolean) => void;
  onChangeLufs: (lufs: number) => void;
}

const LOUDNESS_PRESETS = [
  { label: 'Nhẹ', lufs: -18 },
  { label: 'Podcast', lufs: -16 },
  { label: 'YouTube', lufs: -14 },
  { label: 'Shorts', lufs: -12 },
];

export const TtsLoudnessControl = ({
  enabled,
  targetLufs,
  disabled = false,
  onToggle,
  onChangeLufs,
}: TtsLoudnessControlProps) => {
  return (
    <div className="p-3 bg-studio-900/60 rounded-xl border border-studio-800 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label className="flex items-start sm:items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            data-testid="tts-loudness-toggle"
            checked={enabled}
            onChange={(e) => onToggle(e.target.checked)}
            disabled={disabled}
            className="w-4 h-4 rounded border-studio-700 bg-studio-950 text-indigo-600 focus:ring-indigo-500 cursor-pointer mt-0.5 sm:mt-0 disabled:opacity-50"
          />
          <div>
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Chuẩn hóa âm lượng (Loudness - EBU R128)</span>
            </span>
            <span className="text-[11px] text-slate-400 block">
              Tắt = giữ nguyên âm lượng gốc theo model; Bật = cân bằng đều theo mức LUFS mục tiêu.
            </span>
          </div>
        </label>

        <span
          className={`self-start sm:self-center text-[11px] font-mono px-2 py-0.5 rounded-md border whitespace-nowrap ${
            enabled
              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30 font-semibold'
              : 'bg-studio-950 text-slate-400 border-studio-800'
          }`}
        >
          {enabled ? `${targetLufs.toFixed(1)} LUFS` : 'Gốc theo model'}
        </span>
      </div>

      {enabled && (
        <div className="pt-1.5 border-t border-studio-800/80 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Mức Loudness mục tiêu:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {LOUDNESS_PRESETS.map((preset) => {
                const isActive = Math.abs(targetLufs - preset.lufs) < 0.01;
                return (
                  <button
                    key={preset.lufs}
                    type="button"
                    onClick={() => onChangeLufs(preset.lufs)}
                    disabled={disabled}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors disabled:opacity-50 ${
                      isActive
                        ? 'bg-indigo-600/25 border-indigo-500/60 text-indigo-200'
                        : 'bg-studio-950 border-studio-700 text-slate-300 hover:border-studio-600 hover:text-white'
                    }`}
                  >
                    {preset.label} ({preset.lufs})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <input
              type="range"
              data-testid="tts-loudness-slider"
              min={-24}
              max={-10}
              step={0.5}
              value={targetLufs}
              onChange={(e) => onChangeLufs(parseFloat(e.target.value))}
              disabled={disabled}
              className="w-full h-2 bg-studio-800 rounded-lg appearance-none cursor-pointer accent-indigo-500 disabled:opacity-50"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
              <span>-24 LUFS (Nhỏ)</span>
              <span>-14 LUFS (Chuẩn YouTube)</span>
              <span>-10 LUFS (To)</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
