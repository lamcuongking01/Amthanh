import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra lỗi không mong muốn khi hiển thị giao diện.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Thanh Am ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Không thể tải giao diện ứng dụng
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {this.state.errorMessage}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                Nếu đang mở trên GitHub Pages, vui lòng kiểm tra lại kết nối mạng và thêm tên miền{' '}
                <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 rounded">
                  *.github.io
                </code>{' '}
                vào Firebase Auth → Authorized domains.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
