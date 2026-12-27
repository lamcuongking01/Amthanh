import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __THANH_AM_BOOTED__?: boolean;
    __THANH_AM_BOOT_TIMER__?: number;
  }
}

window.__THANH_AM_BOOTED__ = true;
if (typeof window.__THANH_AM_BOOT_TIMER__ === 'number') {
  window.clearTimeout(window.__THANH_AM_BOOT_TIMER__);
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Không tìm thấy phần tử gốc #root trong trang HTML.');
}

createRoot(rootEl).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
