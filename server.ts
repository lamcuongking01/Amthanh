import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { fileURLToPath } from 'url';
import { VOICE_OPTIONS, EMOTION_OPTIONS, LANGUAGE_OPTIONS } from './src/shared/catalog.ts';
import { syncRootStaticFiles } from './scripts/syncStatic.mjs';
import { syncRootStaticFiles } from './scripts/syncStatic.mjs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read Firebase project ID for ID token verification (public metadata only, no secrets)
let firebaseProjectId = '';
try {
  const fbConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(fbConfigPath)) {
    const raw = JSON.parse(fs.readFileSync(fbConfigPath, 'utf-8'));
    firebaseProjectId = String(raw.projectId || '');
  }
} catch {
  firebaseProjectId = '';
}

// Dedicated module-scope audio client (v1beta required for gemini-3.8-flash-lite-tts)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Cache Google public X.509 certificates for verifying Firebase ID tokens
interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache = { certs: {}, expiresAt: 0 };

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache.expiresAt > now && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Không thể tải chứng chỉ xác thực Google.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Math.max(60, Math.min(3600, parseInt(match[1], 10))) : 300;
  certCache = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Token không hợp lệ.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Thuật toán token không được hỗ trợ.');
  }

  let certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Không tìm thấy chứng chỉ ký cho token.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const validSig = verifier.verify(certPem, base64UrlDecode(signatureB64));
  if (!validSig) {
    throw new Error('Chữ ký token không hợp lệ.');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < nowSec) {
    throw new Error('Phiên đăng nhập đã hết hạn.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) {
    throw new Error('Thời gian phát hành token không hợp lệ.');
  }
  if (firebaseProjectId) {
    if (payload.aud !== firebaseProjectId) {
      throw new Error('Token không thuộc ứng dụng này.');
    }
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
      throw new Error('Nguồn phát hành token không hợp lệ.');
    }
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Thiếu định danh người dùng.');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || ''),
    emailVerified: Boolean(payload.email_verified),
  };
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập bằng Google để sử dụng tính năng này.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Thiếu mã xác thực.' });
    return;
  }
  try {
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Xác thực thất bại.';
    res.status(401).json({ error: msg });
  }
}

function describeSpeed(speed: number): string {
  if (speed <= 0.78) return 'Speak noticeably slowly and deliberately with relaxed pauses between phrases.';
  if (speed <= 0.9) return 'Speak at a gently slow, unhurried storytelling pace.';
  if (speed <= 1.08) return 'Speak at a natural, comfortable conversational speed.';
  if (speed <= 1.25) return 'Speak at a slightly brisk, energetic pace while staying crystal clear.';
  return 'Speak at a brisk, fast pace with crisp articulation and minimal hesitation.';
}

function buildStylePrompt(
  voiceId: string,
  emotionId: string,
  languageCode: string,
  speed: number
): { geminiVoice: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr'; style: string; lang: string } {
  const voice = VOICE_OPTIONS.find((v) => v.id === voiceId) || VOICE_OPTIONS[0];
  const emotion = EMOTION_OPTIONS.find((e) => e.id === emotionId) || EMOTION_OPTIONS[0];
  const lang = LANGUAGE_OPTIONS.find((l) => l.code === languageCode) || LANGUAGE_OPTIONS[0];

  const isVietnamese = lang.code === 'vi-VN';
  const regionPart = isVietnamese
    ? voice.accentInstruction
    : `Speak fluently in ${lang.nativeLabel} (${lang.label}) as a natural ${voice.genderLabel === 'Nam' ? 'male' : 'female'} storyteller with native-sounding pronunciation.`;

  const style = [
    regionPart,
    `Emotional delivery: ${emotion.prompt}.`,
    describeSpeed(speed),
    'Maintain consistent timbre, studio-clean vocal clarity, and natural breathing suitable for an audiobook.',
  ].join(' ');

  return {
    geminiVoice: voice.geminiVoice,
    style,
    lang: lang.code,
  };
}

