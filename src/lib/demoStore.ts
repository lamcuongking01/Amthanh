import type {
  ConversionRecord,
  PlaylistRecord,
  PlaylistTrackRecord,
  UserProfile,
} from '../types/app';

const DEMO_MODE_KEY = 'thanh_am_demo_mode';
const DEMO_CONVS_KEY = 'thanh_am_demo_conversions_v1';
const DEMO_PLAYLISTS_KEY = 'thanh_am_demo_playlists_v1';
const DEMO_TRACKS_KEY = 'thanh_am_demo_tracks_v1';

export const DEMO_UID = 'demo_guest';

export const DEMO_PROFILE: UserProfile = {
  uid: DEMO_UID,
  email: 'demo@thanh-am.local',
  displayName: 'Khách dùng thử',
  photoURL: '',
  plan: 'unlimited',
  role: 'user',
  unlimitedOverride: true,
  disabled: false,
  totalConversions: 1,
  totalWords: 78,
  dailyCount: 1,
  dailyDate: '2026-01-01',
  balanceVnd: 0,
  createdAt: null,
  updatedAt: null,
};

export function isStaticFileProtocol(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

export function getDemoModeFlag(): boolean {
  try {
    return window.localStorage.getItem(DEMO_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setDemoModeFlag(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(DEMO_MODE_KEY, 'true');
    } else {
      window.localStorage.removeItem(DEMO_MODE_KEY);
    }
  } catch {
    // ignore storage errors on restricted origins
  }
}

function createSeedConversion(): ConversionRecord {
  const sampleText =
    'Xin chào bạn đến với phòng thu Thanh Âm. Đây là bản thu mẫu ở chế độ dùng thử không cần đăng nhập. Bạn có thể bấm nghe ngay bằng giọng đọc trình duyệt, bật âm nền mưa đêm hoặc sảnh chill, và thử tạo thêm kịch bản kể chuyện mới ngay trên thiết bị của mình.';
  return {
    id: 'demo_welcome_1',
    ownerId: DEMO_UID,
    ownerEmail: DEMO_PROFILE.email,
    title: 'Chào mừng đến phòng thu Thanh Âm (Mẫu)',
    scriptPreview: sampleText,
    fullTextLength: sampleText.length,
    wordCount: sampleText.split(/\s+/).length,
    charCount: sampleText.length,
    chunkCount: 1,
    voiceId: 'nam-bac',
    voiceLabel: 'Minh Khôi · Nam · Miền Bắc',
    language: 'vi-VN',
    emotion: 'warm',
    speed: 1.0,
    bitrate: 0,
    durationSec: 18,
    fileSizeBytes: 0,
    isEncrypted: false,
    createdAt: null,
  };
}

function createSeedPlaylist(): PlaylistRecord {
  return {
    id: 'demo_pl_welcome',
    ownerId: DEMO_UID,
    name: 'Truyện đêm khuya (Mẫu)',
    description: 'Danh sách phát mẫu được lưu cục bộ trên trình duyệt ở chế độ Demo.',
    coverKey: 'night',
    trackCount: 1,
    createdAt: null,
    updatedAt: null,
  };
}

function createSeedTracks(): Record<string, PlaylistTrackRecord[]> {
  const conv = createSeedConversion();
  return {
    demo_pl_welcome: [
      {
        id: 'demo_tr_welcome',
        ownerId: DEMO_UID,
        conversionId: conv.id,
        title: conv.title,
        voiceLabel: conv.voiceLabel,
        emotion: conv.emotion,
        durationSec: conv.durationSec,
        wordCount: conv.wordCount,
        order: 1,
        addedAt: null,
      },
    ],
  };
}

export function loadDemoConversions(): ConversionRecord[] {
  try {
    const raw = window.localStorage.getItem(DEMO_CONVS_KEY);
    if (!raw) {
      const seed = [createSeedConversion()];
      window.localStorage.setItem(DEMO_CONVS_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ConversionRecord[]) : [createSeedConversion()];
  } catch {
    return [createSeedConversion()];
  }
}

export function saveDemoConversions(items: ConversionRecord[]): void {
  try {
    window.localStorage.setItem(DEMO_CONVS_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadDemoPlaylists(): PlaylistRecord[] {
  try {
    const raw = window.localStorage.getItem(DEMO_PLAYLISTS_KEY);
    if (!raw) {
      const seed = [createSeedPlaylist()];
      window.localStorage.setItem(DEMO_PLAYLISTS_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlaylistRecord[]) : [createSeedPlaylist()];
  } catch {
    return [createSeedPlaylist()];
  }
}

export function saveDemoPlaylists(items: PlaylistRecord[]): void {
  try {
    window.localStorage.setItem(DEMO_PLAYLISTS_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadDemoTracksMap(): Record<string, PlaylistTrackRecord[]> {
  try {
    const raw = window.localStorage.getItem(DEMO_TRACKS_KEY);
    if (!raw) {
      const seed = createSeedTracks();
      window.localStorage.setItem(DEMO_TRACKS_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, PlaylistTrackRecord[]>)
      : createSeedTracks();
  } catch {
    return createSeedTracks();
  }
}

export function saveDemoTracksMap(map: Record<string, PlaylistTrackRecord[]>): void {
  try {
    window.localStorage.setItem(DEMO_TRACKS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}
