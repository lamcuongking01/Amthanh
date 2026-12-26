import type { Timestamp } from 'firebase/firestore';

export type PlanTier = 'free' | 'plus' | 'pro' | 'unlimited';
export type UserRole = 'user' | 'admin';
export type OrderStatus = 'pending' | 'approved' | 'rejected';
export type CoverKey = 'night' | 'mic' | 'tea' | 'slate';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  plan: PlanTier;
  role: UserRole;
  unlimitedOverride: boolean;
  disabled: boolean;
  totalConversions: number;
  totalWords: number;
  dailyCount: number;
  dailyDate: string;
  balanceVnd?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ConversionRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  title: string;
  scriptPreview: string;
  fullTextLength: number;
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
  fileSizeBytes: number;
  isEncrypted?: boolean;
  codeHash?: string;
  createdAt: Timestamp | null;
}

export interface PlaylistRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  coverKey: CoverKey;
  trackCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PlaylistTrackRecord {
  id: string;
  ownerId: string;
  conversionId: string;
  title: string;
  voiceLabel: string;
  emotion: string;
  durationSec: number;
  wordCount: number;
  order: number;
  addedAt: Timestamp | null;
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  userId: string;
  userEmail: string;
  userName: string;
  orderType?: 'plan' | 'topup';
  paymentMethod?: 'bank' | 'card';
  cardProvider?: string;
  cardSerial?: string;
  cardCode?: string;
  planId: 'plus' | 'pro' | 'unlimited' | 'topup';
  planName: string;
  amountVnd: number;
  status: OrderStatus;
  note: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PaymentSettings {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  instructions: string;
  supportZalo?: string;
  updatedAt?: Timestamp | null;
}

export interface PlayerTrack {
  id: string;
  title: string;
  voiceId?: string;
  voiceLabel: string;
  emotionId?: string;
  emotionLabel: string;
  language?: string;
  durationSec: number;
  bitrate: number;
  audioUrl: string;
  fileName: string;
  speed?: number;
  sourceText?: string;
  providerUsed?: 'gemini' | 'edge' | 'google' | 'browser';
}

export type ActiveTab = 'studio' | 'history' | 'playlists' | 'plans' | 'admin';