const EDGE_MULTILINGUAL_VOICES: Record<string, { male: string; female: string }> = {
  'vi-VN': { male: 'vi-VN-NamMinhNeural', female: 'vi-VN-HoaiMyNeural' },
  'en-US': { male: 'en-US-GuyNeural', female: 'en-US-AriaNeural' },
  'ja-JP': { male: 'ja-JP-KeitaNeural', female: 'ja-JP-NanamiNeural' },
  'ko-KR': { male: 'ko-KR-InJoonNeural', female: 'ko-KR-SunHiNeural' },
  'zh-CN': { male: 'zh-CN-YunxiNeural', female: 'zh-CN-XiaoxiaoNeural' },
  'fr-FR': { male: 'fr-FR-HenriNeural', female: 'fr-FR-DeniseNeural' },
  'es-ES': { male: 'es-ES-AlvaroNeural', female: 'es-ES-ElviraNeural' },
  'de-DE': { male: 'de-DE-ConradNeural', female: 'de-DE-KatjaNeural' },
  'th-TH': { male: 'th-TH-NiwatNeural', female: 'th-TH-PremwadeeNeural' },
};

const EMOTION_PROSODY: Record<string, { pitchHz: number; ratePct: number }> = {
  natural: { pitchHz: 0, ratePct: 0 },
  warm: { pitchHz: -3, ratePct: -4 },
  calm_night: { pitchHz: -6, ratePct: -12 },
  cheerful: { pitchHz: 8, ratePct: 8 },
  dramatic: { pitchHz: -4, ratePct: -6 },
  sad: { pitchHz: -8, ratePct: -14 },
  inspiring: { pitchHz: 4, ratePct: 4 },
  news: { pitchHz: 0, ratePct: 2 },
};

async function generateWithEdgeNeural(
  text: string,
  voiceId: string,
  emotionId: string,
  languageCode: string,
  speed: number
): Promise<{ audioBase64: string; mimeType: string; providerUsed: 'edge' }> {
  const voice = VOICE_OPTIONS.find((v) => v.id === voiceId) || VOICE_OPTIONS[0];
  const langMap = EDGE_MULTILINGUAL_VOICES[languageCode] || EDGE_MULTILINGUAL_VOICES['vi-VN'];
  const edgeVoiceName =
    languageCode === 'vi-VN'
      ? voice.edgeVoiceVi
      : voice.genderLabel === 'Nam'
      ? langMap.male
      : langMap.female;

  const emotionMod = EMOTION_PROSODY[emotionId] || EMOTION_PROSODY.natural;
  const totalPitchHz = Math.max(-35, Math.min(35, voice.edgePitchOffsetHz + emotionMod.pitchHz));
  const speedPct = Math.round((speed - 1.0) * 100);
  const totalRatePct = Math.max(-45, Math.min(60, speedPct + voice.edgeRateOffsetPct + emotionMod.ratePct));

  const pitchStr = `${totalPitchHz >= 0 ? '+' : ''}${totalPitchHz}Hz`;
  const rateStr = `${totalRatePct >= 0 ? '+' : ''}${totalRatePct}%`;

  const edgeText = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 10000, synthesisTimeoutMs: 30000 });
    try {
      await tts.setMetadata(edgeVoiceName, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(edgeText, {
        pitch: attempt === 0 ? pitchStr : '+0Hz',
        rate: attempt === 0 ? rateStr : '+0%',
        volume: '+0%',
      });

      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        audioStream.on('data', (chunk: Buffer | Uint8Array) => {
          chunks.push(Buffer.from(chunk));
        });
        audioStream.on('end', () => resolve());
        audioStream.on('error', (err) => reject(err));
      });

      const fullBuffer = Buffer.concat(chunks);
      if (fullBuffer.byteLength < 256) {
        throw new Error('Edge Neural trả về dữ liệu âm thanh trống.');
      }

      return {
        audioBase64: fullBuffer.toString('base64'),
        mimeType: 'audio/mpeg',
        providerUsed: 'edge',
      };
    } catch (err) {
      lastErr = err;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore socket close cleanup error
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Edge Neural tạm thời không phản hồi.');
}

function wrapRawPcmToWavBuffer(pcmBuffer: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.byteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.byteLength, 40);
  return Buffer.concat([header, pcmBuffer]);
}

const GOOGLE_TTS_LANG_MAP: Record<string, string> = {
  'vi-VN': 'vi',
  'en-US': 'en',
  'ja-JP': 'ja',
  'ko-KR': 'ko',
  'zh-CN': 'zh-CN',
  'fr-FR': 'fr',
  'es-ES': 'es',
  'de-DE': 'de',
  'th-TH': 'th',
};

