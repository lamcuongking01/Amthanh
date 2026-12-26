import { Mp3Encoder } from '@breezystack/lamejs';

export interface DecodedPcm {
  samples: Int16Array;
  sampleRate: number;
  channels: number;
}

/**
 * Splits arbitrarily long Vietnamese or multilingual text into clean narration chunks
 * respecting paragraph breaks and sentence boundaries so storytelling flows naturally.
 */
export function splitTextIntoChunks(text: string, maxChars = 1600): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = '';
  };

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      if (!current) {
        current = para;
      } else if (current.length + 2 + para.length <= maxChars) {
        current = `${current}\n\n${para}`;
      } else {
        pushCurrent();
        current = para;
      }
      continue;
    }

    const sentences = para.match(/[^.!?。！？;；\n]+[.!?。！？;；]?/g) || [para];
    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (sentence.length > maxChars) {
        pushCurrent();
        const words = sentence.split(/\s+/);
        let piece = '';
        for (const w of words) {
          if (!piece) {
            piece = w;
          } else if (piece.length + 1 + w.length <= maxChars) {
            piece = `${piece} ${w}`;
          } else {
            chunks.push(piece.trim());
            piece = w;
          }
        }
        if (piece.trim()) current = piece.trim();
      } else if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxChars) {
        current = `${current} ${sentence}`;
      } else {
        pushCurrent();
        current = sentence;
      }
    }
  }

  pushCurrent();
  return chunks;
}

/**
 * Splits full text into <= 48,000 char segments for safe Firestore subcollection storage.
 */
export function splitTextForStorage(text: string, maxChars = 48000): string[] {
  const result: string[] = [];
  let offset = 0;
  while (offset < text.length) {
    result.push(text.slice(offset, offset + maxChars));
    offset += maxChars;
  }
  return result.length > 0 ? result : [''];
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts base64 audio directly into a playable Blob without unnecessary re-encoding.
 */
export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const bytes = base64ToBytes(base64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: mimeType || 'audio/wav' });
}

/**
 * Decodes WAV or raw PCM synchronously.
 */
export function decodeWavBase64ToPcm(base64: string, mimeType = 'audio/wav'): DecodedPcm {
  const bytes = base64ToBytes(base64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (
    bytes.byteLength >= 44 &&
    view.getUint8(0) === 0x52 && // R
    view.getUint8(1) === 0x49 && // I
    view.getUint8(2) === 0x46 && // F
    view.getUint8(3) === 0x46    // F
  ) {
    const channels = view.getUint16(22, true) || 1;
    const sampleRate = view.getUint32(24, true) || 24000;
    const bitsPerSample = view.getUint16(34, true) || 16;

    let offset = 12;
    let dataStart = 44;
    let dataSize = bytes.byteLength - 44;
    while (offset + 8 <= bytes.byteLength) {
      const id = String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
      );
      const size = view.getUint32(offset + 4, true);
      if (id === 'data') {
        dataStart = offset + 8;
        dataSize = Math.min(size, bytes.byteLength - dataStart);
        break;
      }
      offset += 8 + size;
    }

    if (bitsPerSample === 16) {
      const sampleCount = Math.floor(dataSize / 2);
      const samples = new Int16Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        samples[i] = view.getInt16(dataStart + i * 2, true);
      }
      return { samples, sampleRate, channels };
    }
  }

  // Fallback for raw L16 PCM
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = view.getInt16(i * 2, true);
  }
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  return {
    samples,
    sampleRate: rateMatch ? parseInt(rateMatch[1], 10) : 24000,
    channels: 1,
  };
}

/**
 * Decodes ANY audio format returned by the server (MP3 from Edge Neural, WAV from Gemini, or PCM)
 * into clean mono Int16 PCM samples using the browser's AudioContext decoder.
 */
