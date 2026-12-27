import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FileText,
  ListPlus,
  Loader2,
  Lock,
  Mic,
  Play,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  BITRATE_OPTIONS,
  EMOTION_OPTIONS,
  LANGUAGE_OPTIONS,
  PROVIDER_OPTIONS,
  VOICE_OPTIONS,
  countWords,
  formatDuration,
  formatFileSize,
  getEmotionById,
  getLanguageByCode,
  getVoiceById,
} from '../shared/catalog';
import {
  base64ToBlob,
  decodeAnyAudioBase64ToPcm,
  encodePcmToMp3,
  makeSafeFileName,
  mergePcmSegments,
  splitTextIntoChunks,
  triggerBlobDownload,
  type DecodedPcm,
} from '../lib/audioEngine';
import { requestTtsSegment } from '../lib/ttsClient';
import { generateDocId } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import type { ConversionRecord } from '../types/app';
import { PlaylistModal } from './PlaylistModal';

const SAMPLE_STORY = `Đêm Hà Nội mùa thu se lạnh, mùi hoa sữa thoang thoảng qua ô cửa sổ gỗ cũ kỹ. Trong căn phòng nhỏ tầng hai, ngọn đèn bàn vàng dịu hắt ánh sáng ấm áp lên trang sổ tay đã úa màu thời gian.

Ông nội tôi khẽ đặt tách trà sen nóng xuống bàn, mỉm cười hiền hậu rồi cất giọng kể: "Ngày xưa, khi phố cổ còn chưa sáng ánh đèn neon như bây giờ, mỗi buổi tối người ta thường ngồi quây quần trước hiên nhà nghe tiếng rao bánh khúc vang vọng từ đầu ngõ..."

Những câu chuyện cũ tưởng chừng giản dị mà lại ấm lòng đến lạ. Dẫu năm tháng có trôi qua thật nhanh, âm thanh dịu dàng của ký ức vẫn luôn ở lại, như một khúc nhạc ru êm giữa nhịp sống vội vã hôm nay.`;

interface StudioViewProps {
  initialTitle?: string;
  initialText?: string;
  initialVoiceId?: string;
  initialEmotionId?: string;
  initialLanguage?: string;
  initialSpeed?: number;
  onGoToPlans: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const StudioView: React.FC<StudioViewProps> = ({
  initialTitle = '',
  initialText = '',
  initialVoiceId = 'nam-bac',
  initialEmotionId = 'warm',
  initialLanguage = 'vi-VN',
  initialSpeed = 1.0,
  onGoToPlans,
  onNotify,
}) => {
  const { profile, isDemoMode, isUnlimited, activePlanConfig } = useAuth();
  const { saveConversion, playTrack, provider, setProvider } = useData();

  const [title, setTitle] = useState(initialTitle);
  const [text, setText] = useState(initialText);
  const [voiceId, setVoiceId] = useState(initialVoiceId);
  const [emotionId, setEmotionId] = useState(initialEmotionId);
  const [language, setLanguage] = useState(initialLanguage);
  const [speed, setSpeed] = useState(initialSpeed);
  const [bitrate, setBitrate] = useState<number>(isUnlimited ? 192 : Math.min(192, activePlanConfig.maxBitrate));

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState('');
  const [progressCurrent, setProgressCurrent] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    record: ConversionRecord;
    accessCode: string;
    blob: Blob;
    audioUrl: string;
    providerUsed: 'gemini' | 'edge' | 'google';
  } | null>(null);
  const [playlistModalConv, setPlaylistModalConv] = useState<ConversionRecord | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const wordCount = useMemo(() => countWords(text), [text]);
  const charCount = text.length;
  const chunks = useMemo(() => splitTextIntoChunks(text, 1600), [text]);
  const estimatedSeconds = Math.round((wordCount / 2.55) / speed);

  const selectedVoice = getVoiceById(voiceId);
  const selectedEmotion = getEmotionById(emotionId);
  const selectedLanguage = getLanguageByCode(language);
  const selectedProvider = PROVIDER_OPTIONS.find((p) => p.id === provider) || PROVIDER_OPTIONS[0];