function splitTextForGoogleTts(text: string, maxChars = 175): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const clauses = normalized.match(/[^.!?,;:\n。！？；，]+[.!?,;:\n。！？；，]?/g) || [normalized];
  const out: string[] = [];
  let buf = '';

  const flush = () => {
    const t = buf.trim();
    if (t) out.push(t);
    buf = '';
  };

  for (const raw of clauses) {
    const part = raw.trim();
    if (!part) continue;
    if (part.length > maxChars) {
      flush();
      const words = part.split(/\s+/);
      let piece = '';
      for (const w of words) {
        if (!piece) {
          piece = w;
        } else if (piece.length + 1 + w.length <= maxChars) {
          piece += ` ${w}`;
        } else {
          out.push(piece);
          piece = w;
        }
      }
      if (piece) buf = piece;
    } else if (!buf) {
      buf = part;
    } else if (buf.length + 1 + part.length <= maxChars) {
      buf += ` ${part}`;
    } else {
      flush();
      buf = part;
    }
  }
  flush();
  return out;
}

async function generateWithGoogleTts(
  text: string,
  languageCode: string
): Promise<{ audioBase64: string; mimeType: string; providerUsed: 'google' }> {
  const tl = GOOGLE_TTS_LANG_MAP[languageCode] || 'vi';
  const segments = splitTextForGoogleTts(text, 175);
  if (segments.length === 0) {
    throw new Error('Nội dung văn bản trống.');
  }

  const buffers: Buffer[] = [];
  for (const seg of segments) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob` +
      `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(seg)}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://translate.google.com/',
      },
    });
    if (!resp.ok) {
      throw new Error(`Google TTS tạm thời từ chối (${resp.status}).`);
    }
    const arr = Buffer.from(await resp.arrayBuffer());
    if (arr.byteLength < 128) {
      throw new Error('Google TTS trả về dữ liệu âm thanh trống.');
    }
    buffers.push(arr);
  }

  return {
    audioBase64: Buffer.concat(buffers).toString('base64'),
    mimeType: 'audio/mpeg',
    providerUsed: 'google',
  };
}

