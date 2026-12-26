import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  increment,
  writeBatch,
} from 'firebase/firestore';
import { db, generateDocId, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deleteLocalAudio,
  getLocalAudioBlob,
  getLocalScript,
  saveAudioLocally,
} from '../lib/audioStore';
import {
  base64ToBlob,
  makeSafeFileName,
  splitTextForStorage,
  triggerBlobDownload,
} from '../lib/audioEngine';
import {
  decryptTextWithCode,
  deleteLocalAccessCode,
  encryptTextWithCode,
  generateAccessCode,
  getLocalAccessCode,
  hashAccessCode,
  isEncryptedPayload,
  saveLocalAccessCode,
} from '../lib/cryptoStore';
import {
  pauseBrowserSpeech,
  resumeBrowserSpeech,
  speakWithBrowser,
  stopBrowserSpeech,
} from '../lib/browserSpeech';
import { ambientAudio } from '../lib/ambientAudio';
import { requestTtsSegment } from '../lib/ttsClient';
import {
  getEmotionById,
  getVoiceById,
  type AmbientMode,
  type TtsProvider,
} from '../shared/catalog';
import { useAuth } from './AuthContext';
import type {
  ConversionRecord,
  CoverKey,
  PlayerTrack,
  PlaylistRecord,
  PlaylistTrackRecord,
} from '../types/app';

interface SaveConversionInput {
  id: string;
  title: string;
  fullText: string;
  wordCount: number;
  charCount: number;
  chunkCount: number;
  voiceId: string;
  voiceLabel: string;
  language: string;
  emotion: string;
  speed: number;
  bitrate: number;
  durationSec: number;
  mp3Blob: Blob;
}

interface DataContextValue {
  conversions: ConversionRecord[];
  playlists: PlaylistRecord[];
  loadingData: boolean;
  localAudioIds: Set<string>;
  currentTrack: PlayerTrack | null;
  queue: PlayerTrack[];
  queueIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  playbackError: string | null;
  voiceVolume: number;
  setVoiceVolume: (v: number) => void;
  isMuted: boolean;
  toggleMute: () => void;
  autoPlayNext: boolean;
  setAutoPlayNext: (val: boolean) => void;
  provider: TtsProvider;
  setProvider: (p: TtsProvider) => void;
  ambientMode: AmbientMode;
  setAmbientMode: (m: AmbientMode) => void;
  ambientVolume: number;
  setAmbientVolume: (v: number) => void;
  isSwitchingVoice: boolean;
  quickSwitchVoice: (voiceId: string) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  saveConversion: (input: SaveConversionInput) => Promise<ConversionRecord & { accessCode: string }>;
  deleteConversion: (id: string) => Promise<void>;
  renameConversion: (id: string, title: string) => Promise<void>;
  loadConversionScript: (conversionId: string, accessCode?: string) => Promise<string>;
  decryptConversionPreview: (conv: ConversionRecord, accessCode: string) => Promise<string>;
  createPlaylist: (name: string, description: string, coverKey: CoverKey) => Promise<PlaylistRecord>;
  updatePlaylistMeta: (id: string, name: string, description: string, coverKey: CoverKey) => Promise<void>;
  deletePlaylist: (id: string) => Promise<void>;
  fetchPlaylistTracks: (playlistId: string) => Promise<PlaylistTrackRecord[]>;
  addConversionToPlaylist: (playlistId: string, conv: ConversionRecord) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  playTrack: (track: PlayerTrack, newQueue?: PlayerTrack[], startIndex?: number) => void;
  playConversion: (conv: ConversionRecord) => Promise<boolean>;
  downloadConversion: (conv: ConversionRecord) => Promise<boolean>;
  togglePlayPause: () => void;
  seekTo: (time: number) => void;
  setPlaybackRate: (rate: number) => void;
  playNext: () => void;
  playPrev: () => void;
  closePlayer: () => void;
}

