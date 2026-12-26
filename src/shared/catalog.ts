export const ADMIN_EMAIL = 'lamcuongk11@gmail.com';
export const SUPPORT_ZALO = '0394629016';
export const SUPPORT_ZALO_URL = 'https://zalo.me/0394629016';

export const CARD_PROVIDERS = ['Viettel', 'Vinaphone', 'Mobifone'] as const;
export const TOPUP_AMOUNTS = [20000, 50000, 100000, 200000, 500000] as const;

export type TtsProvider = 'auto' | 'gemini' | 'edge' | 'browser';
export type AmbientMode = 'off' | 'lily_pad' | 'long_day' | 'rain' | 'fireplace' | 'lofi';

export interface ProviderOption {
  id: TtsProvider;
  label: string;
  shortLabel: string;
  description: string;
}

export const PROVIDER_OPTIONS: ProviderOption[] = [
  { id: 'auto', label: 'Tự động (Khuyên dùng)', shortLabel: 'Tự động', description: 'Ưu tiên Gemini AI (đa cảm xúc, ổn định), tự động dự phòng Edge Neural khi cần.' },
  { id: 'gemini', label: 'Gemini AI (Đa cảm xúc)', shortLabel: 'Gemini AI', description: 'Giọng đọc tự nhiên chuẩn Bắc - Nam, đầy cảm xúc và luôn ổn định.' },
  { id: 'edge', label: 'Edge Neural (Dự phòng)', shortLabel: 'Edge Neural', description: 'Giọng Neural Microsoft (có thể chậm hoặc gián đoạn tùy mạng).' },
  { id: 'browser', label: 'Trình duyệt (Web Speech)', shortLabel: 'Trình duyệt', description: 'Đọc trực tiếp bằng giọng có sẵn trên thiết bị của bạn.' },
];

export const AMBIENT_OPTIONS: { id: AmbientMode; label: string; hint: string }[] = [
  { id: 'off', label: 'Tắt âm nền', hint: 'Chỉ giọng đọc' },
  { id: 'lily_pad', label: 'Lily Pad · Cafe', hint: 'Lo-fi ấm kiểu stream cafe' },
  { id: 'long_day', label: '긴 하루 · Đêm muộn', hint: 'Piano chậm dịu, thư giãn' },
  { id: 'rain', label: 'Mưa đêm nhẹ', hint: 'Tiếng mưa bên hiên' },
  { id: 'fireplace', label: 'Lò sưởi ấm', hint: 'Lách tách, trầm ấm' },
  { id: 'lofi', label: 'Hợp âm êm dịu', hint: 'Pad nền kể chuyện' },
];

