import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  KeyRound,
  ListPlus,
  Lock,
  LockOpen,
  Play,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import {
  getLocalAccessCode,
  isEncryptedPayload,
  normalizeAccessCode,
} from '../lib/cryptoStore';
import {
  VOICE_OPTIONS,
  formatDuration,
  formatFileSize,
  getEmotionById,
  getLanguageByCode,
} from '../shared/catalog';
import type { ConversionRecord } from '../types/app';
import { PlaylistModal } from './PlaylistModal';

interface HistoryViewProps {
  onReopenInStudio: (conv: ConversionRecord, fullText: string) => void;
  onGoToStudio: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  onReopenInStudio,
  onGoToStudio,
  onNotify,
}) => {
  const { isDemoMode } = useAuth();
  const { isDemoMode } = useAuth();
  const {
    conversions,
    loadingData,
    hasMoreConversions,
    loadingMoreConversions,
    loadMoreConversions,
    localAudioIds,
    playConversion,
    downloadConversion,
    deleteConversion,
    loadConversionScript,
    decryptConversionPreview,
  } = useData();

  const [queryText, setQueryText] = useState('');
  const [voiceFilter, setVoiceFilter] = useState('all');
  const [playlistTarget, setPlaylistTarget] = useState<ConversionRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Per-session decrypted previews & verified codes keyed by conversion ID
  const [unlockedPreviews, setUnlockedPreviews] = useState<Record<string, string>>({});
  const [unlockedCodes, setUnlockedCodes] = useState<Record<string, string>>({});

  // Unlock modal state
  const [unlockTarget, setUnlockTarget] = useState<ConversionRecord | null>(null);
  const [unlockMode, setUnlockMode] = useState<'view' | 'reopen'>('view');
  const [codeInput, setCodeInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return conversions.filter((item) => {
      if (voiceFilter !== 'all' && item.voiceId !== voiceFilter) return false;
      if (!q) return true;
      const unlocked = unlockedPreviews[item.id] || '';
      const plainPreview = isEncryptedPayload(item.scriptPreview) ? '' : item.scriptPreview;
      return (
        item.title.toLowerCase().includes(q) ||
        item.voiceLabel.toLowerCase().includes(q) ||
        unlocked.toLowerCase().includes(q) ||
        plainPreview.toLowerCase().includes(q)
      );
    });
  }, [conversions, queryText, voiceFilter, unlockedPreviews]);

  const isConvEncrypted = (conv: ConversionRecord) =>
    Boolean(conv.isEncrypted) || isEncryptedPayload(conv.scriptPreview);

  const openUnlockModal = (conv: ConversionRecord, mode: 'view' | 'reopen') => {
    setUnlockTarget(conv);
    setUnlockMode(mode);
    setCodeInput('');
    setUnlockError(null);
  };

  const handleConfirmUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    const normalized = normalizeAccessCode(codeInput);
    if (normalized.length !== 5) {
      setUnlockError('Vui lòng nhập đủ 5 ký tự (chữ và số).');
      return;
    }

    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const previewText = await decryptConversionPreview(unlockTarget, normalized);
      setUnlockedPreviews((prev) => ({ ...prev, [unlockTarget.id]: previewText }));
      setUnlockedCodes((prev) => ({ ...prev, [unlockTarget.id]: normalized }));

      if (unlockMode === 'reopen') {
        const fullText = await loadConversionScript(unlockTarget.id, normalized);
        const target = unlockTarget;
        setUnlockTarget(null);
        onReopenInStudio(target, fullText);
      } else {
        setUnlockTarget(null);
        onNotify(`Đã giải mã bản thu "${unlockTarget.title}".`, 'success');
      }
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Mã 5 ký tự không chính xác.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handlePlay = async (conv: ConversionRecord) => {
    const ok = await playConversion(conv);
    if (!ok) {
      onNotify('Bản âm thanh chưa có trên thiết bị này. Nhấn "Mở lại" để tạo lại file MP3.', 'error');
    }
  };

  const handleDownload = async (conv: ConversionRecord) => {
    const ok = await downloadConversion(conv);
    if (!ok) {
      onNotify('File MP3 chỉ được lưu cục bộ trên thiết bị đã tạo. Nhấn "Mở lại" để xuất lại.', 'error');
    }
  };

  const handleReopen = async (conv: ConversionRecord) => {
    if (isConvEncrypted(conv) && !unlockedCodes[conv.id]) {
      openUnlockModal(conv, 'reopen');
      return;
    }
    setBusyId(conv.id);
    try {
      const fullText = await loadConversionScript(conv.id, unlockedCodes[conv.id]);
      onReopenInStudio(conv, fullText);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cần mã 5 ký tự để mở lại.', 'error');
      openUnlockModal(conv, 'reopen');
    } finally {
      setBusyId(null);
    }
  };

  const handleLockBack = (id: string) => {
    setUnlockedPreviews((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setUnlockedCodes((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const handleDelete = async (conv: ConversionRecord) => {
    if (!window.confirm(`Xóa bản đọc "${conv.title}" khỏi lịch sử?`)) return;
    setBusyId(conv.id);
    try {
      await deleteConversion(conv.id);
      handleLockBack(conv.id);
      onNotify('Đã xóa bản đọc khỏi lịch sử.', 'success');
    } catch {
      onNotify('Không thể xóa bản đọc lúc này.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const localSavedCode = unlockTarget ? getLocalAccessCode(unlockTarget.id) : null;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Lịch sử chuyển đổi (Đã mã hóa)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Mỗi bản thu được bảo vệ bằng mã 5 ký tự chữ và số riêng biệt (AES-256). Chỉ người có mã mới xem hoặc nạp lại nội dung.
          </p>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          Tổng cộng {conversions.length} bản thu
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Tìm theo tiêu đề hoặc giọng đọc..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>
        <select
          value={voiceFilter}
          onChange={(e) => setVoiceFilter(e.target.value)}
          aria-label="Lọc theo giọng đọc"
          className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600"
        >
          <option value="all">Tất cả giọng đọc</option>
          {VOICE_OPTIONS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.fullLabel}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      {loadingData ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {[1, 2, 3].map((k) => (
            <div key={k} className="p-5 animate-pulse flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/3" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-2/3" />
              </div>
              <div className="h-8 bg-slate-100 dark:bg-slate-800 rounded w-24" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            {conversions.length === 0
              ? 'Chưa có bản thu nào trong lịch sử'
              : 'Không tìm thấy bản thu phù hợp'}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            {conversions.length === 0
              ? 'Hãy bắt đầu chuyển đổi đoạn văn bản đầu tiên tại phòng thu để nhận mã 5 ký tự bảo mật.'
              : 'Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc giọng đọc.'}
          </p>
          {conversions.length === 0 && (
            <button
              type="button"
              onClick={onGoToStudio}
              className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              Mở phòng thu
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {filtered.map((conv) => {
            const hasLocal = localAudioIds.has(conv.id);
            const encrypted = isConvEncrypted(conv);
            const unlockedText = unlockedPreviews[conv.id];
            const verifiedCode = unlockedCodes[conv.id];
            const em = getEmotionById(conv.emotion);
            const lang = getLanguageByCode(conv.language);
            const dateText = conv.createdAt
              ? conv.createdAt.toDate().toLocaleDateString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Vừa xong';

            return (
              <div
                key={conv.id}
                className="p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {conv.title}
                    </h3>
                    {encrypted && !unlockedText && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 dark:text-teal-300">
                        <Lock className="w-3 h-3" />
                        Đã mã hóa
                      </span>
                    )}
                    {encrypted && unlockedText && verifiedCode && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        <LockOpen className="w-3 h-3" />
                        Mã: {verifiedCode}
                      </span>
                    )}
                  </div>

                  {encrypted && !unlockedText ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 italic">
                      Nội dung đã được mã hóa AES-256 · Nhấn &ldquo;Giải mã&rdquo; và nhập mã 5 ký tự để xem.
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {unlockedText || conv.scriptPreview}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-2">
                    <span>{conv.voiceLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{em.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{lang.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{conv.wordCount.toLocaleString('vi-VN')} từ</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(conv.durationSec)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(conv.fileSizeBytes)} ({conv.bitrate} kbps)</span>
                    <span aria-hidden="true">·</span>
                    <span>{dateText}</span>
                    {!hasLocal && !isDemoMode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          Cần tạo lại trên thiết bị này
                        </span>
                      </>
                    )}
                    {!hasLocal && isDemoMode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-teal-700 dark:text-teal-400 font-medium">
                          Đọc trực tiếp bằng trình duyệt
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {encrypted && !unlockedText && (
                    <button
                      type="button"
                      onClick={() => openUnlockModal(conv, 'view')}
                      className="px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Giải mã
                    </button>
                  )}
                  {encrypted && unlockedText && (
                    <button
                      type="button"
                      onClick={() => handleLockBack(conv.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Lock className="w-3 h-3" />
                      Khóa lại
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handlePlay(conv)}
                    disabled={!hasLocal && !(isDemoMode && !encrypted)}
                    className="px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 disabled:bg-slate-300 dark:disabled:bg-slate-700 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Nghe
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(conv)}
                    disabled={!hasLocal}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    MP3
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaylistTarget(conv)}
                    className="px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    Lưu list
                  </button>
                  <button
                    type="button"
                    disabled={busyId === conv.id}
                    onClick={() => handleReopen(conv)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                    title="Mở lại văn bản trong phòng thu"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Mở lại
                  </button>
                  <button
                    type="button"
                    disabled={busyId === conv.id}
                    onClick={() => handleDelete(conv)}
                    aria-label={`Xóa ${conv.title}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {hasMoreConversions && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMoreConversions}
                onClick={loadMoreConversions}
                className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loadingMoreConversions ? 'Đang tải thêm...' : 'Tải thêm bản thu'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unlock 5-char Code Modal */}
      {unlockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmUnlock}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-sm shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Giải mã lịch sử
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Bản thu:</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {unlockTarget.title}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nhập mã bảo mật 5 ký tự (gồm cả chữ và số)
                </label>
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(normalizeAccessCode(e.target.value))}
                  maxLength={5}
                  autoFocus
                  placeholder="Ví dụ: K7P2M"
                  className="w-full px-4 py-2.5 text-center font-mono text-lg font-bold tracking-[0.3em] uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {localSavedCode && (
                <div className="flex items-center justify-between text-xs bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-teal-800 dark:text-teal-300">
                    <Eye className="w-3.5 h-3.5" />
                    Mã lưu trên máy này: <strong className="font-mono tracking-widest">{localSavedCode}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCodeInput(localSavedCode)}
                      className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      Điền
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(localSavedCode);
                        onNotify(`Đã sao chép mã ${localSavedCode}.`, 'success');
                      }}
                      className="text-teal-700 dark:text-teal-400"
                      aria-label="Sao chép mã"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {unlockError && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {unlockError}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={unlockBusy || codeInput.length !== 5}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-50"
              >
                {unlockBusy ? 'Đang giải mã...' : unlockMode === 'reopen' ? 'Giải mã & Mở lại' : 'Giải mã xem ngay'}
              </button>
            </div>
          </form>
        </div>
      )}

      {playlistTarget && (
        <PlaylistModal
          conversion={playlistTarget}
          onClose={() => setPlaylistTarget(null)}
          onAdded={(name) => onNotify(`Đã thêm bản đọc vào "${name}".`, 'success')}
        />
      )}
    </div>
  );
};
