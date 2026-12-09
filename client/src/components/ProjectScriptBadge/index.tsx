import React, { useState, useRef, useEffect } from 'react';
import { FileCode2, Check, XCircle } from 'lucide-react';
import { IPromptTemplate } from '../../lib/interface/index.js';

export function resolveProjectScriptTemplate(
  scriptPromptTemplateId: IPromptTemplate | string | null | undefined,
  allTemplates: IPromptTemplate[] = []
): IPromptTemplate | null {
  if (!scriptPromptTemplateId) return null;
  if (typeof scriptPromptTemplateId === 'object' && '_id' in scriptPromptTemplateId) {
    return scriptPromptTemplateId;
  }
  if (typeof scriptPromptTemplateId === 'string') {
    return allTemplates.find((tpl) => tpl._id === scriptPromptTemplateId) || null;
  }
  return null;
}

export function extractProjectScriptTemplateId(
  scriptPromptTemplateId: IPromptTemplate | string | null | undefined
): string | null {
  if (!scriptPromptTemplateId) return null;
  if (typeof scriptPromptTemplateId === 'object' && '_id' in scriptPromptTemplateId) {
    return scriptPromptTemplateId._id || null;
  }
  if (typeof scriptPromptTemplateId === 'string' && scriptPromptTemplateId.length > 0) {
    return scriptPromptTemplateId;
  }
  return null;
}

interface ProjectScriptBadgeProps {
  template: IPromptTemplate;
  className?: string;
  size?: 'sm' | 'md';
}

export const ProjectScriptBadge: React.FC<ProjectScriptBadgeProps> = ({
  template,
  className = '',
  size = 'sm',
}) => {
  const sizeClasses =
    size === 'sm' ? 'px-2 py-0.5 text-[11px] gap-1.5' : 'px-2.5 py-1 text-xs gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold border bg-emerald-500/10 border-emerald-500/30 text-emerald-300 max-w-[160px] ${sizeClasses} ${className}`}
      title={`Kịch bản: ${template.title}`}
    >
      <FileCode2 className="w-3 h-3 shrink-0" />
      <span className="truncate">{template.title}</span>
    </span>
  );
};

interface ProjectScriptPickerProps {
  selectedId: string | null;
  allTemplates: IPromptTemplate[];
  onChange: (nextId: string | null) => void;
  buttonTitle?: string;
  buttonLabel?: string;
}

export const ProjectScriptPicker: React.FC<ProjectScriptPickerProps> = ({
  selectedId,
  allTemplates,
  onChange,
  buttonTitle = 'Cập nhật kịch bản',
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

  const handleSelect = (nextId: string | null) => {
    onChange(nextId);
    setIsOpen(false);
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
        className={`flex items-center gap-1 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-studio-800 transition-colors ${
          buttonLabel
            ? 'px-2.5 py-1 text-xs border border-studio-700/60 bg-studio-850'
            : 'p-1.5'
        }`}
      >
        <FileCode2 className="w-3.5 h-3.5" />
        {buttonLabel && <span>{buttonLabel}</span>}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-64 rounded-xl bg-studio-950 border border-studio-800 shadow-2xl p-1.5 z-40 animate-in fade-in zoom-in-95">
          <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 border-b border-studio-800/80 mb-1">
            Chọn Kịch Bản (tối đa 1)
          </div>

          <div className="max-h-56 overflow-y-auto space-y-0.5">
            <button
              type="button"
              onClick={() => handleSelect(null)}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                !selectedId
                  ? 'bg-studio-800 text-slate-100 font-medium'
                  : 'text-slate-400 hover:bg-studio-850 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <XCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate italic">Không chọn kịch bản</span>
              </span>
              {!selectedId && <Check className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
            </button>

            {allTemplates.length === 0 ? (
              <div className="px-2 py-3 text-[11px] text-slate-500 text-center">
                Chưa có mẫu kịch bản nào trong Kho Prompt
              </div>
            ) : (
              allTemplates.map((tpl) => {
                const isSelected = selectedId === tpl._id;
                return (
                  <button
                    key={tpl._id}
                    type="button"
                    onClick={() => handleSelect(tpl._id)}
                    title={tpl.title}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/15 text-emerald-300 font-medium'
                        : 'text-slate-300 hover:bg-studio-850 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileCode2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate text-left">{tpl.title}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
