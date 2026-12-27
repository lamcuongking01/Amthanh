import React, { useState } from 'react';
import { AudioLines, Check, Copy, ExternalLink, Loader2, LogIn, Moon, Share2, Sun } from 'lucide-react';
import { HERO_STUDIO_IMAGE, SUPPORT_ZALO, SUPPORT_ZALO_URL, VOICE_OPTIONS } from '../shared/catalog';
import { ShareModal } from './ShareModal';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

const FIREBASE_AUTH_SETTINGS_URL =
  'https://console.firebase.google.com/project/gen-lang-client-0155539935/authentication/settings';

export const LoginView: React.FC = () => {
  const { signInWithGoogle, enterDemoMode, signingIn, authError, authErrorCode } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1120] flex flex-col transition-colors duration-200">
      {/* Clean 3-zone Top Bar Contract */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <AudioLines className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <span>Thanh Âm</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#giong-doc" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Giọng đọc
            </a>
            <a href="#tinh-nang" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Tính năng
            </a>
            <a href="#chat-luong" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Xuất MP3
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Chuyển giao diện Sáng Tối"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-semibold text-white dark:text-slate-950 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              Đăng nhập Google
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero */}
      <main id="top" className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-teal-700 dark:text-teal-400 mb-3">
                Phòng thu kể chuyện âm thanh đa ngôn ngữ
              </p>
              <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.12] text-balance mb-5">
                Chuyển văn bản thành giọng kể chuyện tự nhiên
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl mb-8">
                Biến truyện ngắn, sách nói, kịch bản podcast hay tài liệu dài không giới hạn số từ thành file âm thanh MP3 chất lượng cao. Đầy đủ giọng nam và nữ miền Bắc, miền Nam với tùy chỉnh cảm xúc, tốc độ đọc và âm nền kể chuyện.
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-6">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="px-6 py-3 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 disabled:opacity-60 text-white dark:text-slate-950 text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2.5 whitespace-nowrap"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1H12v2.9h5.35c-.23 1.47-1.7 4.3-5.35 4.3-3.22 0-5.85-2.67-5.85-5.95S8.78 6.4 12 6.4c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.85 14.55 3 12 3 6.97 3 2.9 7.03 2.9 12S6.97 21 12 21c5.25 0 8.75-3.68 8.75-8.88 0-.6-.07-1.05-.15-1.52z"
                      />
                    </svg>
                  )}
                  Bắt đầu bằng tài khoản Google
                </button>
                <button
                  type="button"
                  onClick={enterDemoMode}
                  className="px-5 py-3 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  Dùng thử không cần đăng nhập
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
                Đăng nhập Google để đồng bộ đám mây & xuất MP3 · Hoặc dùng thử ngay chế độ Demo lưu cục bộ trên máy.
              </p>

              {authError && (
                <div className="text-sm text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-3 max-w-xl space-y-2">
                  <p>{authError}</p>
                  {(authErrorCode === 'auth/unauthorized-domain' || authErrorCode === 'auth/file-protocol') && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      {authErrorCode === 'auth/unauthorized-domain' && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(window.location.hostname);
                                setCopiedDomain(true);
                                window.setTimeout(() => setCopiedDomain(false), 2000);
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-700 text-slate-800 dark:text-slate-100 font-medium hover:bg-rose-100/60 dark:hover:bg-slate-800 transition-colors"
                          >
                            {copiedDomain ? (
                              <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedDomain ? 'Đã chép tên miền' : `Chép: ${window.location.hostname}`}
                          </button>
                          <a
                            href={FIREBASE_AUTH_SETTINGS_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-700 hover:bg-rose-800 text-white font-semibold transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Mở Firebase Authorized domains
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={enterDemoMode}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold transition-colors"
                      >
                        Vào phòng thu Demo ngay
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-3 gap-4 text-sm text-slate-700 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>Đa nguồn giọng AI</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>Xuất MP3 đến 320 kbps</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>Sóng âm & âm nền dịu</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative w-full aspect-[16/10] lg:aspect-auto lg:h-full min-h-[320px] rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <img
                  src={HERO_STUDIO_IMAGE}
                  alt="Phòng thu âm kể chuyện Thanh Âm với micro chuyên nghiệp"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                  <p className="text-sm font-semibold">Studio kể chuyện trực tuyến</p>
                  <p className="text-xs text-slate-200 mt-1">
                    Hỗ trợ 9 ngôn ngữ · 8 sắc thái cảm xúc · Đa nguồn giọng AI ổn định
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Voices Showcase */}
        <section id="giong-doc" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="max-w-7xl mx-auto px-6 py-14">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                Bộ sưu tập giọng đọc Nam và Nữ Bắc - Nam
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Lựa chọn chất giọng vùng miền phù hợp nhất với thể loại truyện và phong cách nội dung của bạn.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {VOICE_OPTIONS.slice(0, 4).map((voice) => (
                <div
                  key={voice.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-slate-50/60 dark:bg-slate-800/40 flex flex-col justify-between"
                >
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                      <span>{voice.genderLabel}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{voice.regionLabel}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">{voice.name}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{voice.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core Features Strip */}
        <section id="tinh-nang" className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1120]">
          <div className="max-w-7xl mx-auto px-6 py-14">
            <div id="chat-luong" className="grid md:grid-cols-3 gap-8">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  01. Đa nguồn giọng AI luôn có tiếng
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Kết hợp Microsoft Edge Neural, Gemini AI và giọng đọc trình duyệt dự phòng giúp bạn luôn nghe mượt và xuất file MP3 44.1 kHz chuẩn.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  02. Sóng âm trực tiếp & Âm nền kể chuyện
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Theo dõi dải sóng âm phản ứng theo giọng đọc thời gian thực và pha trộn tiếng mưa đêm, lò sưởi ấm hoặc nhạc êm nền khi nghe truyện.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  03. Danh sách phát & Nút chuyển tiện lợi
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Chuyển giao diện Sáng / Tối, đổi nhanh giọng Bắc - Nam ngay trên trình phát, chuyển bài trước sau và tự động phát danh sách yêu thích.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>Thanh Âm — Phòng thu giọng đọc kể chuyện</span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              <Share2 className="w-3.5 h-3.5" />
              Chia sẻ trang web
            </button>
            <span aria-hidden="true">·</span>
            <span>Đăng nhập an toàn qua Google</span>
            <span aria-hidden="true">·</span>
            <a
              href={SUPPORT_ZALO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-sky-700 dark:text-sky-400 hover:underline font-mono"
            >
              Hỗ trợ Zalo: {SUPPORT_ZALO}
            </a>
          </div>
        </div>
      </footer>

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
};
