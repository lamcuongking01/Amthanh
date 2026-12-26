import React, { useEffect, useRef, useState } from 'react';
import { Coffee, Volume2, X } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { AMBIENT_OPTIONS } from '../shared/catalog';

/**
 * Header-level Chill Lounge soundscape selector so users can turn on
 * "Lily Pad · Cafe", "긴 하루 · Đêm muộn", rain, fireplace, or warm pad
 * directly from the lobby before even starting a voice conversion.
 */
export const ChillLoungeControl: React.FC = () => {
  const { ambientMode, setAmbientMode, ambientVolume, setAmbientVolume } = useData();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const activeOpt = AMBIENT_OPTIONS.find((a) => a.id === ambientMode) || AMBIENT_OPTIONS[0];
  const isActive = ambientMode !== 'off';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Sảnh Chill & Âm nền thư giãn"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
          isActive
            ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
        }`}
      >
        <Coffee className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">
          {isActive ? activeOpt.label : 'Sảnh Chill'}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-4 space-y-3.5 z-50 animate-view-enter">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Sảnh Chill & Âm nền thư giãn
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Phát trực tiếp bằng Web Audio, nghe ngay cả khi chưa tạo giọng đọc.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
              aria-label="Đóng sảnh chill"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {AMBIENT_OPTIONS.map((opt) => {
              const selected = ambientMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAmbientMode(opt.id)}
                  className={`px-2.5 py-2 rounded-lg text-left border transition-colors ${
                    selected
                      ? 'border-teal-700 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <p className="text-xs font-semibold truncate">{opt.label}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {opt.hint}
                  </p>
                </button>
              );
            })}
          </div>

          {isActive && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Volume2 className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                  Âm lượng Sảnh Chill
                </span>
                <span>{Math.round(ambientVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={ambientVolume}
                onChange={(e) => setAmbientVolume(Number(e.target.value))}
                className="studio-slider w-full"
                aria-label="Âm lượng sảnh chill"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
