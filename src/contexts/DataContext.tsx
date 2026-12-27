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
  startAfter,
  type QueryDocumentSnapshot,
  type DocumentData,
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
import {
  DEMO_UID,
  loadDemoConversions,
  loadDemoPlaylists,
  loadDemoTracksMap,
  saveDemoConversions,
  saveDemoPlaylists,
  saveDemoTracksMap,
} from '../lib/demoStore';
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
  hasMoreConversions: boolean;
  loadingMoreConversions: boolean;
  loadMoreConversions: () => Promise<void>;
  hasMorePlaylists: boolean;
  loadingMorePlaylists: boolean;
  loadMorePlaylists: () => Promise<void>;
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

const CONVERSIONS_PAGE_SIZE = 20;
const PLAYLISTS_PAGE_SIZE = 20;

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isDemoMode, recordConversionUsage } = useAuth();
  const [conversions, setConversions] = useState<ConversionRecord[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [hasMoreConversions, setHasMoreConversions] = useState(false);
  const [loadingMoreConversions, setLoadingMoreConversions] = useState(false);
  const [hasMorePlaylists, setHasMorePlaylists] = useState(false);
  const [loadingMorePlaylists, setLoadingMorePlaylists] = useState(false);
  const convCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const plCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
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
    if (isDemoMode) {
      const convList = loadDemoConversions();
      const plList = loadDemoPlaylists();
      setConversions(convList);
      setPlaylists(plList);
      setHasMoreConversions(false);
      setHasMorePlaylists(false);
      convCursorRef.current = null;
      plCursorRef.current = null;
      checkLocalBlobs(convList);
      setLoadingData(false);
      return;
    }
    if (!user) {
      setConversions([]);
      setPlaylists([]);
      setHasMoreConversions(false);
      setHasMorePlaylists(false);
      convCursorRef.current = null;
      plCursorRef.current = null;
      setLocalAudioIds(new Set());
      return;
    }
    setLoadingData(true);
    try {
      const [convSnap, plSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'conversions'),
            where('ownerId', '==', user.uid),
            orderBy('createdAt', 'desc'),
            limit(CONVERSIONS_PAGE_SIZE)
          )
        ),
        getDocs(
          query(
            collection(db, 'playlists'),
            where('ownerId', '==', user.uid),
            orderBy('updatedAt', 'desc'),
            limit(PLAYLISTS_PAGE_SIZE)
          )
        ),
      ]);
      const convList: ConversionRecord[] = convSnap.docs.map((d) => ({
        ...(d.data() as Omit<ConversionRecord, 'id'>),
        id: d.id,
      }));
      convCursorRef.current = convSnap.docs[convSnap.docs.length - 1] || null;
      setHasMoreConversions(convSnap.docs.length === CONVERSIONS_PAGE_SIZE);
      setConversions(convList);
      checkLocalBlobs(convList);

      const plList: PlaylistRecord[] = plSnap.docs.map((d) => ({
        ...(d.data() as Omit<PlaylistRecord, 'id'>),
        id: d.id,
      }));
      plCursorRef.current = plSnap.docs[plSnap.docs.length - 1] || null;
      setHasMorePlaylists(plSnap.docs.length === PLAYLISTS_PAGE_SIZE);
      setPlaylists(plList);
    } catch {
      try {
        const [convSnap, plSnap] = await Promise.all([
          getDocs(query(collection(db, 'conversions'), where('ownerId', '==', user.uid), limit(CONVERSIONS_PAGE_SIZE))),
          getDocs(query(collection(db, 'playlists'), where('ownerId', '==', user.uid), limit(PLAYLISTS_PAGE_SIZE))),
        ]);
        const convList: ConversionRecord[] = convSnap.docs
          .map((d) => ({ ...(d.data() as Omit<ConversionRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        convCursorRef.current = null;
        setHasMoreConversions(false);
        setConversions(convList);
        checkLocalBlobs(convList);

        const plList: PlaylistRecord[] = plSnap.docs
          .map((d) => ({ ...(d.data() as Omit<PlaylistRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.updatedAt?.toMillis() || 0) - (a.updatedAt?.toMillis() || 0));
        plCursorRef.current = null;
        setHasMorePlaylists(false);
        setPlaylists(plList);
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'conversions');
      }
    } finally {
      setLoadingData(false);
    }
  }, [user, isDemoMode, checkLocalBlobs]);

  const loadMoreConversions = useCallback(async () => {
    if (isDemoMode || !user || !convCursorRef.current || loadingMoreConversions) return;
    setLoadingMoreConversions(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'conversions'),
          where('ownerId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          startAfter(convCursorRef.current),
          limit(CONVERSIONS_PAGE_SIZE)
        )
      );
      if (snap.empty) {
        setHasMoreConversions(false);
        return;
      }
      const nextItems: ConversionRecord[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<ConversionRecord, 'id'>),
        id: d.id,
      }));
      convCursorRef.current = snap.docs[snap.docs.length - 1];
      setHasMoreConversions(snap.docs.length === CONVERSIONS_PAGE_SIZE);
      setConversions((prev) => [...prev, ...nextItems]);
      checkLocalBlobs(nextItems);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'conversions');
    } finally {
      setLoadingMoreConversions(false);
    }
  }, [user, isDemoMode, loadingMoreConversions, checkLocalBlobs]);

  const loadMorePlaylists = useCallback(async () => {
    if (isDemoMode || !user || !plCursorRef.current || loadingMorePlaylists) return;
    setLoadingMorePlaylists(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'playlists'),
          where('ownerId', '==', user.uid),
          orderBy('updatedAt', 'desc'),
          startAfter(plCursorRef.current),
          limit(PLAYLISTS_PAGE_SIZE)
        )
      );
      if (snap.empty) {
        setHasMorePlaylists(false);
        return;
      }
      const nextItems: PlaylistRecord[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<PlaylistRecord, 'id'>),
        id: d.id,
      }));
      plCursorRef.current = snap.docs[snap.docs.length - 1];
      setHasMorePlaylists(snap.docs.length === PLAYLISTS_PAGE_SIZE);
      setPlaylists((prev) => [...prev, ...nextItems]);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'playlists');
    } finally {
      setLoadingMorePlaylists(false);
    }
  }, [user, isDemoMode, loadingMorePlaylists]);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  const saveConversion = useCallback(
    async (input: SaveConversionInput): Promise<ConversionRecord & { accessCode: string }> => {
      if (isDemoMode) {
        const accessCode = generateAccessCode();
        const plainPreview = input.fullText.trim().slice(0, 900);
        const newRecord: ConversionRecord = {
          id: input.id,
          ownerId: DEMO_UID,
          ownerEmail: 'demo@thanh-am.local',
          title: input.title.trim().slice(0, 200) || 'Bản đọc chưa đặt tên',
          scriptPreview: plainPreview,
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
          isEncrypted: false,
          createdAt: null,
        };
        if (input.mp3Blob.size > 0) {
          await saveAudioLocally(input.id, input.mp3Blob, plainPreview);
          setLocalAudioIds((prev) => new Set(prev).add(input.id));
        }
        saveLocalAccessCode(input.id, accessCode);
        setConversions((prev) => {
          const next = [newRecord, ...prev];
          saveDemoConversions(next);
          return next;
        });
        await recordConversionUsage(input.wordCount);
        return { ...newRecord, accessCode };
      }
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
        const convRef = doc(db, 'conversions', input.id);
        if (input.fullText.length > 0) {
          const textChunks = splitTextForStorage(input.fullText, 30000);
          const firstBatchSize = Math.min(450, textChunks.length);
          const encryptedFirst = await Promise.all(
            textChunks.slice(0, firstBatchSize).map((chunkText) =>
              encryptTextWithCode(chunkText, user.uid, accessCode)
            )
          );
          const firstBatch = writeBatch(db);
          firstBatch.set(convRef, payload);
          encryptedFirst.forEach((encText, idx) => {
            const chunkRef = doc(db, 'conversions', input.id, 'chunks', `c_${idx}`);
            firstBatch.set(chunkRef, {
              ownerId: user.uid,
              index: idx,
              text: encText,
            });
          });
          await firstBatch.commit();

          for (let i = firstBatchSize; i < textChunks.length; i += 450) {
            const batch = writeBatch(db);
            const slice = textChunks.slice(i, i + 450);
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
        } else {
          await setDoc(convRef, payload);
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
    [user, isDemoMode, recordConversionUsage]
  );

  const deleteConversion = useCallback(async (id: string) => {
    if (isDemoMode) {
      await deleteLocalAudio(id);
      deleteLocalAccessCode(id);
      setConversions((prev) => {
        const next = prev.filter((c) => c.id !== id);
        saveDemoConversions(next);
        return next;
      });
      setLocalAudioIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      return;
    }
    const path = `conversions/${id}`;
    try {
      const chunkSnap = await getDocs(
        query(collection(db, 'conversions', id, 'chunks'), where('ownerId', '==', user?.uid || ''), limit(450))
      );
      const batch = writeBatch(db);
      chunkSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'conversions', id));
      await batch.commit();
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
  }, [user?.uid, isDemoMode]);

  const renameConversion = useCallback(async (id: string, title: string) => {
    const safeTitle = title.trim().slice(0, 200);
    if (!safeTitle) return;
    if (isDemoMode) {
      setConversions((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, title: safeTitle } : c));
        saveDemoConversions(next);
        return next;
      });
      return;
    }
    try {
      await updateDoc(doc(db, 'conversions', id), { title: safeTitle });
      setConversions((prev) => prev.map((c) => (c.id === id ? { ...c, title: safeTitle } : c)));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `conversions/${id}`);
    }
  }, [isDemoMode]);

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
      if (isDemoMode) {
        const local = await getLocalScript(conversionId);
        if (local && !isEncryptedPayload(local)) return local;
        return conv?.scriptPreview || '';
      }
      const effectiveCode = accessCode || getLocalAccessCode(conversionId) || '';

      try {
        const chunkSnap = await getDocs(
          query(
            collection(db, 'conversions', conversionId, 'chunks'),
            where('ownerId', '==', conv?.ownerId || user?.uid || ''),
            orderBy('index', 'asc'),
            limit(200)
          )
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
    [conversions, user, isDemoMode]
  );

  const createPlaylist = useCallback(
    async (name: string, description: string, coverKey: CoverKey): Promise<PlaylistRecord> => {
      if (isDemoMode) {
        const id = generateDocId('demo_pl');
        const record: PlaylistRecord = {
          id,
          ownerId: DEMO_UID,
          name: name.trim().slice(0, 120) || 'Danh sách phát mới',
          description: description.trim().slice(0, 500),
          coverKey,
          trackCount: 0,
          createdAt: null,
          updatedAt: null,
        };
        setPlaylists((prev) => {
          const next = [record, ...prev];
          saveDemoPlaylists(next);
          return next;
        });
        return record;
      }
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
    [user, isDemoMode]
  );

  const updatePlaylistMeta = useCallback(
    async (id: string, name: string, description: string, coverKey: CoverKey) => {
      const safeName = name.trim().slice(0, 120);
      const safeDesc = description.trim().slice(0, 500);
      if (!safeName) return;
      if (isDemoMode) {
        setPlaylists((prev) => {
          const next = prev.map((p) =>
            p.id === id ? { ...p, name: safeName, description: safeDesc, coverKey } : p
          );
          saveDemoPlaylists(next);
          return next;
        });
        return;
      }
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
    [isDemoMode]
  );

  const deletePlaylist = useCallback(async (id: string) => {
    if (isDemoMode) {
      const map = loadDemoTracksMap();
      delete map[id];
      saveDemoTracksMap(map);
      setPlaylists((prev) => {
        const next = prev.filter((p) => p.id !== id);
        saveDemoPlaylists(next);
        return next;
      });
      return;
    }
    try {
      const trackSnap = await getDocs(
        query(collection(db, 'playlists', id, 'tracks'), where('ownerId', '==', user?.uid || ''), limit(450))
      );
      const batch = writeBatch(db);
      trackSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'playlists', id));
      await batch.commit();
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `playlists/${id}`);
    }
  }, [user?.uid, isDemoMode]);

  const fetchPlaylistTracks = useCallback(
    async (playlistId: string): Promise<PlaylistTrackRecord[]> => {
      if (isDemoMode) {
        const map = loadDemoTracksMap();
        return (map[playlistId] || []).slice().sort((a, b) => a.order - b.order);
      }
      if (!user) return [];
      try {
        const snap = await getDocs(
          query(
            collection(db, 'playlists', playlistId, 'tracks'),
            where('ownerId', '==', user.uid),
            orderBy('order', 'asc'),
            limit(200)
          )
        );
        return snap.docs.map((d) => ({ ...(d.data() as Omit<PlaylistTrackRecord, 'id'>), id: d.id }));
      } catch {
        try {
          const fallbackSnap = await getDocs(
            query(
              collection(db, 'playlists', playlistId, 'tracks'),
              where('ownerId', '==', user.uid),
              limit(200)
            )
          );
          return fallbackSnap.docs
            .map((d) => ({ ...(d.data() as Omit<PlaylistTrackRecord, 'id'>), id: d.id }))
            .sort((a, b) => a.order - b.order);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `playlists/${playlistId}/tracks`);
        }
      }
    },
    [user, isDemoMode]
  );

  const addConversionToPlaylist = useCallback(
    async (playlistId: string, conv: ConversionRecord) => {
      if (isDemoMode) {
        const trackId = generateDocId('demo_tr');
        const map = loadDemoTracksMap();
        const existing = map[playlistId] || [];
        const nextOrder = existing.length + 1;
        map[playlistId] = [
          ...existing,
          {
            id: trackId,
            ownerId: DEMO_UID,
            conversionId: conv.id,
            title: conv.title.slice(0, 200),
            voiceLabel: conv.voiceLabel.slice(0, 120),
            emotion: conv.emotion.slice(0, 40),
            durationSec: conv.durationSec,
            wordCount: conv.wordCount,
            order: nextOrder,
            addedAt: null,
          },
        ];
        saveDemoTracksMap(map);
        setPlaylists((prev) => {
          const next = prev.map((p) =>
            p.id === playlistId ? { ...p, trackCount: map[playlistId].length } : p
          );
          saveDemoPlaylists(next);
          return next;
        });
        return;
      }
      if (!user) return;
      const trackId = generateDocId('tr');
      const targetPl = playlists.find((p) => p.id === playlistId);
      const nextOrder = (targetPl?.trackCount || 0) + 1;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'playlists', playlistId, 'tracks', trackId), {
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
        batch.update(doc(db, 'playlists', playlistId), {
          trackCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setPlaylists((prev) =>
          prev.map((p) => (p.id === playlistId ? { ...p, trackCount: p.trackCount + 1 } : p))
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `playlists/${playlistId}/tracks/${trackId}`);
      }
    },
    [user, isDemoMode, playlists]
  );

  const removeTrackFromPlaylist = useCallback(async (playlistId: string, trackId: string) => {
    if (isDemoMode) {
      const map = loadDemoTracksMap();
      const filtered = (map[playlistId] || []).filter((t) => t.id !== trackId);
      map[playlistId] = filtered;
      saveDemoTracksMap(map);
      setPlaylists((prev) => {
        const next = prev.map((p) =>
          p.id === playlistId ? { ...p, trackCount: filtered.length } : p
        );
        saveDemoPlaylists(next);
        return next;
      });
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'playlists', playlistId, 'tracks', trackId));
      batch.update(doc(db, 'playlists', playlistId), {
        trackCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, trackCount: Math.max(0, p.trackCount - 1) } : p
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `playlists/${playlistId}/tracks/${trackId}`);
    }
  }, [isDemoMode]);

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
      const rawScript = (await getLocalScript(conv.id)) || conv.scriptPreview;
      const safeSourceText = rawScript && !isEncryptedPayload(rawScript) ? rawScript : '';
      const emotionLabel = getEmotionById(conv.emotion).label;
      if (!blob) {
        if (isDemoMode && safeSourceText) {
          playTrack({
            id: conv.id,
            title: conv.title,
            voiceId: conv.voiceId,
            voiceLabel: conv.voiceLabel,
            emotionId: conv.emotion,
            emotionLabel,
            language: conv.language,
            durationSec: Math.max(4, conv.durationSec || 12),
            bitrate: 0,
            audioUrl: '',
            fileName: makeSafeFileName(conv.title, 'mp3'),
            speed: conv.speed,
            sourceText: safeSourceText,
            providerUsed: 'browser',
          });
          return true;
        }
        return false;
      }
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
    [conversions, localAudioIds, playTrack, isDemoMode]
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
        hasMoreConversions,
        loadingMoreConversions,
        loadMoreConversions,
        hasMorePlaylists,
        loadingMorePlaylists,
        loadMorePlaylists,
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
