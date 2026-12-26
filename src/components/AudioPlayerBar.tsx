import React, { useState } from 'react';
import {
  Coffee,
  Download,
  Loader2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { AMBIENT_OPTIONS, VOICE_OPTIONS, formatDuration } from '../shared/catalog';
import { LiveWaveform } from './LiveWaveform';

const SPEED_PRESETS = [0.75, 1, 1.25, 1.5];
const QUICK_VOICES = VOICE_OPTIONS.slice(0, 4);

export const AudioPlayerBar: React.FC = () => {
  const {
    currentTrack,
    queue,
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    playbackError,
    voiceVolume,
    setVoiceVolume,
    isMuted,
    toggleMute,
    autoPlayNext,
    setAutoPlayNext,
    ambientMode,
    setAmbientMode,
    ambientVolume,
    setAmbientVolume,
    isSwitchingVoice,
    quickSwitchVoice,
    togglePlayPause,
    seekTo,
    setPlaybackRate,
    playNext,
    playPrev,
    closePlayer,
  } = useData();

  const [showAmbientPopover, setShowAmbientPopover] = useState(false);

  if (!currentTrack) return null;

  const isBrowser = currentTrack.providerUsed === 'browser';
  const safeDuration = duration > 0 ? duration : currentTrack.durationSec || 1;
  const providerLabel =
    currentTrack.providerUsed === 'edge'
      ? 'Edge Neural'
      : currentTrack.providerUsed === 'gemini'
      ? 'Gemini AI'
      : currentTrack.providerUsed === 'google'
      ? 'Google MP3'
      : 'Trình duyệt';

  const cycleSpeed = () => {
    const idx = SPEED_PRESETS.indexOf(playbackRate);
    const next = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
    setPlaybackRate(next);
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 animate-bar-slide-up bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.45)]">
      {/* Inline Playback Error Alert */}
      {playbackError && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 px-4 py-1.5 text-center text-xs font-medium text-amber-800 dark:text-amber-200">
          {playbackError}
        </div>
      )}

      {/* Ambient Sound Popover */}
      {showAmbientPopover && (
        <div className="absolute right-4 bottom-[calc(100%+10px)] w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-4 space-y-3 z-50">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Sảnh Chill & Âm nền</p>
            <button
              type="button"
              onClick={() => setShowAmbientPopover(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Đóng bảng âm nền"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {AMBIENT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAmbientMode(opt.id)}
                className={`px-2.5 py-2 rounded-lg text-left border transition-colors ${
                  ambientMode === opt.id
                    ? 'border-teal-700 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <p className="text-xs font-semibold truncate">{opt.label}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{opt.hint}</p>
              </button>
            ))}
          </div>
          {ambientMode !== 'off' && (
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                <span>Âm lượng nền</span>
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
                aria-label="Âm lượng âm nền"
              />
            </div>
          )}
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Track Info + Live Waveform */}
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-[330px]">
            <LiveWaveform
              isPlaying={isPlaying}
              barCount={16}
              className="hidden sm:block shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentTrack.title}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {currentTrack.voiceLabel} · {providerLabel}
                {!isBrowser ? ` · ${currentTrack.bitrate} kbps` : ''}
              </p>
            </div>
          </div>

          {/* Center: Transport & Progress */}
          <div className="flex-1 max-w-xl flex flex-col items-center gap-1">
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={playPrev}
                disabled={queue.length < 2}
                aria-label="Bài trước"
                title="Bài trước"
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-35 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
                className="w-9 h-9 rounded-full bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 flex items-center justify-center transition-colors shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={playNext}
                disabled={queue.length < 2}
                aria-label="Bài tiếp theo"
                title="Bài tiếp theo"
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-35 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setAutoPlayNext(!autoPlayNext)}
                title={autoPlayNext ? 'Đang bật tự động phát bài kế tiếp' : 'Đang tắt tự động phát bài kế tiếp'}
                className={`hidden md:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  autoPlayNext
                    ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Repeat className="w-3 h-3" />
                Tự phát
              </button>
            </div>

            <div className="w-full hidden sm:flex items-center gap-2">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-10 text-right">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={safeDuration}
                step={0.1}
                disabled={isBrowser}
                value={Math.min(currentTime, safeDuration)}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Tiến độ phát"
                className="studio-slider flex-1 disabled:opacity-40"
              />
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-10">
                {formatDuration(safeDuration)}
              </span>
            </div>
          </div>

          {/* Right: Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isBrowser && (
              <div className="hidden xl:flex items-center gap-1.5 pr-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Bật tiếng giọng đọc' : 'Tắt tiếng giọng đọc'}
                  className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  {isMuted || voiceVolume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  aria-label="Âm lượng giọng đọc"
                  className="studio-slider w-16"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAmbientPopover((prev) => !prev)}
              title="Sảnh Chill & Âm nền"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                ambientMode !== 'off'
                  ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Coffee className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">
                {ambientMode === 'off'
                  ? 'Sảnh Chill'
                  : AMBIENT_OPTIONS.find((a) => a.id === ambientMode)?.label}
              </span>
            </button>

            <button
              type="button"
              onClick={cycleSpeed}
              title="Đổi tốc độ phát"
              className="hidden sm:inline-flex px-2.5 py-1.5 text-xs font-mono font-medium tabular-nums text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
            >
              {playbackRate}x
            </button>

            {!isBrowser && currentTrack.audioUrl && (
              <a
                href={currentTrack.audioUrl}
                download={currentTrack.fileName}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Tải file</span>
              </a>
            )}

            <button
              type="button"
              onClick={closePlayer}
              aria-label="Đóng trình phát"
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bottom quick-switch strip: Regional voices */}
        <div className="hidden md:flex items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <Volume2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            <span>Chuyển giọng nhanh:</span>
            <div className="flex items-center gap-1">
              {QUICK_VOICES.map((v) => {
                const active = currentTrack.voiceId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={isSwitchingVoice}
                    onClick={() => quickSwitchVoice(v.id)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {v.genderLabel} {v.regionLabel.replace('Miền ', '')}
                  </button>
                );
              })}
              {isSwitchingVoice && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-400 ml-1" />
              )}
            </div>
          </div>

          <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
            {queue.length > 1 ? `Hàng đợi ${queue.length} bản` : 'Đang phát đơn lẻ'}
          </span>
        </div>
      </div>
    </div>
  );
};