export async function decodeAnyAudioBase64ToPcm(
  base64: string,
  mimeType = 'audio/mpeg'
): Promise<DecodedPcm> {
  const isWav = /wav|wave|l16|pcm/i.test(mimeType);
  if (isWav) {
    return decodeWavBase64ToPcm(base64, mimeType);
  }

  const bytes = base64ToBytes(base64);
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Trình duyệt không hỗ trợ giải mã âm thanh.');
  }
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const length = decoded.length;
    const channels = decoded.numberOfChannels || 1;
    const mono = new Int16Array(length);
    for (let i = 0; i < length; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        sum += decoded.getChannelData(c)[i];
      }
      const clamped = Math.max(-1, Math.min(1, sum / channels));
      mono[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return {
      samples: mono,
      sampleRate: decoded.sampleRate,
      channels: 1,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

/**
 * Resamples mono Int16 PCM to a target sample rate (e.g., 44100 Hz) via linear interpolation.
 * Crucial because MPEG-1 Layer III (MP3 192/256/320 kbps) requires 32/44.1/48 kHz; encoding
 * 24 kHz audio at >=192 kbps in lamejs produces invalid/silent frames.
 */
export function resamplePcm(samples: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)];
    const s1 = samples[Math.min(idx + 1, samples.length - 1)];
    out[i] = Math.round(s0 + (s1 - s0) * frac);
  }
  return out;
}

/**
 * Concatenates multiple PCM segments with a natural breathing pause between segments.
 */
export function mergePcmSegments(
  segments: DecodedPcm[],
  pauseMs = 320
): { samples: Int16Array; sampleRate: number; durationSec: number } {
  if (segments.length === 0) {
    return { samples: new Int16Array(0), sampleRate: 44100, durationSec: 0 };
  }

  const targetRate = 44100;
  const normalizedChunks: Int16Array[] = segments.map((seg) => {
    let mono: Int16Array;
    if (seg.channels === 1) {
      mono = seg.samples;
    } else {
      const monoLen = Math.floor(seg.samples.length / seg.channels);
      mono = new Int16Array(monoLen);
      for (let i = 0; i < monoLen; i++) {
        let sum = 0;
        for (let c = 0; c < seg.channels; c++) {
          sum += seg.samples[i * seg.channels + c];
        }
        mono[i] = Math.round(sum / seg.channels);
      }
    }
    return resamplePcm(mono, seg.sampleRate || 24000, targetRate);
  });

  const pauseSamples = Math.round((targetRate * pauseMs) / 1000);
  let totalLen = 0;
  normalizedChunks.forEach((c, idx) => {
    totalLen += c.length;
    if (idx < normalizedChunks.length - 1) totalLen += pauseSamples;
  });

  const merged = new Int16Array(totalLen);
  let cursor = 0;
  normalizedChunks.forEach((c, idx) => {
    merged.set(c, cursor);
    cursor += c.length;
    if (idx < normalizedChunks.length - 1) {
      cursor += pauseSamples;
    }
  });

  return {
    samples: merged,
    sampleRate: targetRate,
    durationSec: merged.length / targetRate,
  };
}

/**
 * Encodes mono Int16 PCM into a valid standard WAV Blob (100% lossless fallback).
 */
export function encodePcmToWavBlob(samples: Int16Array, sampleRate = 44100): Blob {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Encodes mono Int16 PCM samples into a genuine MPEG-1 Layer III (.mp3) Blob
 * at 44.1 kHz (guarantees valid playback for 128/192/256/320 kbps on every device).
 * Falls back cleanly to lossless WAV if encoding produces unexpected empty output.
 */
export function encodePcmToMp3(
  samples: Int16Array,
  sampleRate: number,
  bitrateKbps = 192
): Blob {
  try {
    const safeBitrate = [128, 192, 256, 320].includes(bitrateKbps) ? bitrateKbps : 192;
    const pcm44k = sampleRate === 44100 ? samples : resamplePcm(samples, sampleRate, 44100);
    const encoder = new Mp3Encoder(1, 44100, safeBitrate);
    const blockSize = 1152;
    const mp3Parts: Uint8Array[] = [];

    for (let i = 0; i < pcm44k.length; i += blockSize) {
      const chunk = pcm44k.subarray(i, i + blockSize);
      const encoded = encoder.encodeBuffer(chunk);
      if (encoded.length > 0) {
        mp3Parts.push(new Uint8Array(encoded));
      }
    }

    const flushed = encoder.flush();
    if (flushed.length > 0) {
      mp3Parts.push(new Uint8Array(flushed));
    }

    const blobParts: BlobPart[] = mp3Parts.map((u) => new Uint8Array(u));
    const mp3Blob = new Blob(blobParts, { type: 'audio/mpeg' });
    if (mp3Blob.size > 256) {
      return mp3Blob;
    }
  } catch (err) {
    console.warn('MP3 encoder fallback to WAV:', err);
  }

  return encodePcmToWavBlob(samples, sampleRate);
}

export function makeSafeFileName(title: string, ext = 'mp3'): string {
  const ascii = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s-_]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 64);
  return `${ascii || 'thanh-am-audio'}.${ext}`;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