  const maxAllowedBitrate = isUnlimited ? 320 : activePlanConfig.maxBitrate;
  const remainingDaily =
    isUnlimited || activePlanConfig.dailyLimit === -1
      ? null
      : Math.max(0, activePlanConfig.dailyLimit - (profile?.dailyCount || 0));

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setText(content);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      onNotify(`Đã nhập nội dung từ tệp ${file.name}.`, 'success');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handlePreviewVoice = async (targetVoiceId: string) => {
    if (previewingVoiceId) return;
    const v = getVoiceById(targetVoiceId);
    const sampleText =
      language === 'vi-VN'
        ? v.sampleLine
        : `Hello, welcome to Thanh Am Studio. You are listening to ${v.name}.`;

    setPreviewingVoiceId(targetVoiceId);
    setErrorMsg(null);

    if (provider === 'browser' || isDemoMode || window.location.protocol === 'file:') {
      playTrack({
        id: `preview_${targetVoiceId}_${Date.now()}`,
        title: `Nghe thử · ${v.name} (${v.regionLabel})`,
        voiceId: v.id,
        voiceLabel: v.fullLabel,
        emotionId,
        emotionLabel: selectedEmotion.label,
        language,
        durationSec: 6,
        bitrate: 0,
        audioUrl: '',
        fileName: makeSafeFileName(`nghe-thu-${v.name}`, 'mp3'),
        speed,
        sourceText: sampleText,
        providerUsed: 'browser',
      });
      setPreviewingVoiceId(null);
      return;
    }

    try {
      const res = await requestTtsSegment({
        text: sampleText,
        voiceId: targetVoiceId,
        emotionId,
        language,
        speed,
        provider,
      });
      const rawBlob = base64ToBlob(res.audioBase64, res.mimeType);
      const url = URL.createObjectURL(rawBlob);
      const ext = res.mimeType.includes('mpeg') ? 'mp3' : 'wav';
      playTrack({
        id: `preview_${targetVoiceId}_${Date.now()}`,
        title: `Nghe thử · ${v.name} (${v.regionLabel})`,
        voiceId: v.id,
        voiceLabel: v.fullLabel,
        emotionId,
        emotionLabel: selectedEmotion.label,
        language,
        durationSec: Math.max(3, Math.round(sampleText.split(/\s+/).length / 2.5)),
        bitrate: res.providerUsed === 'edge' ? 96 : 192,
        audioUrl: url,
        fileName: makeSafeFileName(`nghe-thu-${v.name}`, ext),
        speed,
        sourceText: sampleText,
        providerUsed: res.providerUsed,
      });
      if (res.fallbackNote) {
        onNotify(res.fallbackNote, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể nghe thử qua máy chủ.';
      playTrack({
        id: `preview_${targetVoiceId}_${Date.now()}`,
        title: `Nghe thử · ${v.name} (Trình duyệt)`,
        voiceId: v.id,
        voiceLabel: v.fullLabel,
        emotionId,
        emotionLabel: selectedEmotion.label,
        language,
        durationSec: 6,
        bitrate: 0,
        audioUrl: '',
        fileName: makeSafeFileName(`nghe-thu-${v.name}`, 'mp3'),
        speed,
        sourceText: sampleText,
        providerUsed: 'browser',
      });
      onNotify(`${msg} Đã tự động phát bằng giọng trình duyệt.`, 'success');
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
    setProgressStep('Đã hủy quá trình chuyển đổi.');
  };

  const handleGenerate = async () => {
    setErrorMsg(null);
    if (profile?.disabled) {
      setErrorMsg('Tài khoản của bạn đang tạm khóa. Vui lòng liên hệ quản trị viên.');
      return;
    }
    if (!text.trim()) {
      setErrorMsg('Vui lòng nhập hoặc tải lên văn bản cần chuyển đổi.');
      return;
    }

    // Browser Web Speech API direct live playback mode (also default in static Demo mode)
    if (provider === 'browser' || isDemoMode || window.location.protocol === 'file:') {
      const finalTitle =
        title.trim() ||
        text.trim().split(/\s+/).slice(0, 8).join(' ').replace(/[.,;!?]+$/, '') ||
        'Bản đọc trực tiếp';
      const cleanText = text.trim();
      const trackId = isDemoMode ? generateDocId('demo_conv') : `browser_${Date.now()}`;
      if (isDemoMode) {
        try {
          await saveConversion({
            id: trackId,
            title: finalTitle,
            fullText: cleanText,
            wordCount,
            charCount,
            chunkCount: chunks.length,
            voiceId,
            voiceLabel: selectedVoice.fullLabel,
            language,
            emotion: emotionId,
            speed,
            bitrate: 0,
            durationSec: Math.max(4, estimatedSeconds),
            mp3Blob: new Blob([], { type: 'audio/mpeg' }),
          });
        } catch {
          // continue playing even if localStorage quota is full
        }
      }
      playTrack({
        id: trackId,
        title: finalTitle,
        voiceId,
        voiceLabel: selectedVoice.fullLabel,
        emotionId,
        emotionLabel: selectedEmotion.label,
        language,
        durationSec: Math.max(4, estimatedSeconds),
        bitrate: 0,
        audioUrl: '',
        fileName: makeSafeFileName(finalTitle, 'mp3'),
        speed,
        sourceText: cleanText,
        providerUsed: 'browser',
      });
      onNotify(
        isDemoMode
          ? 'Đang phát bằng giọng đọc trình duyệt và đã lưu vào lịch sử cục bộ (Chế độ Demo).'
          : 'Đang phát bằng giọng đọc trình duyệt. Chọn Edge Neural hoặc Gemini để tải tệp MP3.',
        'success'
      );
      return;
    }

    if (!isUnlimited && activePlanConfig.maxWordsPerJob !== -1 && wordCount > activePlanConfig.maxWordsPerJob) {
      setErrorMsg(
        `Gói ${activePlanConfig.name} cho phép tối đa ${activePlanConfig.maxWordsPerJob.toLocaleString('vi-VN')} từ mỗi lượt. Văn bản hiện có ${wordCount.toLocaleString('vi-VN')} từ.`
      );
      return;
    }
    if (remainingDaily !== null && remainingDaily <= 0) {
      setErrorMsg('Bạn đã dùng hết lượt chuyển đổi trong ngày hôm nay. Vui lòng nâng cấp gói để tiếp tục.');
      return;
    }

    const effectiveBitrate = Math.min(bitrate, maxAllowedBitrate);
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGenerating(true);
    setProgressCurrent(0);
    setProgressTotal(chunks.length);
    setProgressStep(`Đang chuẩn bị ${chunks.length} đoạn văn bản...`);

    try {
      const segments: DecodedPcm[] = [];
      let lastProviderUsed: 'gemini' | 'edge' | 'google' = 'edge';

      for (let i = 0; i < chunks.length; i++) {
        if (controller.signal.aborted) throw new Error('Đã hủy.');
        setProgressCurrent(i + 1);
        setProgressStep(
          `Đang tổng hợp (${selectedProvider.shortLabel}) đoạn ${i + 1} / ${chunks.length}...`
        );

        const res = await requestTtsSegment({
          text: chunks[i],
          voiceId,
          emotionId,
          language,
          speed,
          provider,
          signal: controller.signal,
        });
        lastProviderUsed = res.providerUsed;
        segments.push(await decodeAnyAudioBase64ToPcm(res.audioBase64, res.mimeType));
      }

      setProgressStep('Đang chuẩn hóa 44.1 kHz và nén file MP3 chất lượng cao...');
      await new Promise((r) => setTimeout(r, 40));

      const merged = mergePcmSegments(segments, 320);
      const mp3Blob = encodePcmToMp3(merged.samples, merged.sampleRate, effectiveBitrate);
      const ext = mp3Blob.type.includes('wav') ? 'wav' : 'mp3';

      const finalTitle =
        title.trim() ||
        text
          .trim()
          .split(/\s+/)
          .slice(0, 8)
          .join(' ')
          .replace(/[.,;!?]+$/, '') ||
        'Bản đọc mới';

      setProgressStep('Đang lưu vào lịch sử tài khoản...');
      const record = await saveConversion({
        id: generateDocId('conv'),
        title: finalTitle,
        fullText: text.trim(),
        wordCount,
        charCount,
        chunkCount: chunks.length,
        voiceId,
        voiceLabel: selectedVoice.fullLabel,
        language,
        emotion: emotionId,
        speed,
        bitrate: effectiveBitrate,
        durationSec: merged.durationSec,
        mp3Blob,
      });

      const audioUrl = URL.createObjectURL(mp3Blob);
      setLastResult({
        record,
        accessCode: record.accessCode,
        blob: mp3Blob,
        audioUrl,
        providerUsed: lastProviderUsed,
      });
      playTrack({
        id: record.id,
        title: record.title,
        voiceId: record.voiceId,
        voiceLabel: record.voiceLabel,
        emotionId: record.emotion,
        emotionLabel: selectedEmotion.label,
        language: record.language,
        durationSec: record.durationSec,
        bitrate: record.bitrate,
        audioUrl,
        fileName: makeSafeFileName(record.title, ext),
        speed: record.speed,
        sourceText: text.trim(),
        providerUsed: lastProviderUsed,
      });
      onNotify(
        `Đã xuất file ${ext.toUpperCase()} thành công bằng nguồn ${
          lastProviderUsed === 'edge'
            ? 'Edge Neural'
            : lastProviderUsed === 'google'
            ? 'Google MP3'
            : 'Gemini AI'
        }.`,
        'success'
      );
    } catch (err) {
      if (controller.signal.aborted) {
        setErrorMsg('Quá trình chuyển đổi đã được hủy.');
      } else {
        const msg = err instanceof Error ? err.message : 'Lỗi khi chuyển văn bản sang giọng nói.';
        const fallbackTitle =
          title.trim() ||
          text.trim().split(/\s+/).slice(0, 8).join(' ').replace(/[.,;!?]+$/, '') ||
          'Bản đọc trực tiếp';
        playTrack({
          id: `browser_fb_${Date.now()}`,
          title: fallbackTitle,
          voiceId,
          voiceLabel: selectedVoice.fullLabel,
          emotionId,
          emotionLabel: selectedEmotion.label,
          language,
          durationSec: Math.max(4, estimatedSeconds),
          bitrate: 0,
          audioUrl: '',
          fileName: makeSafeFileName(fallbackTitle, 'mp3'),
          speed,
          sourceText: text.trim(),
          providerUsed: 'browser',
        });
        setErrorMsg(`${msg} Đã tự động phát ngay bằng giọng trình duyệt.`);
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
      setProgressStep('');
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Studio Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Phòng thu giọng đọc
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Chuyển truyện dài không giới hạn số từ với 3 nguồn giọng AI linh hoạt, sóng âm trực tiếp và xuất MP3 chuẩn 44.1 kHz.
          </p>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums flex items-center gap-2">
          <span>
            Gói: <strong className="text-slate-900 dark:text-slate-100">{activePlanConfig.name}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {remainingDaily === null
              ? 'Lượt tạo: Không giới hạn'
              : `Còn lại hôm nay: ${remainingDaily} lượt`}
          </span>
          {!isUnlimited && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onGoToPlans}
                className="text-teal-700 dark:text-teal-400 hover:underline font-semibold"
              >
                Nâng cấp
              </button>
            </>
          )}
        </div>
      </div>

      {/* Engine Switcher Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Nguồn giọng đọc AI</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {selectedProvider.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
          {PROVIDER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setProvider(opt.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                provider === opt.id
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid xl:grid-cols-12 gap-6 items-start">
        {/* Left: Text Editor */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="Đặt tiêu đề câu chuyện hoặc bản đọc..."
              className="flex-1 min-w-[200px] text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,text/plain"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Tải file .txt
              </button>
              <button
                type="button"
                onClick={() => {
                  setTitle('Đêm Hà Nội mùa thu');
                  setText(SAMPLE_STORY);
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Văn bản mẫu
              </button>
              {text && (
                <button
                  type="button"
                  onClick={() => setText('')}
                  aria-label="Xóa văn bản"
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Dán hoặc gõ nội dung truyện, sách nói, bài viết của bạn vào đây... Hệ thống tự động chia đoạn và ghép nối mượt mà kể cả văn bản rất dài (vô hạn từ)."
            className="w-full min-h-[380px] lg:min-h-[440px] p-5 text-[15px] leading-[1.75] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 bg-transparent resize-y focus:outline-none"
          />

          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <span>{wordCount.toLocaleString('vi-VN')} từ</span>
              <span aria-hidden="true">·</span>
              <span>{charCount.toLocaleString('vi-VN')} ký tự</span>
              <span aria-hidden="true">·</span>
              <span>{chunks.length || 0} đoạn xử lý</span>
              <span aria-hidden="true">·</span>
              <span>Ước tính {formatDuration(estimatedSeconds)}</span>
            </div>
            <span>
              {isUnlimited || activePlanConfig.maxWordsPerJob === -1
                ? 'Hỗ trợ vô hạn từ'
                : `Giới hạn gói: ${activePlanConfig.maxWordsPerJob.toLocaleString('vi-VN')} từ/lượt`}
            </span>
          </div>
        </div>

        {/* Right: Voice & Audio Settings */}
        <div className="xl:col-span-5 space-y-5">
          {/* Language & Voice Picker */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Ngôn ngữ & Giọng đọc
              </h2>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Chọn ngôn ngữ"
                className="text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.nativeLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              {VOICE_OPTIONS.map((voice) => {
                const active = voice.id === voiceId;
                const isPreviewing = previewingVoiceId === voice.id;
                return (
                  <div
                    key={voice.id}
                    onClick={() => setVoiceId(voice.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setVoiceId(voice.id);
                    }}
                    className={`w-full text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? 'border-teal-700 dark:border-teal-400 bg-teal-50/50 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span>{voice.name}</span>
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          {voice.genderLabel} · {voice.regionLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                        {voice.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(previewingVoiceId)}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePreviewVoice(voice.id);
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-teal-600 rounded-md inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                      title={`Nghe thử giọng ${voice.name}`}
                    >
                      {isPreviewing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      Thử
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Emotion, Speed & Quality */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">
                Cảm xúc kể chuyện
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {EMOTION_OPTIONS.map((em) => {
                  const active = em.id === emotionId;
                  return (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => setEmotionId(em.id)}
                      className={`px-3 py-2 text-left rounded-lg border transition-colors ${
                        active
                          ? 'border-teal-700 dark:border-teal-400 bg-teal-50/60 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <p className="text-xs font-semibold truncate">{em.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {em.hint}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Tốc độ đọc
                </label>
                <span className="text-xs font-mono font-semibold tabular-nums text-teal-800 dark:text-teal-300">
                  {speed.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                <span>Chậm rãi (0.7x)</span>
                <span>Tự nhiên (1.0x)</span>
                <span>Nhanh (1.5x)</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Chất lượng xuất MP3
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {provider === 'browser' ? 'Chỉ phát trực tiếp' : `Tối đa gói: ${maxAllowedBitrate} kbps`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {BITRATE_OPTIONS.map((rate) => {
                  const locked = rate > maxAllowedBitrate || provider === 'browser';
                  const active = bitrate === rate && !locked;
                  return (
                    <button
                      key={rate}
                      type="button"
                      disabled={locked}
                      onClick={() => setBitrate(rate)}
                      className={`py-1.5 text-xs font-mono font-medium tabular-nums rounded-md transition-colors ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : locked
                          ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {rate}k
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-2.5 leading-relaxed space-y-2">
                <p>{errorMsg}</p>
                {provider !== 'browser' && (
                  <button
                    type="button"
                    onClick={() => setProvider('browser')}
                    className="font-semibold text-teal-800 dark:text-teal-300 hover:underline"
                  >
                    Chuyển sang nguồn Trình duyệt (Web Speech)
                  </button>
                )}
              </div>
            )}

            {isGenerating ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-medium truncate">{progressStep}</span>
                  <span className="font-mono tabular-nums shrink-0 ml-2">
                    {progressCurrent}/{progressTotal}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-700 dark:bg-teal-400 transition-transform duration-300 origin-left"
                    style={{
                      transform: `scaleX(${progressTotal > 0 ? progressCurrent / progressTotal : 0.1})`,
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="w-full py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2"
                >
                  <Square className="w-3.5 h-3.5" />
                  Hủy chuyển đổi
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!text.trim()}
                className="w-full py-3 bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed text-white dark:text-slate-950 text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2"
              >
                <Mic className="w-4 h-4" />
                {provider === 'browser'
                  ? 'Phát trực tiếp bằng trình duyệt'
                  : 'Chuyển thành giọng nói & Xuất MP3'}
              </button>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
              {selectedVoice.name} ({selectedVoice.regionLabel}) · {selectedEmotion.label} · {selectedLanguage.label} · {speed.toFixed(2)}x
            </p>
          </div>
        </div>
      </div>

      {/* Latest Conversion Result Banner */}
      {lastResult && (
        <div className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 animate-view-enter">
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
              Bản thu vừa hoàn tất (
              {lastResult.providerUsed === 'edge'
                ? 'Edge Neural'
                : lastResult.providerUsed === 'google'
                ? 'Google MP3'
                : 'Gemini AI'}
              ) · Đã mã hóa lịch sử
            </p>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {lastResult.record.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {lastResult.record.voiceLabel} · {formatDuration(lastResult.record.durationSec)} ·{' '}
              {formatFileSize(lastResult.record.fileSizeBytes)} · {lastResult.record.bitrate} kbps
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
              <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span className="text-slate-600 dark:text-slate-300">Mã mở khóa lịch sử (5 ký tự):</span>
              <span className="font-mono font-bold tracking-[0.2em] text-slate-900 dark:text-white">
                {lastResult.accessCode}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(lastResult.accessCode);
                  onNotify(`Đã sao chép mã bảo mật ${lastResult.accessCode}.`, 'success');
                }}
                className="text-teal-700 dark:text-teal-400 hover:underline font-semibold inline-flex items-center gap-1 ml-1"
              >
                <Copy className="w-3 h-3" />
                Sao chép
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                playTrack({
                  id: lastResult.record.id,
                  title: lastResult.record.title,
                  voiceId: lastResult.record.voiceId,
                  voiceLabel: lastResult.record.voiceLabel,
                  emotionId: lastResult.record.emotion,
                  emotionLabel: getEmotionById(lastResult.record.emotion).label,
                  language: lastResult.record.language,
                  durationSec: lastResult.record.durationSec,
                  bitrate: lastResult.record.bitrate,
                  audioUrl: lastResult.audioUrl,
                  fileName: makeSafeFileName(
                    lastResult.record.title,
                    lastResult.blob.type.includes('wav') ? 'wav' : 'mp3'
                  ),
                  speed: lastResult.record.speed,
                  sourceText: text.trim(),
                  providerUsed: lastResult.providerUsed,
                })
              }
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Nghe lại
            </button>
            <button
              type="button"
              onClick={() =>
                triggerBlobDownload(
                  lastResult.blob,
                  makeSafeFileName(
                    lastResult.record.title,
                    lastResult.blob.type.includes('wav') ? 'wav' : 'mp3'
                  )
                )
              }
              className="px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Tải {lastResult.blob.type.includes('wav') ? '.wav' : '.mp3'}
            </button>
            <button
              type="button"
              onClick={() => setPlaylistModalConv(lastResult.record)}
              className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Lưu danh sách phát
            </button>
          </div>
        </div>
      )}

      {playlistModalConv && (
        <PlaylistModal
          conversion={playlistModalConv}
          onClose={() => setPlaylistModalConv(null)}
          onAdded={(name) => onNotify(`Đã thêm bản đọc vào danh sách "${name}".`, 'success')}
        />
      )}
    </div>
  );
};