export interface VoiceOption {
  id: string;
  name: string;
  regionLabel: string;
  genderLabel: string;
  fullLabel: string;
  description: string;
  geminiVoice: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  edgeVoiceVi: string;
  edgePitchOffsetHz: number;
  edgeRateOffsetPct: number;
  accentInstruction: string;
  sampleLine: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'nam-bac',
    name: 'Minh Quân',
    regionLabel: 'Miền Bắc',
    genderLabel: 'Nam',
    fullLabel: 'Minh Quân · Nam Bắc',
    description: 'Giọng trầm ấm, tròn vành rõ chữ chuẩn Hà Nội. Hợp kể chuyện lịch sử, sách nói và đọc đêm khuya.',
    geminiVoice: 'Charon',
    edgeVoiceVi: 'vi-VN-NamMinhNeural',
    edgePitchOffsetHz: -6,
    edgeRateOffsetPct: -2,
    accentInstruction: 'Speak in a natural, authentic Northern Vietnamese (Hanoi) male voice with clear standard Hanoi pronunciation, warm resonant tone, and polished storytelling cadence.',
    sampleLine: 'Xin chào quý thính giả, đây là giọng đọc Minh Quân đến từ Hà Nội. Chúc bạn có những phút giây lắng nghe thật thư giãn.',
  },
  {
    id: 'nam-nam',
    name: 'Hoàng Nam',
    regionLabel: 'Miền Nam',
    genderLabel: 'Nam',
    fullLabel: 'Hoàng Nam · Nam Nam',
    description: 'Giọng gần gũi, hào sảng đậm chất Sài Gòn. Hợp truyện đời thường, tản mạn và podcast trò chuyện.',
    geminiVoice: 'Puck',
    edgeVoiceVi: 'vi-VN-NamMinhNeural',
    edgePitchOffsetHz: 6,
    edgeRateOffsetPct: 4,
    accentInstruction: 'Speak in a natural, authentic Southern Vietnamese (Saigon / Ho Chi Minh City) male voice with genuine Southern Vietnamese accent, friendly warmth, and relaxed expressive storytelling rhythm.',
    sampleLine: 'Chào bạn nha, mình là Hoàng Nam giọng miền Nam nè. Hôm nay mình sẽ kể cho bạn nghe một câu chuyện rất thú vị.',
  },
  {
    id: 'nu-bac',
    name: 'Hà Linh',
    regionLabel: 'Miền Bắc',
    genderLabel: 'Nữ',
    fullLabel: 'Hà Linh · Nữ Bắc',
    description: 'Giọng trong trẻo, truyền cảm chuẩn Hà Nội. Hợp tản văn, truyện ngắn văn học và thuyết minh nhẹ nhàng.',
    geminiVoice: 'Kore',
    edgeVoiceVi: 'vi-VN-HoaiMyNeural',
    edgePitchOffsetHz: 2,
    edgeRateOffsetPct: -2,
    accentInstruction: 'Speak in a natural, authentic Northern Vietnamese (Hanoi) female voice with crisp standard Hanoi pronunciation, clear melodic timbre, and graceful literary narration.',
    sampleLine: 'Chào bạn, mình là Hà Linh. Hãy cùng lắng nghe những trang truyện đầy cảm xúc trong không gian thật bình yên này nhé.',
  },
  {
    id: 'nu-nam',
    name: 'Thảo Vy',
    regionLabel: 'Miền Nam',
    genderLabel: 'Nữ',
    fullLabel: 'Thảo Vy · Nữ Nam',
    description: 'Giọng ngọt ngào, dịu dàng miền Nam. Hợp truyện cổ tích, truyện tình cảm và tâm sự buổi tối.',
    geminiVoice: 'Zephyr',
    edgeVoiceVi: 'vi-VN-HoaiMyNeural',
    edgePitchOffsetHz: -5,
    edgeRateOffsetPct: -4,
    accentInstruction: 'Speak in a natural, authentic Southern Vietnamese (Saigon / Southern) female voice with gentle, sweet Southern Vietnamese accent, soothing warmth, and heartfelt storytelling intonation.',
    sampleLine: 'Chào bạn thân mến, Thảo Vy rất vui được đồng hành cùng bạn trong câu chuyện dịu dàng và ấm áp hôm nay.',
  },
  {
    id: 'nam-tram',
    name: 'Quốc Bảo',
    regionLabel: 'Đa vùng',
    genderLabel: 'Nam',
    fullLabel: 'Quốc Bảo · Nam Trầm Hùng',
    description: 'Giọng dày, sâu và đầy nội lực. Hợp tiểu thuyết trinh thám, hồi hộp, phim tài liệu và trích dẫn hùng tráng.',
    geminiVoice: 'Fenrir',
    edgeVoiceVi: 'vi-VN-NamMinhNeural',
    edgePitchOffsetHz: -16,
    edgeRateOffsetPct: -6,
    accentInstruction: 'Speak in a deep, resonant, authoritative male narrator voice with commanding cinematic presence, measured pauses, and crisp articulation suitable for documentary or dramatic storytelling.',
    sampleLine: 'Giữa màn đêm tĩnh mịch của phố cổ, một bí mật đã bị chôn giấu suốt hàng chục năm dần hé lộ.',
  },
];

export interface EmotionOption {
  id: string;
  label: string;
  hint: string;
  prompt: string;
}

export const EMOTION_OPTIONS: EmotionOption[] = [
  { id: 'natural', label: 'Tự nhiên', hint: 'Cân bằng, dễ nghe', prompt: 'natural, effortless, well-paced conversational narration' },
  { id: 'warm', label: 'Ấm áp kể chuyện', hint: 'Gần gũi, trìu mến', prompt: 'warm, affectionate, cozy bedtime storytelling tone with gentle pauses' },
  { id: 'calm_night', label: 'Trầm lắng đêm khuya', hint: 'Êm dịu, chậm rãi', prompt: 'calm, soft, intimate late-night radio storytelling tone, soothing and unhurried' },
  { id: 'cheerful', label: 'Vui tươi hào hứng', hint: 'Tươi sáng, năng lượng', prompt: 'cheerful, bright, lively, and engaging storytelling energy with subtle smile in voice' },
  { id: 'dramatic', label: 'Hồi hộp kịch tính', hint: 'Căng thẳng, nhấn nhá', prompt: 'suspenseful, dramatic, gripping audiobook narration with deliberate tension and pauses' },
  { id: 'sad', label: 'Buồn sâu lắng', hint: 'Lắng đọng, da diết', prompt: 'melancholic, reflective, deeply emotional and poignant tone with gentle trailing cadences' },
  { id: 'inspiring', label: 'Truyền cảm hứng', hint: 'Tự tin, lan tỏa', prompt: 'inspiring, uplifting, confident and heartfelt tone that motivates the listener' },
  { id: 'news', label: 'Trang trọng tin tức', hint: 'Rõ ràng, chuyên nghiệp', prompt: 'clear, poised, articulate professional broadcast news and documentary delivery' },
];

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'vi-VN', label: 'Tiếng Việt', nativeLabel: 'Tiếng Việt' },
  { code: 'en-US', label: 'Tiếng Anh', nativeLabel: 'English (US)' },
  { code: 'ja-JP', label: 'Tiếng Nhật', nativeLabel: '日本語' },
  { code: 'ko-KR', label: 'Tiếng Hàn', nativeLabel: '한국어' },
  { code: 'zh-CN', label: 'Tiếng Trung', nativeLabel: '中文' },
  { code: 'fr-FR', label: 'Tiếng Pháp', nativeLabel: 'Français' },
  { code: 'es-ES', label: 'Tiếng Tây Ban Nha', nativeLabel: 'Español' },
  { code: 'de-DE', label: 'Tiếng Đức', nativeLabel: 'Deutsch' },
  { code: 'th-TH', label: 'Tiếng Thái', nativeLabel: 'ไทย' },
];

