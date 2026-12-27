import { auth } from './firebase';
import type { TtsProvider } from '../shared/catalog';

export interface TtsGenerateParams {
  text: string;
  voiceId: string;
  emotionId: string;
  language: string;
  speed: number;
  provider?: TtsProvider;
  signal?: AbortSignal;
}

export interface TtsGenerateResponse {
  audioBase64: string;
  mimeType: string;
  providerUsed: 'gemini' | 'edge' | 'google';
  fallbackNote?: string;
}

export class TtsRequestError extends Error {
  suggestBrowserFallback: boolean;
  isApiUnavailable: boolean;
  constructor(message: string, suggestBrowserFallback = false, isApiUnavailable = false) {
    super(message);
    this.suggestBrowserFallback = suggestBrowserFallback;
    this.isApiUnavailable = isApiUnavailable;
  }
}

export async function requestTtsSegment(params: TtsGenerateParams): Promise<TtsGenerateResponse> {
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    throw new TtsRequestError(
      'Đang mở trực tiếp file tĩnh (file://) không có máy chủ /api. Đang dùng giọng đọc trình duyệt.',
      true,
      true
    );
  }
  const user = auth.currentUser;
  if (!user) {
    throw new TtsRequestError(
      'Chế độ dùng thử đang hoạt động cục bộ. Đang chuyển sang giọng đọc trình duyệt.',
      true,
      true
    );
  }
  const doFetch = async (forceRefresh: boolean): Promise<Response> => {
    const token = await user.getIdToken(forceRefresh);
    return fetch('/api/tts/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: params.text,
        voiceId: params.voiceId,
        emotionId: params.emotionId,
        language: params.language,
        speed: params.speed,
        provider: params.provider === 'gemini' || params.provider === 'edge' ? params.provider : 'auto',
      }),
      signal: params.signal,
    });
  };

  let resp: Response;
  try {
    resp = await doFetch(false);
    if (resp.status === 401) {
      resp = await doFetch(true);
    }
  } catch (networkErr) {
    if (params.signal?.aborted) throw networkErr;
    throw new TtsRequestError(
      'Không thể kết nối máy chủ giọng đọc (/api). Đang chuyển sang giọng trình duyệt.',
      true,
      true
    );
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!resp.ok) {
    if (resp.status === 404 || resp.status === 405 || !contentType.includes('application/json')) {
      throw new TtsRequestError(
        'Máy chủ giọng đọc /api chưa sẵn sàng trên bản web tĩnh (ví dụ GitHub Pages). Đang tự động dùng giọng trình duyệt.',
        true,
        true
      );
    }
    let errorMsg = `Yêu cầu thất bại (${resp.status})`;
    let suggestFallback = true;
    try {
      const payload = (await resp.json()) as { error?: string; suggestBrowserFallback?: boolean };
      if (payload.error) errorMsg = payload.error;
      if (typeof payload.suggestBrowserFallback === 'boolean') {
        suggestFallback = payload.suggestBrowserFallback;
      }
    } catch {
      // keep fallback error message
    }
    throw new TtsRequestError(errorMsg, suggestFallback, false);
  }

  if (!contentType.includes('application/json')) {
    throw new TtsRequestError(
      'Phản hồi từ /api không đúng định dạng JSON. Đang chuyển sang giọng trình duyệt.',
      true,
      true
    );
  }

  return (await resp.json()) as TtsGenerateResponse;
}
