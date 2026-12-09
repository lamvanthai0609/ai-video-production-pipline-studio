import React, { useState, useRef, useEffect } from 'react';
import { Tag, Check } from 'lucide-react';
import { IProjectLabel } from '../../lib/interface/index.js';

export function resolveProjectLabels(
  labelIds: (IProjectLabel | string)[] | undefined,
  allLabels: IProjectLabel[] = []
): IProjectLabel[] {
  if (!Array.isArray(labelIds) || labelIds.length === 0) return [];
  const labelMap = new Map(allLabels.map((l) => [l._id, l]));
  const result: IProjectLabel[] = [];
  for (const item of labelIds) {
    if (typeof item === 'object' && item && '_id' in item) {
      result.push(item);
    } else if (typeof item === 'string') {
      const found = labelMap.get(item);
      if (found) result.push(found);
    }
  }
  return result;
}

export function extractProjectLabelIds(
  labelIds: (IProjectLabel | string)[] | undefined
): string[] {
  if (!Array.isArray(labelIds)) return [];
  return labelIds
    .map((item) => (typeof item === 'object' && item ? item._id : item))
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
}

interface ProjectLabelBadgeProps {
  label: IProjectLabel;
  className?: string;
  size?: 'sm' | 'md';
}

export const ProjectLabelBadge: React.FC<ProjectLabelBadgeProps> = ({
  label,
  className = '',
  size = 'sm',
}) => {
  const color = label.color || '#6366f1';
  const sizeClasses =
    size === 'sm' ? 'px-2 py-0.5 text-[11px] gap-1.5' : 'px-2.5 py-1 text-xs gap-1.5';

  return (
    <span
      style={{
        backgroundColor: `${color}1f`,
        borderColor: `${color}55`,
        color,
      }}
      className={`inline-flex items-center rounded-full font-semibold border max-w-[140px] ${sizeClasses} ${className}`}
      title={label.name}
    >
      <span
        style={{ backgroundColor: color }}
        className="w-2 h-2 rounded-full shrink-0"
      />
      <span className="truncate">{label.name}</span>
    </span>
  );
};

interface ProjectLabelPickerProps {
  selectedIds: string[];
  allLabels: IProjectLabel[];
  onChange: (nextIds: string[]) => void;
  buttonTitle?: string;
  buttonLabel?: string;
}

export const ProjectLabelPicker: React.FC<ProjectLabelPickerProps> = ({
  selectedIds,
  allLabels,
  onChange,
  buttonTitle = 'Cập nhật label',
  buttonLabel,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const toggleLabel = (labelId: string) => {
    if (selectedIds.includes(labelId)) {
      onChange(selectedIds.filter((id) => id !== labelId));
    } else {
      onChange([...selectedIds, labelId]);
    }
  };

  return (
    <div
      className="relative"
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title={buttonTitle}
        className={`flex items-center gap-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-studio-800 transition-colors ${
          buttonLabel ? 'px-2.5 py-1 text-xs border border-studio-700/60 bg-studio-850' : 'p-1.5'
        }`}
      >
        <Tag className="w-3.5 h-3.5" />
        {buttonLabel && <span>{buttonLabel}</span>}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-52 rounded-xl bg-studio-950 border border-studio-800 shadow-2xl p-1.5 z-40 animate-in fade-in zoom-in-95">
          <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 border-b border-studio-800/80 mb-1">
            Chọn Label (nhiều nhãn)
          </div>
          {allLabels.length === 0 ? (
            <div className="px-2 py-3 text-[11px] text-slate-500 text-center">
              Chưa có label nào
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {allLabels.map((label) => {
                const isSelected = selectedIds.includes(label._id);
                return (
                  <button
                    key={label._id}
                    type="button"
                    onClick={() => toggleLabel(label._id)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                      isSelected
                        ? 'bg-indigo-500/15 text-white'
                        : 'text-slate-300 hover:bg-studio-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        style={{ backgroundColor: label.color }}
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                      />
                      <span className="truncate">{label.name}</span>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
