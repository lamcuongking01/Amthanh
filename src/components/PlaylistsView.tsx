import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  ListMusic,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { getLocalAudioBlob, getLocalScript } from '../lib/audioStore';
import { isEncryptedPayload } from '../lib/cryptoStore';
import { makeSafeFileName } from '../lib/audioEngine';
import {
  COVER_OPTIONS,
  formatDuration,
  getEmotionById,
} from '../shared/catalog';
import type { CoverKey, PlayerTrack, PlaylistRecord, PlaylistTrackRecord } from '../types/app';

interface PlaylistsViewProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onGoToPlans: () => void;
}

function getCoverSrc(key: CoverKey): string | undefined {
  return COVER_OPTIONS.find((c) => c.key === key)?.src;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({ onNotify, onGoToPlans }) => {
  const {
    playlists,
    hasMorePlaylists,
    loadingMorePlaylists,
    loadMorePlaylists,
    conversions,
    createPlaylist,
    deletePlaylist,
    fetchPlaylistTracks,
    addConversionToPlaylist,
    removeTrackFromPlaylist,
    playTrack,
  } = useData();
  const { isDemoMode, activePlanConfig, isUnlimited } = useAuth();

  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistRecord | null>(null);
  const [tracks, setTracks] = useState<PlaylistTrackRecord[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCover, setNewCover] = useState<CoverKey>('night');
  const [creating, setCreating] = useState(false);

  const [showAddPicker, setShowAddPicker] = useState(false);

  const reachedLimit = !isUnlimited && !activePlanConfig.unlimitedPlaylists && playlists.length >= 3;

  useEffect(() => {
    if (!selectedPlaylist) {
      setTracks([]);
      return;
    }
    let active = true;
    setLoadingTracks(true);
    fetchPlaylistTracks(selectedPlaylist.id)
      .then((res) => {
        if (active) setTracks(res);
      })
      .finally(() => {
        if (active) setLoadingTracks(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPlaylist?.id, fetchPlaylistTracks]);

  useEffect(() => {
    if (!selectedPlaylist) return;
    const latest = playlists.find((p) => p.id === selectedPlaylist.id);
    if (!latest) {
      setSelectedPlaylist(null);
    } else if (latest.trackCount !== selectedPlaylist.trackCount || latest.name !== selectedPlaylist.name) {
      setSelectedPlaylist(latest);
    }
  }, [playlists, selectedPlaylist]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onNotify('Vui lòng nhập tên danh sách phát.', 'error');
      return;
    }
    if (reachedLimit) {
      onNotify('Gói Miễn phí giới hạn tối đa 3 danh sách phát. Vui lòng nâng cấp.', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await createPlaylist(newName, newDesc, newCover);
      setNewName('');
      setNewDesc('');
      setShowCreateModal(false);
      setSelectedPlaylist(created);
      onNotify(`Đã tạo danh sách "${created.name}".`, 'success');
    } catch {
      onNotify('Không thể tạo danh sách phát.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDeletePlaylist = async (pl: PlaylistRecord) => {
    if (!window.confirm(`Xóa danh sách phát "${pl.name}"? Các bản gốc trong lịch sử vẫn được giữ nguyên.`)) return;
    try {
      await deletePlaylist(pl.id);
      if (selectedPlaylist?.id === pl.id) setSelectedPlaylist(null);
      onNotify('Đã xóa danh sách phát.', 'success');
    } catch {
      onNotify('Không thể xóa danh sách phát.', 'error');
    }
  };

  const handlePlayQueue = async (startIndex = 0) => {
    const builtQueue: PlayerTrack[] = [];
    for (const tr of tracks) {
      const blob = await getLocalAudioBlob(tr.conversionId);
      const script = (await getLocalScript(tr.conversionId)) || '';
      const convMeta = conversions.find((c) => c.id === tr.conversionId);
      const rawScript = script || convMeta?.scriptPreview || '';
      const safeSourceText = rawScript && !isEncryptedPayload(rawScript) ? rawScript : '';
      if (!blob) {
        if (isDemoMode && safeSourceText) {
          builtQueue.push({
            id: tr.conversionId,
            title: tr.title,
            voiceId: convMeta?.voiceId,
            voiceLabel: tr.voiceLabel,
            emotionId: tr.emotion,
            emotionLabel: getEmotionById(tr.emotion).label,
            language: convMeta?.language || 'vi-VN',
            durationSec: tr.durationSec,
            bitrate: 0,
            audioUrl: '',
            fileName: makeSafeFileName(tr.title, 'mp3'),
            speed: convMeta?.speed || 1.0,
            sourceText: safeSourceText,
            providerUsed: 'browser',
          });
        }
        continue;
      }
      builtQueue.push({
        id: tr.conversionId,
        title: tr.title,
        voiceId: convMeta?.voiceId,
        voiceLabel: tr.voiceLabel,
        emotionId: tr.emotion,
        emotionLabel: getEmotionById(tr.emotion).label,
        language: convMeta?.language || 'vi-VN',
        durationSec: tr.durationSec,
        bitrate: convMeta?.bitrate || 192,
        audioUrl: URL.createObjectURL(blob),
        fileName: makeSafeFileName(tr.title, blob.type.includes('wav') ? 'wav' : 'mp3'),
        speed: convMeta?.speed || 1.0,
        sourceText: safeSourceText,
        providerUsed: 'edge',
      });
    }
    if (builtQueue.length === 0) {
      onNotify('Chưa có file âm thanh nào lưu trên thiết bị này cho danh sách phát.', 'error');
      return;
    }
    const targetIdx = Math.min(startIndex, builtQueue.length - 1);
    playTrack(builtQueue[targetIdx], builtQueue, targetIdx);
  };

  const handleAddFromHistory = async (convId: string) => {
    if (!selectedPlaylist) return;
    const conv = conversions.find((c) => c.id === convId);
    if (!conv) return;
    try {
      await addConversionToPlaylist(selectedPlaylist.id, conv);
      const updated = await fetchPlaylistTracks(selectedPlaylist.id);
      setTracks(updated);
      onNotify(`Đã thêm "${conv.title}" vào danh sách.`, 'success');
    } catch {
      onNotify('Không thể thêm bản đọc.', 'error');
    }
  };

  const handleRemoveTrack = async (trackId: string) => {
    if (!selectedPlaylist) return;
    try {
      await removeTrackFromPlaylist(selectedPlaylist.id, trackId);
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      onNotify('Đã gỡ bản đọc khỏi danh sách.', 'success');
    } catch {
      onNotify('Không thể gỡ bản đọc.', 'error');
    }
  };

  if (selectedPlaylist) {
    const covSrc = getCoverSrc(selectedPlaylist.coverKey);
    const totalDuration = tracks.reduce((sum, t) => sum + (t.durationSec || 0), 0);

    return (
      <div className="space-y-6 pb-8">
        <button
          type="button"
          onClick={() => setSelectedPlaylist(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại tất cả danh sách
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row gap-6 items-start sm:items-center">
          <div className="w-28 h-28 rounded-xl overflow-hidden bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700">
            {covSrc ? (
              <img
                src={covSrc}
                alt={selectedPlaylist.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-teal-400">
                <AudioLines className="w-10 h-10" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Danh sách phát yêu thích</p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{selectedPlaylist.name}</h1>
            {selectedPlaylist.description && (
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{selectedPlaylist.description}</p>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-2">
              {tracks.length} bản đọc · Tổng thời lượng {formatDuration(totalDuration)}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 mt-4">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => handlePlayQueue(0)}
                className="px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 disabled:bg-slate-300 dark:disabled:bg-slate-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                Phát tất cả
              </button>
              <button
                type="button"
                onClick={() => setShowAddPicker(true)}
                className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-lg inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm từ lịch sử
              </button>
              <button
                type="button"
                onClick={() => handleDeletePlaylist(selectedPlaylist)}
                className="px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa danh sách
              </button>
            </div>
          </div>
        </div>

        {loadingTracks ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Đang tải các bản đọc...
          </div>
        ) : tracks.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">Danh sách phát đang trống</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
              Chọn các bản đọc đã tạo từ lịch sử để thêm vào danh sách nghe liên tục này.
            </p>
            <button
              type="button"
              onClick={() => setShowAddPicker(true)}
              className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 text-white text-sm font-semibold rounded-lg"
            >
              Thêm bản đọc từ lịch sử
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {tracks.map((tr, idx) => (
              <div
                key={tr.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className="text-xs font-mono tabular-nums text-slate-400 w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{tr.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {tr.voiceLabel} · {getEmotionById(tr.emotion).label} · {formatDuration(tr.durationSec)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePlayQueue(idx)}
                    className="p-2 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-md"
                    title="Phát từ bài này"
                  >
                    <Play className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveTrack(tr.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md"
                    title="Gỡ khỏi danh sách"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {showAddPicker && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-lg max-h-[75vh] flex flex-col overflow-hidden shadow-xl">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Thêm bản đọc từ lịch sử</h3>
                <button
                  type="button"
                  onClick={() => setShowAddPicker(false)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {conversions.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
                    Chưa có bản đọc nào trong lịch sử. Hãy tạo âm thanh trong phòng thu trước.
                  </p>
                ) : (
                  conversions.map((conv) => (
                    <div key={conv.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{conv.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {conv.voiceLabel} · {formatDuration(conv.durationSec)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddFromHistory(conv.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-md shrink-0"
                      >
                        Thêm
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Danh sách phát yêu thích
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Tạo bộ sưu tập truyện audio, sách nói và podcast để nghe liền mạch theo chủ đề.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (reachedLimit) {
              onNotify('Gói Miễn phí giới hạn 3 danh sách phát. Hãy nâng cấp để tạo không giới hạn.', 'error');
              onGoToPlans();
              return;
            }
            setShowCreateModal(true);
          }}
          className="px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Tạo danh sách mới
        </button>
      </div>

      {playlists.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-4">
            <ListMusic className="w-6 h-6" />
          </div>
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">Chưa có danh sách phát nào</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            Tạo danh sách phát đầu tiên để gom những câu chuyện bạn yêu thích vào một nơi.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 text-white text-sm font-semibold rounded-lg"
          >
            Tạo danh sách đầu tiên
          </button>
        </div>
      ) : (
        <div className="space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {playlists.map((pl) => {
            const covSrc = getCoverSrc(pl.coverKey);
            return (
              <div
                key={pl.id}
                onClick={() => setSelectedPlaylist(pl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedPlaylist(pl);
                }}
                className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 dark:hover:border-teal-400 rounded-xl overflow-hidden transition-colors cursor-pointer flex flex-col"
              >
                <div className="aspect-[16/10] w-full bg-slate-800 overflow-hidden">
                  {covSrc ? (
                    <img
                      src={covSrc}
                      alt={pl.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-teal-400">
                      <AudioLines className="w-10 h-10" />
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">{pl.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {pl.description || 'Bộ sưu tập âm thanh kể chuyện yêu thích'}
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{pl.trackCount} bản đọc</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeletePlaylist(pl);
                      }}
                      className="text-slate-400 hover:text-rose-600 p-1"
                      aria-label={`Xóa ${pl.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {hasMorePlaylists && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              disabled={loadingMorePlaylists}
              onClick={loadMorePlaylists}
              className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 rounded-lg transition-colors"
            >
              {loadingMorePlaylists ? 'Đang tải thêm...' : 'Tải thêm danh sách phát'}
            </button>
          </div>
        )}
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Tạo danh sách phát mới</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tên danh sách</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={120}
                  placeholder="Ví dụ: Truyện cổ tích cho bé"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Mô tả</label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Ghi chú chủ đề hoặc giọng đọc..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Ảnh bìa</label>
                <div className="grid grid-cols-4 gap-2">
                  {COVER_OPTIONS.map((cov) => (
                    <button
                      key={cov.key}
                      type="button"
                      onClick={() => setNewCover(cov.key)}
                      className={`h-14 rounded-lg overflow-hidden border-2 ${
                        newCover === cov.key ? 'border-teal-700 dark:border-teal-400' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {cov.src ? (
                        <img
                          src={cov.src}
                          alt={cov.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-slate-800 flex items-center justify-center text-[10px] text-slate-200">
                          Tối giản
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 rounded-lg disabled:opacity-60"
              >
                {creating ? 'Đang tạo...' : 'Tạo danh sách'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
