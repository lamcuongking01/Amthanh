import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  CreditCard,
  History,
  ListMusic,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { SUPPORT_ZALO, SUPPORT_ZALO_URL } from './shared/catalog';
import { ShareModal } from './components/ShareModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider, useData } from './contexts/DataContext';
import { LoginView } from './components/LoginView';
import { StudioView } from './components/StudioView';
import { HistoryView } from './components/HistoryView';
import { PlaylistsView } from './components/PlaylistsView';
import { PlansView } from './components/PlansView';
import { AdminView } from './components/AdminView';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { ChillLoungeControl } from './components/ChillLoungeControl';
import type { ActiveTab, ConversionRecord } from './types/app';

interface StudioDraft {
  key: number;
  title: string;
  text: string;
  voiceId: string;
  emotionId: string;
  language: string;
  speed: number;
}

const WorkspaceShell: React.FC = () => {
  const {
    user,
    profile,
    authReady,
    isDemoMode,
    isAdmin,
    activePlanConfig,
    signingIn,
    reauthenticating,
    signInWithGoogle,
    reauthenticateWithGoogle,
    exitDemoMode,
    logout,
  } = useAuth();
  const { currentTrack } = useData();
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [studioDraft, setStudioDraft] = useState<StudioDraft>({
    key: 1,
    title: '',
    text: '',
    voiceId: 'nam-bac',
    emotionId: 'warm',
    language: 'vi-VN',
    speed: 1.0,
  });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0b1120] flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-teal-700 dark:text-teal-400" />
        <p className="text-sm font-medium">Đang tải phòng thu Thanh Âm...</p>
      </div>
    );
  }

  if (!user && !isDemoMode) {
    return <LoginView />;
  }

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'studio', label: 'Phòng thu', icon: <Mic className="w-4 h-4" /> },
    { id: 'history', label: 'Lịch sử', icon: <History className="w-4 h-4" /> },
    { id: 'playlists', label: 'Danh sách phát', icon: <ListMusic className="w-4 h-4" /> },
    { id: 'plans', label: 'Gói cước', icon: <CreditCard className="w-4 h-4" /> },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Quản trị Admin',
      icon: <ShieldCheck className="w-4 h-4" />,
    });
  }

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleReopenInStudio = (conv: ConversionRecord, fullText: string) => {
    setStudioDraft({
      key: Date.now(),
      title: conv.title,
      text: fullText,
      voiceId: conv.voiceId,
      emotionId: conv.emotion,
      language: conv.language,
      speed: conv.speed,
    });
    handleSelectTab('studio');
    notify('Đã nạp lại kịch bản vào phòng thu.', 'success');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleSelectTab('studio')}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
        >
          <AudioLines className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <span>Thanh Âm</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Share + Theme Switch + Zalo Support + Account Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Share2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            Chia sẻ trang web
          </span>
          <span className="text-[11px] font-semibold">Gửi link</span>
        </button>

        <a
          href={SUPPORT_ZALO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <MessageCircle className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Hỗ trợ Zalo
          </span>
          <span className="font-mono font-semibold tabular-nums">{SUPPORT_ZALO}</span>
        </a>

        <button
          type="button"
          onClick={toggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-600" />
            )}
            Giao diện {theme === 'dark' ? 'Tối' : 'Sáng'}
          </span>
          <span className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold">Đổi</span>
        </button>

        <div className="flex items-center gap-3 min-w-0">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Tài khoản'}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950 flex items-center justify-center text-sm font-bold shrink-0">
              {(isDemoMode ? 'D' : (user?.displayName || user?.email || 'U')[0]).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {isDemoMode ? 'Khách dùng thử' : profile?.displayName || user?.displayName || 'Người dùng'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isDemoMode
                ? 'Chế độ Demo · Lưu cục bộ'
                : isAdmin
                ? 'Admin · Vô hạn'
                : activePlanConfig.name}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {isDemoMode ? (
            <>
              <button
                type="button"
                disabled={signingIn}
                onClick={signInWithGoogle}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => {
                  exitDemoMode();
                  notify('Đã thoát chế độ Demo.', 'success');
                }}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Thoát Demo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={reauthenticating}
                onClick={async () => {
                  const res = await reauthenticateWithGoogle();
                  if (res.ok) {
                    notify('Đã xác thực lại tài khoản Google thành công.', 'success');
                  } else if (!res.cancelled && res.error) {
                    notify(res.error, 'error');
                  }
                }}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reauthenticating ? 'animate-spin' : ''}`} />
                Xác thực lại
              </button>

              <button
                type="button"
                onClick={logout}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Đăng xuất
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  const tabTitles: Record<ActiveTab, string> = {
    studio: 'Phòng thu giọng đọc',
    history: 'Lịch sử chuyển đổi',
    playlists: 'Danh sách phát yêu thích',
    plans: 'Gói cước & Thanh toán',
    admin: 'Quản trị hệ thống',
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1120] flex transition-colors duration-200">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] max-w-[82vw] h-full shadow-xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Mở menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">Thanh Âm / </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {tabTitles[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 text-xs text-slate-600 dark:text-slate-300">
            {isDemoMode ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                  Chế độ Demo
                </span>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={signInWithGoogle}
                  className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Đăng nhập Google
                </button>
              </div>
            ) : (
              <>
                <span className="hidden md:inline truncate max-w-[180px]">{user?.email}</span>
                {isAdmin && (
                  <span className="hidden sm:inline font-semibold text-teal-800 dark:text-teal-300 whitespace-nowrap">
                    Quyền Admin
                  </span>
                )}
              </>
            )}
            <ChillLoungeControl />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              title={theme === 'dark' ? 'Chuyển giao diện Sáng' : 'Chuyển giao diện Tối'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main
          className={`flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 ${
            currentTrack ? 'pb-36' : ''
          }`}
        >
          <div key={activeTab} className="animate-view-enter">
            {activeTab === 'studio' && (
              <StudioView
                key={studioDraft.key}
                initialTitle={studioDraft.title}
                initialText={studioDraft.text}
                initialVoiceId={studioDraft.voiceId}
                initialEmotionId={studioDraft.emotionId}
                initialLanguage={studioDraft.language}
                initialSpeed={studioDraft.speed}
                onGoToPlans={() => handleSelectTab('plans')}
                onNotify={notify}
              />
            )}
            {activeTab === 'history' && (
              <HistoryView
                onReopenInStudio={handleReopenInStudio}
                onGoToStudio={() => handleSelectTab('studio')}
                onNotify={notify}
              />
            )}
            {activeTab === 'playlists' && (
              <PlaylistsView
                onNotify={notify}
                onGoToPlans={() => handleSelectTab('plans')}
              />
            )}
            {activeTab === 'plans' && <PlansView onNotify={notify} />}
            {activeTab === 'admin' && <AdminView onNotify={notify} />}
          </div>
        </main>
      </div>

      <AudioPlayerBar />
      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} onNotify={notify} />

      {/* Transient Toast Notification */}
      {toast && (
        <div
          className={`fixed right-4 z-50 px-4 py-3 rounded-lg border text-sm font-medium shadow-lg animate-bar-slide-up ${
            currentTrack ? 'bottom-32' : 'bottom-5'
          } ${
            toast.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-slate-900 dark:bg-slate-100 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <DataProvider>
            <WorkspaceShell />
          </DataProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
