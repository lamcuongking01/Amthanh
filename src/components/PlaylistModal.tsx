import React, { useState } from 'react';
import { Check, ListPlus, Plus, X } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import type { ConversionRecord, CoverKey } from '../types/app';
import { COVER_OPTIONS } from '../shared/catalog';

interface PlaylistModalProps {
  conversion: ConversionRecord;
  onClose: () => void;
  onAdded?: (playlistName: string) => void;
}

export const PlaylistModal: React.FC<PlaylistModalProps> = ({ conversion, onClose, onAdded }) => {
  const { playlists, addConversionToPlaylist, createPlaylist } = useData();
  const { activePlanConfig, isUnlimited } = useAuth();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [coverKey, setCoverKey] = useState<CoverKey>('night');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const reachedLimit = !isUnlimited && !activePlanConfig.unlimitedPlaylists && playlists.length >= 3;

  const handleAdd = async (playlistId: string, playlistName: string) => {
    setBusyId(playlistId);
    setError(null);
    try {
      await addConversionToPlaylist(playlistId, conversion);
      setAddedIds((prev) => new Set(prev).add(playlistId));
      onAdded?.(playlistName);
    } catch {
      setError('Không thể thêm vào danh sách phát. Vui lòng thử lại.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError('Vui lòng nhập tên danh sách phát.');
      return;
    }
    if (reachedLimit) {
      setError('Gói Miễn phí giới hạn tối đa 3 danh sách phát. Vui lòng nâng cấp để tạo không giới hạn.');
      return;
    }
    setBusyId('new');
    setError(null);
    try {
      const created = await createPlaylist(newName, newDesc, coverKey);
      await addConversionToPlaylist(created.id, conversion);
      setAddedIds((prev) => new Set(prev).add(created.id));
      onAdded?.(created.name);
      setNewName('');
      setNewDesc('');
      setCreating(false);
    } catch {
      setError('Không thể tạo danh sách phát mới.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Thêm vào danh sách phát</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{conversion.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4">
          {error && (
            <p className="text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {playlists.length > 0 ? (
            <div className="space-y-2">
              {playlists.map((pl) => {
                const isAdded = addedIds.has(pl.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    disabled={busyId === pl.id || isAdded}
                    onClick={() => handleAdd(pl.id, pl.name)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-teal-600 dark:hover:border-teal-400 hover:bg-teal-50/40 dark:hover:bg-teal-950/40 text-left transition-colors disabled:opacity-75"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{pl.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{pl.trackCount} bản đọc</p>
                    </div>
                    {isAdded ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                        <Check className="w-4 h-4" />
                        Đã thêm
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
                        <ListPlus className="w-4 h-4" />
                        {busyId === pl.id ? 'Đang thêm...' : 'Thêm'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-3">
              Bạn chưa có danh sách phát nào. Hãy tạo danh sách đầu tiên bên dưới.
            </p>
          )}

          {!creating ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="w-full py-2.5 border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-600 dark:hover:border-teal-400 hover:text-teal-700 dark:hover:text-teal-300 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Tạo danh sách phát mới
            </button>
          ) : (
            <form onSubmit={handleCreateAndAdd} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tên danh sách phát</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={120}
                  placeholder="Ví dụ: Truyện đêm khuya yêu thích"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mô tả ngắn</label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  maxLength={500}
                  placeholder="Ghi chú tùy chọn..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Chọn ảnh bìa</label>
                <div className="grid grid-cols-4 gap-2">
                  {COVER_OPTIONS.map((cov) => (
                    <button
                      key={cov.key}
                      type="button"
                      onClick={() => setCoverKey(cov.key)}
                      className={`h-12 rounded-lg overflow-hidden border-2 transition-colors ${
                        coverKey === cov.key ? 'border-teal-700 dark:border-teal-400' : 'border-slate-200 dark:border-slate-700'
                      }`}
                      title={cov.label}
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
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'new'}
                  className="px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 rounded-lg disabled:opacity-60"
                >
                  {busyId === 'new' ? 'Đang tạo...' : 'Tạo & thêm bản đọc'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
