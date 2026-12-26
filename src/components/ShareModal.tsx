import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, MessageCircle, Share2, X } from 'lucide-react';
import { OG_SHARE_BANNER, SUPPORT_ZALO, SUPPORT_ZALO_URL } from '../shared/catalog';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

const SHARE_TITLE = 'Thanh Âm — Phòng Thu Giọng Đọc Kể Chuyện AI';
const SHARE_DESC =
  'Chuyển văn bản dài thành audio kể chuyện tự nhiên giọng Bắc - Nam, 8 cảm xúc, âm nền thư giãn và xuất file MP3 chất lượng cao.';

export const ShareModal: React.FC<ShareModalProps> = ({ open, onClose, onNotify }) => {
  const [copiedType, setCopiedType] = useState<'url' | 'message' | null>(null);
  const [shareUrl, setShareUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    setShareUrl(window.location.origin + window.location.pathname);
    setCopiedType(null);
  }, [open]);

  if (!open) return null;

  const formattedInvite = `${SHARE_TITLE}\n${SHARE_DESC}\nTruy cập ngay: ${shareUrl}\nHỗ trợ Zalo: ${SUPPORT_ZALO}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const hostnameLabel = (() => {
    try {
      return new URL(shareUrl).hostname;
    } catch {
      return 'thanh-am.web';
    }
  })();

  const handleCopy = async (content: string, type: 'url' | 'message') => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedType(type);
      onNotify?.(
        type === 'url' ? 'Đã sao chép đường dẫn trang web.' : 'Đã sao chép lời mời kèm đường dẫn.',
        'success'
      );
      window.setTimeout(() => setCopiedType(null), 2200);
    } catch {
      onNotify?.('Không thể tự sao chép. Hãy chọn và sao chép đường dẫn thủ công.', 'error');
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: SHARE_TITLE,
        text: SHARE_DESC,
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const facebookShareHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Chia sẻ trang web Thanh Âm"
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-view-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Chia sẻ Thanh Âm
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Xem trước thẻ hiển thị khi gửi link qua Zalo, Messenger hoặc Facebook.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Live Social Preview Card */}
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
            <div className="relative aspect-[16/9] bg-slate-900 overflow-hidden">
              <img
                src={OG_SHARE_BANNER}
                alt="Ảnh bìa chia sẻ Thanh Âm"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                <p className="text-[11px] font-medium text-teal-300">{hostnameLabel}</p>
                <p className="text-base font-bold leading-snug mt-0.5">{SHARE_TITLE}</p>
              </div>
            </div>
            <div className="p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {SHARE_DESC}
            </div>
          </div>

          {/* URL Copy Input */}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate">
                {shareUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(shareUrl, 'url')}
              className="px-3.5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              {copiedType === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedType === 'url' ? 'Đã chép' : 'Chép link'}
            </button>
          </div>

          {/* Quick Share Actions */}
          <div className="grid sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleCopy(formattedInvite, 'message')}
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {copiedType === 'message' ? (
                <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              )}
              {copiedType === 'message' ? 'Đã chép lời mời' : 'Chép lời mời gửi Zalo'}
            </button>

            {canNativeShare ? (
              <button
                type="button"
                onClick={handleNativeShare}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                Chia sẻ nhanh
              </button>
            ) : (
              <a
                href={facebookShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Chia sẻ Facebook
              </a>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Cần hỗ trợ cài đặt?</span>
            <a
              href={SUPPORT_ZALO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-400 hover:underline font-mono"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Zalo {SUPPORT_ZALO}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