const DataContext = createContext<DataContextValue | null>(null);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, recordConversionUsage } = useAuth();
  const [conversions, setConversions] = useState<ConversionRecord[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [localAudioIds, setLocalAudioIds] = useState<Set<string>>(new Set());

  // Preferences persisted in localStorage
  const [autoPlayNext, setAutoPlayNextState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('thanh_am_autoplay');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [provider, setProviderState] = useState<TtsProvider>(() => {
    try {
      const saved = localStorage.getItem('thanh_am_provider');
      if (saved === 'auto' || saved === 'gemini' || saved === 'edge' || saved === 'browser') {
        return saved;
      }
      return 'auto';
    } catch {
      return 'auto';
    }
  });
  const [ambientMode, setAmbientModeState] = useState<AmbientMode>('off');
  const [ambientVolume, setAmbientVolumeState] = useState<number>(0.35);
  const [voiceVolume, setVoiceVolumeState] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Direct native HTMLAudioElement (never hijacked by createMediaElementSource so OS audio always plays)
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [currentTrack, setCurrentTrack] = useState<PlayerTrack | null>(null);
  const [queue, setQueue] = useState<PlayerTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1.0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isSwitchingVoice, setIsSwitchingVoice] = useState(false);
  const browserTimerRef = useRef<number | null>(null);

  const setAutoPlayNext = useCallback((val: boolean) => {
    setAutoPlayNextState(val);
    try {
      localStorage.setItem('thanh_am_autoplay', String(val));
    } catch {
      // ignore
    }
  }, []);

  const setProvider = useCallback((p: TtsProvider) => {
    setProviderState(p);
    try {
      localStorage.setItem('thanh_am_provider', p);
    } catch {
      // ignore
    }
  }, []);

  const setAmbientMode = useCallback((m: AmbientMode) => {
    setAmbientModeState(m);
    ambientAudio.setMode(m);
  }, []);

  const setAmbientVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setAmbientVolumeState(clamped);
    ambientAudio.setVolume(clamped);
  }, []);

  const setVoiceVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVoiceVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      if (clamped > 0 && audioRef.current.muted) {
        audioRef.current.muted = false;
        setIsMuted(false);
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.muted = next;
      }
      return next;
    });
  }, []);

  const clearBrowserTimer = useCallback(() => {
    if (browserTimerRef.current !== null) {
      window.clearInterval(browserTimerRef.current);
      browserTimerRef.current = null;
    }
  }, []);

  const checkLocalBlobs = useCallback(async (items: ConversionRecord[]) => {
    const found = new Set<string>();
    await Promise.all(
      items.map(async (item) => {
        const blob = await getLocalAudioBlob(item.id);
        if (blob) found.add(item.id);
      })
    );
    setLocalAudioIds(found);
  }, []);

  const refreshLibrary = useCallback(async () => {
    if (!user) {
      setConversions([]);
      setPlaylists([]);
      setLocalAudioIds(new Set());
      return;
    }
    setLoadingData(true);
    try {
      const convSnap = await getDocs(
        query(
          collection(db, 'conversions'),
          where('ownerId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(100)
        )
      );
      const convList: ConversionRecord[] = convSnap.docs.map((d) => ({
        ...(d.data() as Omit<ConversionRecord, 'id'>),
        id: d.id,
      }));
      setConversions(convList);
      checkLocalBlobs(convList);

      const plSnap = await getDocs(
        query(
          collection(db, 'playlists'),
          where('ownerId', '==', user.uid),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      );
      const plList: PlaylistRecord[] = plSnap.docs.map((d) => ({
        ...(d.data() as Omit<PlaylistRecord, 'id'>),
        id: d.id,
      }));
      setPlaylists(plList);
    } catch {
      try {
        const convSnap = await getDocs(
          query(collection(db, 'conversions'), where('ownerId', '==', user.uid), limit(100))
        );
        const convList: ConversionRecord[] = convSnap.docs
          .map((d) => ({ ...(d.data() as Omit<ConversionRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setConversions(convList);
        checkLocalBlobs(convList);

        const plSnap = await getDocs(
          query(collection(db, 'playlists'), where('ownerId', '==', user.uid), limit(50))
        );
        const plList: PlaylistRecord[] = plSnap.docs
          .map((d) => ({ ...(d.data() as Omit<PlaylistRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.updatedAt?.toMillis() || 0) - (a.updatedAt?.toMillis() || 0));
        setPlaylists(plList);
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'conversions');
      }
    } finally {
      setLoadingData(false);
    }
  }, [user, checkLocalBlobs]);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  const saveConversion = useCallback(
    async (input: SaveConversionInput): Promise<ConversionRecord & { accessCode: string }> => {
      if (!user) throw new Error('Chưa đăng nhập.');
      const path = `conversions/${input.id}`;
      const accessCode = generateAccessCode();
      const codeHash = await hashAccessCode(user.uid, accessCode);
      const plainPreview = input.fullText.trim().slice(0, 900);
      const encryptedPreview = await encryptTextWithCode(plainPreview, user.uid, accessCode);

      const payload = {
        id: input.id,
        ownerId: user.uid,
        ownerEmail: user.email || '',
        title: input.title.trim().slice(0, 200) || 'Bản đọc chưa đặt tên',
        scriptPreview: encryptedPreview,
        fullTextLength: input.fullText.length,
        wordCount: input.wordCount,
        charCount: input.charCount,
        chunkCount: input.chunkCount,
        voiceId: input.voiceId,
        voiceLabel: input.voiceLabel.slice(0, 120),
        language: input.language,
        emotion: input.emotion,
        speed: input.speed,
        bitrate: input.bitrate,
        durationSec: input.durationSec,
        fileSizeBytes: input.mp3Blob.size,
        isEncrypted: true,
        codeHash,
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'conversions', input.id), payload);
        if (input.fullText.length > 0) {
          const textChunks = splitTextForStorage(input.fullText, 30000);
          for (let i = 0; i < textChunks.length; i += 100) {
            const batch = writeBatch(db);
            const slice = textChunks.slice(i, i + 100);
            const encryptedList = await Promise.all(
              slice.map((chunkText) => encryptTextWithCode(chunkText, user.uid, accessCode))
            );
            encryptedList.forEach((encText, offsetIdx) => {
              const idx = i + offsetIdx;
              const chunkRef = doc(db, 'conversions', input.id, 'chunks', `c_${idx}`);
              batch.set(chunkRef, {
                ownerId: user.uid,
                index: idx,
                text: encText,
              });
            });
            await batch.commit();
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }

      await saveAudioLocally(input.id, input.mp3Blob, encryptedPreview);
      saveLocalAccessCode(input.id, accessCode);
      setLocalAudioIds((prev) => new Set(prev).add(input.id));
      await recordConversionUsage(input.wordCount);

      const newRecord: ConversionRecord = { ...payload, createdAt: null };
      setConversions((prev) => [newRecord, ...prev]);
      return { ...newRecord, accessCode };
    },
    [user, recordConversionUsage]
  );

  const deleteConversion = useCallback(async (id: string) => {
    const path = `conversions/${id}`;
    try {
      const chunkSnap = await getDocs(query(collection(db, 'conversions', id, 'chunks'), limit(200)));
      if (!chunkSnap.empty) {
        const batch = writeBatch(db);
        chunkSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'conversions', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    await deleteLocalAudio(id);
    deleteLocalAccessCode(id);
    setConversions((prev) => prev.filter((c) => c.id !== id));
    setLocalAudioIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const renameConversion = useCallback(async (id: string, title: string) => {
    const safeTitle = title.trim().slice(0, 200);
    if (!safeTitle) return;
    try {
      await updateDoc(doc(db, 'conversions', id), { title: safeTitle });
      setConversions((prev) => prev.map((c) => (c.id === id ? { ...c, title: safeTitle } : c)));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `conversions/${id}`);
    }
  }, []);

  const decryptConversionPreview = useCallback(
    async (conv: ConversionRecord, accessCode: string): Promise<string> => {
      if (!conv.isEncrypted && !isEncryptedPayload(conv.scriptPreview)) {
        return conv.scriptPreview;
      }
      return decryptTextWithCode(conv.scriptPreview, conv.ownerId, accessCode);
    },
    []
  );

  const loadConversionScript = useCallback(
    async (conversionId: string, accessCode?: string): Promise<string> => {
      const conv = conversions.find((c) => c.id === conversionId);
      const effectiveCode = accessCode || getLocalAccessCode(conversionId) || '';

      try {
        const chunkSnap = await getDocs(
          query(collection(db, 'conversions', conversionId, 'chunks'), limit(200))
        );
        if (!chunkSnap.empty) {
          const ordered = chunkSnap.docs
            .map((d) => d.data() as { index: number; text: string })
            .sort((a, b) => a.index - b.index);
          const hasEnc = ordered.some((c) => isEncryptedPayload(c.text));
          if (hasEnc) {
            if (!effectiveCode) {
              throw new Error('Vui lòng nhập mã 5 ký tự để giải mã nội dung.');
            }
            const ownerId = conv?.ownerId || user?.uid || '';
            const decryptedParts = await Promise.all(
              ordered.map((c) => decryptTextWithCode(c.text, ownerId, effectiveCode))
            );
            return decryptedParts.join('');
          }
          return ordered.map((c) => c.text).join('');
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('5 ký tự')) {
          throw err;
        }
      }

      if (conv && (conv.isEncrypted || isEncryptedPayload(conv.scriptPreview))) {
        if (!effectiveCode) {
          throw new Error('Vui lòng nhập mã 5 ký tự để giải mã nội dung.');
        }
        return decryptTextWithCode(conv.scriptPreview, conv.ownerId, effectiveCode);
      }

      const local = await getLocalScript(conversionId);
      if (local && !isEncryptedPayload(local)) return local;
      return conv?.scriptPreview || '';
    },
    [conversions, user]
  );

  const createPlaylist = useCallback(
    async (name: string, description: string, coverKey: CoverKey): Promise<PlaylistRecord> => {
      if (!user) throw new Error('Chưa đăng nhập.');
      const id = generateDocId('pl');
      const payload = {
        id,
        ownerId: user.uid,
        name: name.trim().slice(0, 120) || 'Danh sách phát mới',
        description: description.trim().slice(0, 500),
        coverKey,
        trackCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'playlists', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `playlists/${id}`);
      }
      const record: PlaylistRecord = { ...payload, createdAt: null, updatedAt: null };
      setPlaylists((prev) => [record, ...prev]);
      return record;
    },
    [user]
  );

  const updatePlaylistMeta = useCallback(
    async (id: string, name: string, description: string, coverKey: CoverKey) => {
      const safeName = name.trim().slice(0, 120);
      const safeDesc = description.trim().slice(0, 500);
      if (!safeName) return;
      try {
        await updateDoc(doc(db, 'playlists', id), {
          name: safeName,
          description: safeDesc,
          coverKey,
          updatedAt: serverTimestamp(),
        });
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === id ? { ...p, name: safeName, description: safeDesc, coverKey } : p
          )
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `playlists/${id}`);
      }
    },
    []
  );

  const deletePlaylist = useCallback(async (id: string) => {
    try {
      const trackSnap = await getDocs(query(collection(db, 'playlists', id, 'tracks'), limit(200)));
      if (!trackSnap.empty) {
        const batch = writeBatch(db);
        trackSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'playlists', id));
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `playlists/${id}`);
    }
  }, []);

  const fetchPlaylistTracks = useCallback(
    async (playlistId: string): Promise<PlaylistTrackRecord[]> => {
      if (!user) return [];
      try {
        const snap = await getDocs(
          query(
            collection(db, 'playlists', playlistId, 'tracks'),
            where('ownerId', '==', user.uid),
            limit(200)
          )
        );
        return snap.docs
          .map((d) => ({ ...(d.data() as Omit<PlaylistTrackRecord, 'id'>), id: d.id }))
          .sort((a, b) => a.order - b.order);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `playlists/${playlistId}/tracks`);
      }
    },
    [user]
  );

  const addConversionToPlaylist = useCallback(
    async (playlistId: string, conv: ConversionRecord) => {
      if (!user) return;
      const trackId = generateDocId('tr');
      const targetPl = playlists.find((p) => p.id === playlistId);
      const nextOrder = (targetPl?.trackCount || 0) + 1;
      try {
        await setDoc(doc(db, 'playlists', playlistId, 'tracks', trackId), {
          ownerId: user.uid,
          conversionId: conv.id,
          title: conv.title.slice(0, 200),
          voiceLabel: conv.voiceLabel.slice(0, 120),
          emotion: conv.emotion.slice(0, 40),
          durationSec: conv.durationSec,
          wordCount: conv.wordCount,
          order: nextOrder,
          addedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'playlists', playlistId), {
          trackCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        setPlaylists((prev) =>
          prev.map((p) => (p.id === playlistId ? { ...p, trackCount: p.trackCount + 1 } : p))
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `playlists/${playlistId}/tracks/${trackId}`);
      }
    },
    [user, playlists]
  );

  const removeTrackFromPlaylist = useCallback(async (playlistId: string, trackId: string) => {
    try {
      await deleteDoc(doc(db, 'playlists', playlistId, 'tracks', trackId));
      await updateDoc(doc(db, 'playlists', playlistId), {
        trackCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, trackCount: Math.max(0, p.trackCount - 1) } : p
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `playlists/${playlistId}/tracks/${trackId}`);
    }
  }, []);

  // Core track launcher supporting both MP3/WAV <audio> and Web Speech API fallback
  const playTrack = useCallback(
    (track: PlayerTrack, newQueue?: PlayerTrack[], startIndex?: number) => {
      setPlaybackError(null);
      clearBrowserTimer();
      stopBrowserSpeech();

      if (audioRef.current) {
        audioRef.current.pause();
      }

      if (newQueue) {
        setQueue(newQueue);
        setQueueIndex(startIndex ?? 0);
      }

      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);

      if (track.providerUsed === 'browser' && track.sourceText) {
        const estDur = Math.max(3, track.durationSec || track.sourceText.split(/\s+/).length / 2.5);
        setDuration(estDur);
        setIsPlaying(true);
        speakWithBrowser(
          track.sourceText,
          track.language || 'vi-VN',
          track.voiceId || 'nam-bac',
          track.speed || playbackRate,
          {
            onStart: () => {
              setIsPlaying(true);
              const startedAt = Date.now();
              clearBrowserTimer();
              browserTimerRef.current = window.setInterval(() => {
                const elapsed = (Date.now() - startedAt) / 1000;
                setCurrentTime(Math.min(estDur, elapsed));
              }, 200);
            },
            onEnd: () => {
              clearBrowserTimer();
              setCurrentTime(estDur);
              setIsPlaying(false);
            },
            onError: (msg) => {
              clearBrowserTimer();
              setPlaybackError(msg);
              setIsPlaying(false);
            },
          }
        );
        return;
      }

      const audio = audioRef.current;
      if (audio && track.audioUrl) {
        audio.src = track.audioUrl;
        audio.playbackRate = playbackRate;
        audio.volume = voiceVolume;
        audio.muted = isMuted;
        audio.load();
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setPlaybackError(null);
          })
          .catch(() => {
            setIsPlaying(false);
            setPlaybackError('Trình duyệt tạm chặn tự phát âm thanh. Hãy nhấn nút Phát bên dưới.');
          });
      }
    },
    [clearBrowserTimer, playbackRate, voiceVolume, isMuted]
  );

  const playConversion = useCallback(
    async (conv: ConversionRecord): Promise<boolean> => {
      const blob = await getLocalAudioBlob(conv.id);
      if (!blob) return false;
      const rawScript = (await getLocalScript(conv.id)) || conv.scriptPreview;
      const safeSourceText = rawScript && !isEncryptedPayload(rawScript) ? rawScript : '';
      const emotionLabel = getEmotionById(conv.emotion).label;
      const track: PlayerTrack = {
        id: conv.id,
        title: conv.title,
        voiceId: conv.voiceId,
        voiceLabel: conv.voiceLabel,
        emotionId: conv.emotion,
        emotionLabel,
        language: conv.language,
        durationSec: conv.durationSec,
        bitrate: conv.bitrate,
        audioUrl: URL.createObjectURL(blob),
        fileName: makeSafeFileName(conv.title, 'mp3'),
        speed: conv.speed,
        sourceText: safeSourceText,
        providerUsed: 'edge',
      };

      // Build queue from all local conversions so Next/Prev always works seamlessly
      const builtQueue: PlayerTrack[] = [];
      let foundIdx = 0;
      for (const c of conversions) {
        if (c.id === conv.id) {
          foundIdx = builtQueue.length;
          builtQueue.push(track);
        } else if (localAudioIds.has(c.id)) {
          const b = await getLocalAudioBlob(c.id);
          if (b) {
            builtQueue.push({
              id: c.id,
              title: c.title,
              voiceId: c.voiceId,
              voiceLabel: c.voiceLabel,
              emotionId: c.emotion,
              emotionLabel: getEmotionById(c.emotion).label,
              language: c.language,
              durationSec: c.durationSec,
              bitrate: c.bitrate,
              audioUrl: URL.createObjectURL(b),
              fileName: makeSafeFileName(c.title, 'mp3'),
              speed: c.speed,
              sourceText: c.scriptPreview && !isEncryptedPayload(c.scriptPreview) ? c.scriptPreview : '',
              providerUsed: 'edge',
            });
          }
        }
      }

      playTrack(track, builtQueue.length > 0 ? builtQueue : [track], foundIdx);
      return true;
    },
    [conversions, localAudioIds, playTrack]
  );

  const downloadConversion = useCallback(async (conv: ConversionRecord): Promise<boolean> => {
    const blob = await getLocalAudioBlob(conv.id);
    if (!blob) return false;
    const ext = blob.type.includes('wav') ? 'wav' : 'mp3';
    triggerBlobDownload(blob, makeSafeFileName(conv.title, ext));
    return true;
  }, []);

  const quickSwitchVoice = useCallback(
    async (voiceId: string) => {
      if (!currentTrack || isSwitchingVoice) return;
      const targetVoice = getVoiceById(voiceId);
      const snippet = (currentTrack.sourceText || targetVoice.sampleLine).slice(0, 650);
      setIsSwitchingVoice(true);
      setPlaybackError(null);
      try {
        if (provider === 'browser') {
          playTrack({
            ...currentTrack,
            id: `${currentTrack.id}_v_${voiceId}_${Date.now()}`,
            voiceId,
            voiceLabel: targetVoice.fullLabel,
            sourceText: snippet,
            audioUrl: '',
            providerUsed: 'browser',
          });
          return;
        }
        const res = await requestTtsSegment({
          text: snippet,
          voiceId,
          emotionId: currentTrack.emotionId || 'natural',
          language: currentTrack.language || 'vi-VN',
          speed: currentTrack.speed || playbackRate,
          provider,
        });
        const rawBlob = base64ToBlob(res.audioBase64, res.mimeType);
        const ext = res.mimeType.includes('mpeg') ? 'mp3' : 'wav';
        playTrack({
          ...currentTrack,
          id: `${currentTrack.id}_v_${voiceId}_${Date.now()}`,
          voiceId,
          voiceLabel: targetVoice.fullLabel,
          durationSec: Math.max(2, Math.round(snippet.split(/\s+/).length / 2.5)),
          bitrate: res.providerUsed === 'edge' ? 96 : res.providerUsed === 'google' ? 64 : 192,
          audioUrl: URL.createObjectURL(rawBlob),
          fileName: makeSafeFileName(`${currentTrack.title}-${targetVoice.name}`, ext),
          sourceText: snippet,
          providerUsed: res.providerUsed,
        });
      } catch {
        // Graceful automatic fallback to browser speech when /api is unreachable
        playTrack({
          ...currentTrack,
          id: `${currentTrack.id}_v_${voiceId}_${Date.now()}`,
          voiceId,
          voiceLabel: targetVoice.fullLabel,
          sourceText: snippet,
          audioUrl: '',
          providerUsed: 'browser',
        });
      } finally {
        setIsSwitchingVoice(false);
      }
    },
    [currentTrack, isSwitchingVoice, provider, playbackRate, playTrack]
  );

  const playNext = useCallback(() => {
    if (queue.length === 0) return;
    const nextIdx = (queueIndex + 1) % queue.length;
    playTrack(queue[nextIdx], queue, nextIdx);
  }, [queue, queueIndex, playTrack]);

  const playPrev = useCallback(() => {
    if (queue.length === 0) return;
    const prevIdx = (queueIndex - 1 + queue.length) % queue.length;
    playTrack(queue[prevIdx], queue, prevIdx);
  }, [queue, queueIndex, playTrack]);

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) return;
    if (currentTrack.providerUsed === 'browser') {
      if (isPlaying) {
        pauseBrowserSpeech();
        setIsPlaying(false);
      } else {
        if (currentTime >= duration - 0.5 && currentTrack.sourceText) {
          playTrack(currentTrack);
        } else {
          resumeBrowserSpeech();
          setIsPlaying(true);
        }
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.volume = voiceVolume;
      audio.muted = isMuted;
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setPlaybackError(null);
        })
        .catch(() => {
          setPlaybackError('Không thể phát tệp âm thanh này. Hãy thử chuyển sang nguồn Gemini AI.');
        });
    }
  }, [currentTrack, isPlaying, currentTime, duration, playTrack, voiceVolume, isMuted]);

  const seekTo = useCallback(
    (time: number) => {
      if (currentTrack?.providerUsed === 'browser') return;
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(time)) return;
      audio.currentTime = time;
      setCurrentTime(time);
    },
    [currentTrack?.providerUsed]
  );

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.min(2, Math.max(0.5, rate));
    setPlaybackRateState(clamped);
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
    }
  }, []);

  const closePlayer = useCallback(() => {
    clearBrowserTimer();
    stopBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(null);
  }, [clearBrowserTimer]);

  return (
    <DataContext.Provider
      value={{
        conversions,
        playlists,
        loadingData,
        localAudioIds,
        currentTrack,
        queue,
        queueIndex,
        isPlaying,
        currentTime,
        duration,
        playbackRate,
        playbackError,
        voiceVolume,
        setVoiceVolume,
        isMuted,
        toggleMute,
        autoPlayNext,
        setAutoPlayNext,
        provider,
        setProvider,
        ambientMode,
        setAmbientMode,
        ambientVolume,
        setAmbientVolume,
        isSwitchingVoice,
        quickSwitchVoice,
        refreshLibrary,
        saveConversion,
        deleteConversion,
        renameConversion,
        loadConversionScript,
        decryptConversionPreview,
        createPlaylist,
        updatePlaylistMeta,
        deletePlaylist,
        fetchPlaylistTracks,
        addConversionToPlaylist,
        removeTrackFromPlaylist,
        playTrack,
        playConversion,
        downloadConversion,
        togglePlayPause,
        seekTo,
        setPlaybackRate,
        playNext,
        playPrev,
        closePlayer,
      }}
    >
      {children}
      {/* Hidden global audio element connected to Web Audio AnalyserNode */}
      <audio
        ref={audioRef}
        playsInline
        preload="auto"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          if (currentTrack && currentTrack.providerUsed !== 'browser') {
            setPlaybackError('Lỗi giải mã âm thanh. Hãy nhấn đổi giọng hoặc chọn nguồn Edge Neural / Trình duyệt.');
            setIsPlaying(false);
          }
        }}
        onEnded={() => {
          if (autoPlayNext && queue.length > 1 && queueIndex < queue.length - 1) {
            playNext();
          } else {
            setIsPlaying(false);
          }
        }}
      />
    </DataContext.Provider>
  );
};

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