export const BITRATE_OPTIONS = [128, 192, 256, 320] as const;

export const COVER_OPTIONS: { key: 'night' | 'mic' | 'tea' | 'slate'; label: string; src?: string }[] = [
  { key: 'night', label: 'Truyện đêm khuya', src: './src/assets/images/cover_stories_night_1798298994916.jpg' },
  { key: 'mic', label: 'Phòng thu Podcast', src: './src/assets/images/cover_podcast_mic_1798298994700.jpg' },
  { key: 'tea', label: 'Tản văn & Trà sớm', src: './src/assets/images/cover_literature_tea_1798298996485.jpg' },
  { key: 'slate', label: 'Bìa tối giản', src: undefined },
];

export const HERO_STUDIO_IMAGE = './src/assets/images/hero_studio_mic_1798298994724.jpg';
export const OG_SHARE_BANNER = './src/assets/images/og_share_banner_1798302831335.jpg';

export interface PlanDefinition {
  id: 'free' | 'plus' | 'pro' | 'unlimited';
  name: string;
  tagline: string;
  priceVnd: number;
  billingPeriod: string;
  dailyLimit: number; // -1 = unlimited
  maxWordsPerJob: number; // -1 = unlimited
  maxBitrate: number;
  unlimitedPlaylists: boolean;
  features: string[];
  sortOrder: number;
}

export const DEFAULT_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Miễn phí',
    tagline: 'Dành cho người mới trải nghiệm phòng thu giọng đọc.',
    priceVnd: 0,
    billingPeriod: 'Mãi mãi',
    dailyLimit: 5,
    maxWordsPerJob: 1500,
    maxBitrate: 128,
    unlimitedPlaylists: false,
    features: [
      '5 lượt chuyển đổi mỗi ngày',
      'Tối đa 1.500 từ mỗi lượt tạo',
      'Đủ 4 giọng Nam - Nữ Bắc & Nam',
      'Xuất file MP3 chuẩn 128 kbps',
      'Lưu tối đa 3 danh sách phát yêu thích',
    ],
    sortOrder: 1,
  },
  {
    id: 'plus',
    name: 'Tiêu chuẩn',
    tagline: 'Dành cho người sáng tạo podcast, video và truyện ngắn.',
    priceVnd: 99000,
    billingPeriod: '/ tháng',
    dailyLimit: 50,
    maxWordsPerJob: 15000,
    maxBitrate: 192,
    unlimitedPlaylists: true,
    features: [
      '50 lượt chuyển đổi mỗi ngày',
      'Tối đa 15.000 từ mỗi lượt tạo',
      'Tùy chỉnh cảm xúc & tốc độ đầy đủ',
      'Xuất file MP3 chất lượng cao 192 kbps',
      'Danh sách phát yêu thích không giới hạn',
    ],
    sortOrder: 2,
  },
  {
    id: 'pro',
    name: 'Không giới hạn',
    tagline: 'Dành cho studio sách nói, tác giả và người kể chuyện chuyên nghiệp.',
    priceVnd: 249000,
    billingPeriod: '/ tháng',
    dailyLimit: -1,
    maxWordsPerJob: -1,
    maxBitrate: 320,
    unlimitedPlaylists: true,
    features: [
      'Chuyển đổi vô hạn số lượt mỗi ngày',
      'Không giới hạn số từ và số ký tự',
      'Tự động chia đoạn và ghép MP3 liền mạch',
      'Xuất file MP3 320 kbps chất lượng phòng thu',
      'Ưu tiên tốc độ xử lý & lưu trữ lịch sử đầy đủ',
    ],
    sortOrder: 3,
  },
];

export const DEFAULT_PAYMENT_SETTINGS = {
  bankName: 'Vietcombank',
  accountNumber: 'Chưa cấu hình (Cập nhật tại trang Admin)',
  accountHolder: 'THANH AM STUDIO',
  instructions: 'Quét mã hoặc chuyển khoản đúng số tiền kèm nội dung mã đơn hàng. Tài khoản Admin sẽ xác nhận và kích hoạt gói / cộng số dư ngay.',
  supportZalo: SUPPORT_ZALO,
};

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVnd(amount: number): string {
  if (amount <= 0) return '0đ';
  return `${new Intl.NumberFormat('vi-VN').format(amount)}đ`;
}

export function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function getVoiceById(id: string): VoiceOption {
  return VOICE_OPTIONS.find((v) => v.id === id) || VOICE_OPTIONS[0];
}

export function getEmotionById(id: string): EmotionOption {
  return EMOTION_OPTIONS.find((e) => e.id === id) || EMOTION_OPTIONS[0];
}

export function getLanguageByCode(code: string): LanguageOption {
  return LANGUAGE_OPTIONS.find((l) => l.code === code) || LANGUAGE_OPTIONS[0];
}