async function generateWithGemini(
  text: string,
  voiceId: string,
  emotionId: string,
  languageCode: string,
  speed: number
): Promise<{ audioBase64: string; mimeType: string; providerUsed: 'gemini' }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
  }

  const { geminiVoice, style } = buildStylePrompt(voiceId, emotionId, languageCode, speed);
  const directedPrompt = `Read the following text aloud following this voice direction: ${style}\n\n${text}`;

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await audioAi.models.generateContent({
        model: 'gemini-2.5-flash-preview-tts',
        contents: [{ parts: [{ text: directedPrompt }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: geminiVoice },
            },
          },
        },
      });

      const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inline?.data || inline.data.length < 256) {
        throw new Error('Gemini TTS không trả về dữ liệu âm thanh.');
      }

      const mime = inline.mimeType || 'audio/L16;codec=pcm;rate=24000';
      if (/l16|pcm/i.test(mime)) {
        const rateMatch = mime.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
        const wavBuffer = wrapRawPcmToWavBuffer(Buffer.from(inline.data, 'base64'), sampleRate, 1);
        return {
          audioBase64: wavBuffer.toString('base64'),
          mimeType: 'audio/wav',
          providerUsed: 'gemini',
        };
      }

      return {
        audioBase64: inline.data,
        mimeType: mime,
        providerUsed: 'gemini',
      };
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const retryable = /500|503|timeout|unavailable/i.test(errMsg);
      if (!retryable || attempt === 1) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Lỗi khi tạo giọng đọc bằng Gemini.');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, engines: ['gemini', 'edge', 'google'] });
  });

  app.post('/api/tts/generate', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const body = req.body as {
        text?: unknown;
        voiceId?: unknown;
        emotionId?: unknown;
        language?: unknown;
        speed?: unknown;
        provider?: unknown;
      };

      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({ error: 'Nội dung văn bản không được để trống.' });
        return;
      }
      if (rawText.length > 6000) {
        res.status(400).json({
          error: 'Mỗi đoạn xử lý tối đa 6.000 ký tự. Ứng dụng sẽ tự động chia nhỏ văn bản dài.',
        });
        return;
      }

      const voiceId = typeof body.voiceId === 'string' ? body.voiceId : 'nam-bac';
      const emotionId = typeof body.emotionId === 'string' ? body.emotionId : 'natural';
      const language = typeof body.language === 'string' ? body.language : 'vi-VN';
      const parsedSpeed = typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : 1.0;
      const speed = Math.min(1.5, Math.max(0.7, parsedSpeed));
      const requestedProvider =
        body.provider === 'gemini' || body.provider === 'edge' ? body.provider : 'auto';

      if (requestedProvider === 'edge') {
        try {
          const edgeRes = await generateWithEdgeNeural(rawText, voiceId, emotionId, language, speed);
          res.json({ ...edgeRes, fallbackNote: '' });
          return;
        } catch (edgeErr) {
          console.warn('Edge Neural failed, falling back to Google TTS MP3:', edgeErr);
          const googleRes = await generateWithGoogleTts(rawText, language);
          res.json({
            ...googleRes,
            fallbackNote: 'Edge Neural đang gián đoạn — đã tự động chuyển sang Google MP3.',
          });
          return;
        }
      }

      if (requestedProvider === 'gemini') {
        try {
          const geminiRes = await generateWithGemini(rawText, voiceId, emotionId, language, speed);
          res.json({ ...geminiRes, fallbackNote: '' });
          return;
        } catch (gemErr) {
          console.warn('Gemini TTS failed, falling back to Google TTS MP3:', gemErr);
          const googleRes = await generateWithGoogleTts(rawText, language);
          res.json({
            ...googleRes,
            fallbackNote: 'Gemini AI tạm giới hạn lượt — đã tự động chuyển sang Google MP3.',
          });
          return;
        }
      }

      // Auto mode: Gemini 2.5 Flash TTS -> Edge Neural -> Google TTS MP3 (100% reliable, unlimited)
      let geminiError = '';
      try {
        const geminiRes = await generateWithGemini(rawText, voiceId, emotionId, language, speed);
        res.json({ ...geminiRes, fallbackNote: '' });
        return;
      } catch (err) {
        geminiError = err instanceof Error ? err.message : String(err);
        console.warn('Gemini TTS failed, falling back to Edge/Google:', geminiError);
      }

      let edgeError = '';
      try {
        const edgeRes = await generateWithEdgeNeural(rawText, voiceId, emotionId, language, speed);
        res.json({
          ...edgeRes,
          fallbackNote: 'Đã tự động chuyển sang giọng Edge Neural.',
        });
        return;
      } catch (edgeErr) {
        edgeError = edgeErr instanceof Error ? edgeErr.message : String(edgeErr);
        console.warn('Edge Neural failed, falling back to Google TTS MP3:', edgeError);
      }

      try {
        const googleRes = await generateWithGoogleTts(rawText, language);
        res.json({
          ...googleRes,
          fallbackNote: 'Đã tự động chuyển sang nguồn Google MP3 ổn định.',
        });
        return;
      } catch (googleErr) {
        const googleMsg = googleErr instanceof Error ? googleErr.message : String(googleErr);
        console.error('All TTS engines failed:', { geminiError, edgeError, googleMsg });
        res.status(502).json({
          error: `Không thể tạo âm thanh. Google MP3: ${googleMsg}`,
          suggestBrowserFallback: true,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi máy chủ khi tổng hợp âm thanh.';
      const status = /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)
        ? 403
        : /RESOURCE_EXHAUSTED|429/i.test(msg)
        ? 429
        : 500;
      res.status(status).json({ error: msg, suggestBrowserFallback: true });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const templatePath = fs.existsSync(path.resolve(__dirname, 'app.html'))
          ? path.resolve(__dirname, 'app.html')
          : path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(templatePath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  try {
    const syncResult = syncRootStaticFiles(__dirname);
    if (syncResult.synced.length > 0) {
      console.log(`Synced root static bundle files: ${syncResult.synced.join(', ')}`);
    }
  } catch (syncErr) {
    console.warn('Could not auto-sync root static files:', syncErr);
  }

  try {
    const syncResult = syncRootStaticFiles(__dirname);
    if (syncResult.synced.length > 0) {
      console.log(`Synced root static bundle files: ${syncResult.synced.join(', ')}`);
    }
  } catch (syncErr) {
    console.warn('Could not auto-sync root static files:', syncErr);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Thanh Am server listening on http://localhost:${PORT}`);
  });
}

startServer();
