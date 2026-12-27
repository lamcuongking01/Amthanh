import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ADMIN_EMAIL,
  DEFAULT_PLANS,
  DEFAULT_PAYMENT_SETTINGS,
  getTodayKey,
  type PlanDefinition,
} from '../shared/catalog';
import type { UserProfile, PaymentSettings } from '../types/app';
import {
  DEMO_PROFILE,
  getDemoModeFlag,
  isStaticFileProtocol,
  setDemoModeFlag,
} from '../lib/demoStore';
import {
  DEMO_PROFILE,
  getDemoModeFlag,
  isStaticFileProtocol,
  setDemoModeFlag,
} from '../lib/demoStore';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isDemoMode: boolean;
  isAdmin: boolean;
  isUnlimited: boolean;
  plans: PlanDefinition[];
  paymentSettings: PaymentSettings;
  activePlanConfig: PlanDefinition;
  signingIn: boolean;
  reauthenticating: boolean;
  authError: string | null;
  authErrorCode: string | null;
  signInWithGoogle: () => Promise<void>;
  reauthenticateWithGoogle: () => Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  recordConversionUsage: (wordCount: number) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => getDemoModeFlag());
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [reauthenticating, setReauthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [plans, setPlans] = useState<PlanDefinition[]>(DEFAULT_PLANS);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);

  const loadCatalog = useCallback(async () => {
    try {
      const plansRef = collection(db, 'plans');
      const snap = await getDocs(query(plansRef, orderBy('sortOrder', 'asc'), limit(10)));
      if (!snap.empty) {
        const fetched: PlanDefinition[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: (data.id || d.id) as PlanDefinition['id'],
            name: String(data.name || ''),
            tagline: String(data.tagline || ''),
            priceVnd: Number(data.priceVnd || 0),
            billingPeriod: String(data.billingPeriod || '/ tháng'),
            dailyLimit: Number(data.dailyLimit ?? -1),
            maxWordsPerJob: Number(data.maxWordsPerJob ?? -1),
            maxBitrate: Number(data.maxBitrate || 128),
            unlimitedPlaylists: Boolean(data.unlimitedPlaylists),
            features: Array.isArray(data.features) ? data.features.map(String) : [],
            sortOrder: Number(data.sortOrder || 0),
          };
        });
        setPlans(fetched);
      }
    } catch {
      // Keep default plans if collection not yet configured by admin
    }

    try {
      const paySnap = await getDoc(doc(db, 'settings', 'payment'));
      if (paySnap.exists()) {
        const data = paySnap.data();
        setPaymentSettings({
          bankName: String(data.bankName || DEFAULT_PAYMENT_SETTINGS.bankName),
          accountNumber: String(data.accountNumber || DEFAULT_PAYMENT_SETTINGS.accountNumber),
          accountHolder: String(data.accountHolder || DEFAULT_PAYMENT_SETTINGS.accountHolder),
          instructions: String(data.instructions || DEFAULT_PAYMENT_SETTINGS.instructions),
          supportZalo: String(data.supportZalo || DEFAULT_PAYMENT_SETTINGS.supportZalo),
        });
      }
    } catch {
      // Keep default settings if not yet created
    }
  }, []);

  const ensureUserProfile = useCallback(async (firebaseUser: User): Promise<UserProfile> => {
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    const isAdminEmail =
      Boolean(firebaseUser.emailVerified) &&
      (firebaseUser.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
    const today = getTodayKey();

    try {
      const existingSnap = await getDoc(userRef);
      if (existingSnap.exists()) {
        const data = existingSnap.data() as UserProfile;
        // Auto-sync daily reset on new day
        let dailyCount = Number(data.dailyCount || 0);
        let dailyDate = String(data.dailyDate || today);
        if (dailyDate !== today) {
          dailyCount = 0;
          dailyDate = today;
          await updateDoc(userRef, {
            dailyCount: 0,
            dailyDate: today,
            updatedAt: serverTimestamp(),
          });
        }
        return {
          ...data,
          dailyCount,
          dailyDate,
          role: isAdminEmail ? 'admin' : data.role,
          plan: isAdminEmail ? 'unlimited' : data.plan,
          unlimitedOverride: isAdminEmail ? true : Boolean(data.unlimitedOverride),
        };
      }

      const newProfilePayload = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Người dùng').slice(0, 120),
        photoURL: (firebaseUser.photoURL || '').slice(0, 500),
        plan: isAdminEmail ? 'unlimited' : 'free',
        role: isAdminEmail ? 'admin' : 'user',
        unlimitedOverride: isAdminEmail,
        disabled: false,
        totalConversions: 0,
        totalWords: 0,
        dailyCount: 0,
        dailyDate: today,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userRef, newProfilePayload);
      const createdSnap = await getDoc(userRef);
      return createdSnap.data() as UserProfile;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
  }, []);

  useEffect(() => {
    if (isStaticFileProtocol()) {
      setIsDemoMode(true);
      setProfile(DEMO_PROFILE);
      setDemoModeFlag(true);
      setAuthReady(true);
      return;
    }

    if (isDemoMode) {
      setProfile(DEMO_PROFILE);
      setAuthReady(true);
    }

    const safetyTimer = window.setTimeout(() => {
      setAuthReady(true);
    }, 4500);
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      window.clearTimeout(safetyTimer);
      setUser(firebaseUser);
      if (firebaseUser) {
        setIsDemoMode(false);
        setDemoModeFlag(false);
        try {
          const loaded = await ensureUserProfile(firebaseUser);
          setProfile(loaded);
          setAuthError(null);
          setAuthErrorCode(null);
          await loadCatalog();
        } catch (err) {
          console.error('Failed loading user profile:', err);
          setAuthError('Không thể tải thông tin tài khoản. Vui lòng thử xác thực lại bằng Google.');
          setAuthErrorCode('profile-load-failed');
        }
      } else {
        setProfile(getDemoModeFlag() ? DEMO_PROFILE : null);
      }
      setAuthReady(true);
    });
    return () => {
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, [ensureUserProfile, loadCatalog, isDemoMode]);

  const mapAuthError = useCallback((err: unknown): { code: string; message: string | null } => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err || '');

    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      msg.includes('popup-closed-by-user') ||
      msg.includes('cancelled-popup-request')
    ) {
      return { code: 'cancelled', message: null };
    }
    if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
      return {
        code: 'auth/unauthorized-domain',
        message: `Tên miền "${window.location.hostname}" chưa được cấp phép đăng nhập Google trong Firebase Auth → Authorized domains.`,
      };
    }
    if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
      return {
        code: 'auth/popup-blocked',
        message:
          'Trình duyệt đã chặn cửa sổ đăng nhập Google. Hãy cho phép cửa sổ bật lên (pop-up) hoặc mở bằng Chrome / Safari.',
      };
    }
    if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
      return {
        code: 'auth/operation-not-allowed',
        message: 'Phương thức đăng nhập Google chưa được bật trong Firebase Authentication.',
      };
    }
    if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
      return {
        code: 'auth/network-request-failed',
        message: 'Lỗi kết nối mạng khi xác thực Google. Vui lòng kiểm tra Internet và thử lại.',
      };
    }
    return {
      code: code || 'unknown',
      message: 'Không thể xác thực bằng Google. Vui lòng thử lại và đảm bảo trình duyệt cho phép cửa sổ bật lên.',
    };
  }, []);

  const enterDemoMode = useCallback(() => {
    setDemoModeFlag(true);
    setIsDemoMode(true);
    setProfile(DEMO_PROFILE);
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  const exitDemoMode = useCallback(() => {
    setDemoModeFlag(false);
    setIsDemoMode(false);
    setProfile(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (isStaticFileProtocol()) {
      setAuthError(
        'Đăng nhập Google không khả dụng khi mở trực tiếp file://. Hãy dùng Chế độ Demo hoặc đăng web lên GitHub Pages / máy chủ HTTPS.'
      );
      setAuthErrorCode('auth/file-protocol');
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await cred.user.getIdToken(true);
      setDemoModeFlag(false);
      setIsDemoMode(false);
    } catch (err) {
      const mapped = mapAuthError(err);
      if (mapped.message) {
        setAuthError(mapped.message);
        setAuthErrorCode(mapped.code);
      }
    } finally {
      setSigningIn(false);
    }
  }, [mapAuthError]);

  const reauthenticateWithGoogle = useCallback(
    async (): Promise<{ ok: boolean; cancelled?: boolean; error?: string }> => {
      setReauthenticating(true);
      setAuthError(null);
      setAuthErrorCode(null);
      try {
        if (auth.currentUser) {
          try {
            await reauthenticateWithPopup(auth.currentUser, googleProvider);
          } catch (reauthErr) {
            const mapped = mapAuthError(reauthErr);
            if (mapped.code === 'auth/user-mismatch' || mapped.code === 'auth/requires-recent-login') {
              await signInWithPopup(auth, googleProvider);
            } else {
              throw reauthErr;
            }
          }
          await auth.currentUser.getIdToken(true);
          const loaded = await ensureUserProfile(auth.currentUser);
          setProfile(loaded);
          await loadCatalog();
          return { ok: true };
        }
        const cred = await signInWithPopup(auth, googleProvider);
        await cred.user.getIdToken(true);
        return { ok: true };
      } catch (err) {
        const mapped = mapAuthError(err);
        if (!mapped.message) {
          return { ok: false, cancelled: true };
        }
        setAuthError(mapped.message);
        setAuthErrorCode(mapped.code);
        return { ok: false, error: mapped.message };
      } finally {
        setReauthenticating(false);
      }
    },
    [ensureUserProfile, loadCatalog, mapAuthError]
  );

  const logout = useCallback(async () => {
    setDemoModeFlag(false);
    setIsDemoMode(false);
    if (auth.currentUser) {
      await signOut(auth);
    }
    setProfile(null);
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const loaded = await ensureUserProfile(auth.currentUser);
    setProfile(loaded);
  }, [ensureUserProfile]);

  const recordConversionUsage = useCallback(
    async (wordCount: number) => {
      if (isDemoMode || !auth.currentUser || !profile) {
        if (isDemoMode) {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  totalConversions: (prev.totalConversions || 0) + 1,
                  totalWords: (prev.totalWords || 0) + wordCount,
                  dailyCount: (prev.dailyCount || 0) + 1,
                }
              : DEMO_PROFILE
          );
        }
        return;
      }
      const today = getTodayKey();
      const nextDaily = profile.dailyDate === today ? profile.dailyCount + 1 : 1;
      const nextTotalConversions = (profile.totalConversions || 0) + 1;
      const nextTotalWords = (profile.totalWords || 0) + wordCount;
      const userPath = `users/${auth.currentUser.uid}`;
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          totalConversions: nextTotalConversions,
          totalWords: nextTotalWords,
          dailyCount: nextDaily,
          dailyDate: today,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                totalConversions: nextTotalConversions,
                totalWords: nextTotalWords,
                dailyCount: nextDaily,
                dailyDate: today,
              }
            : null
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    },
    [profile, isDemoMode]
  );

  const isAdmin =
    !isDemoMode &&
    Boolean(user?.emailVerified) &&
    (user?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const isUnlimited =
    isDemoMode ||
    isAdmin ||
    Boolean(profile?.unlimitedOverride) ||
    profile?.plan === 'pro' ||
    profile?.plan === 'unlimited';

  const activePlanConfig =
    isAdmin || profile?.plan === 'unlimited'
      ? {
          id: 'unlimited' as const,
          name: isAdmin ? 'Quản trị (Vô hạn)' : 'Không giới hạn',
          tagline: 'Toàn quyền không giới hạn số lượt và số từ.',
          priceVnd: 0,
          billingPeriod: 'Vĩnh viễn',
          dailyLimit: -1,
          maxWordsPerJob: -1,
          maxBitrate: 320,
          unlimitedPlaylists: true,
          features: ['Không giới hạn lượt tạo', 'Không giới hạn số từ & ký tự', 'MP3 320 kbps'],
          sortOrder: 0,
        }
      : plans.find((p) => p.id === profile?.plan) || plans[0] || DEFAULT_PLANS[0];

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isDemoMode,
        isAdmin,
        isUnlimited,
        plans,
        paymentSettings,
        activePlanConfig,
        signingIn,
        reauthenticating,
        authError,
        authErrorCode,
        signInWithGoogle,
        reauthenticateWithGoogle,
        enterDemoMode,
        exitDemoMode,
        logout,
        refreshProfile,
        refreshCatalog: loadCatalog,
        recordConversionUsage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
