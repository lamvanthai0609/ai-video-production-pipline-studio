import React from 'react';
import { Layers, Music, Video, Sparkles } from 'lucide-react';
import { IProjectType } from '../../lib/interface/index.js';

interface ProjectTypeBadgeProps {
  projectType?: IProjectType | string | null;
  className?: string;
  showStepCount?: boolean;
}

export const ProjectTypeBadge: React.FC<ProjectTypeBadgeProps> = ({
  projectType,
  className = '',
  showStepCount = false,
}) => {
  if (!projectType) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-studio-800 text-slate-300 border border-studio-700 ${className}`}
      >
        <Layers className="w-3.5 h-3.5 text-slate-400" />
        <span>Mặc định</span>
      </span>
    );
  }

  const typeObj: Partial<IProjectType> =
    typeof projectType === 'string'
      ? { name: projectType, code: projectType.toLowerCase() }
      : projectType;

  const code = (typeObj.code || '').toLowerCase();
  const name = typeObj.name || 'Loại dự án';
  const stepCount = typeObj.steps?.length;

  let badgeStyle = 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30';
  let IconComponent = Sparkles;

  if (code === 'audio_video' || code.includes('audio')) {
    badgeStyle = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
    IconComponent = Music;
  } else if (code === 'ai_stickman' || code.includes('stickman') || code.includes('nguoi_que')) {
    badgeStyle = 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30';
    IconComponent = Video;
  } else {
    badgeStyle = 'bg-amber-500/10 text-amber-400 border-amber-500/30';
    IconComponent = Layers;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${badgeStyle} ${className}`}
    >
      <IconComponent className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate max-w-[140px]">{name}</span>
      {showStepCount && stepCount !== undefined && (
        <span className="text-xs opacity-75 font-mono">({stepCount} bước)</span>
      )}
    </span>
  );
};

export default ProjectTypeBadge;
