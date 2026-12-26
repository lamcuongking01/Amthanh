import { getVoiceById } from '../shared/catalog';

export interface BrowserSpeechCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}

export function isBrowserSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

function pickBestVoice(language: string, voiceId: string): SpeechSynthesisVoice | null {
  if (!isBrowserSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const langPrefix = language.toLowerCase().split('-')[0];
  const matchedLang = voices.filter(
    (v) => v.lang.toLowerCase() === language.toLowerCase() || v.lang.toLowerCase().startsWith(langPrefix)
  );
  const pool = matchedLang.length > 0 ? matchedLang : voices;
  const voiceMeta = getVoiceById(voiceId);
  const wantsFemale = voiceMeta.genderLabel === 'Nữ';

  const femaleHint = /(female|woman|nu|linh|my|hoaimy|an|mai|lan|zira|samantha|aria)/i;
  const maleHint = /(male|man|nam|minh|namminh|david|daniel|guy|quan)/i;

  const genderMatch = pool.find((v) =>
    wantsFemale ? femaleHint.test(v.name) : maleHint.test(v.name)
  );
  return genderMatch || pool[0] || null;
}

export function speakWithBrowser(
  text: string,
  language: string,
  voiceId: string,
  rate: number,
  callbacks?: BrowserSpeechCallbacks
): void {
  if (!isBrowserSpeechSupported()) {
    callbacks?.onError?.('Trình duyệt của bạn không hỗ trợ đọc giọng nói trực tiếp.');
    return;
  }

  window.speechSynthesis.cancel();
  const voiceMeta = getVoiceById(voiceId);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language || 'vi-VN';
  utterance.rate = Math.min(2, Math.max(0.6, rate));
  utterance.pitch =
    voiceMeta.id === 'nam-tram'
      ? 0.82
      : voiceMeta.id === 'nam-bac'
      ? 0.94
      : voiceMeta.id === 'nam-nam'
      ? 1.04
      : voiceMeta.id === 'nu-nam'
      ? 1.02
      : 1.08;

  const selectedVoice = pickBestVoice(language, voiceId);
  if (selectedVoice) utterance.voice = selectedVoice;

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = (ev) => {
    if (ev.error === 'canceled' || ev.error === 'interrupted') return;
    callbacks?.onError?.('Không thể phát bằng giọng đọc trình duyệt.');
  };

  window.speechSynthesis.speak(utterance);
}

export function pauseBrowserSpeech(): void {
  if (isBrowserSpeechSupported()) window.speechSynthesis.pause();
}

export function resumeBrowserSpeech(): void {
  if (isBrowserSpeechSupported()) window.speechSynthesis.resume();
}

export function stopBrowserSpeech(): void {
  if (isBrowserSpeechSupported()) window.speechSynthesis.cancel();
}
