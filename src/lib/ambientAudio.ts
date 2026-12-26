import type { AmbientMode } from '../shared/catalog';

/**
 * Pure Web Audio API chill lounge & storytelling ambient sound mixer.
 * Includes bespoke procedural soundscapes:
 * - lily_pad: warm Rhodes cafe lo-fi (Fmaj7 -> Em7 -> Dm7 -> Cmaj7), soft brook trickle & vinyl warmth
 * - long_day: slow dreamy midnight piano ballad (Cmaj9 -> Am7 -> Fmaj7 -> G6) with sparse bell melody
 * - rain / fireplace / lofi: cozy storytelling ambience
 * Zero external MP3 URLs so ambience never breaks or triggers CORS errors.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private timers: number[] = [];
  private currentMode: AmbientMode = 'off';
  private volume = 0.35;

  private ensureContext(): AudioContext {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private clearNodes(): void {
    for (const id of this.timers) {
      window.clearInterval(id);
    }
    this.timers = [];

    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore already stopped nodes
      }
    }
    this.activeNodes = [];
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec = 4, scale = 0.045): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * durationSec;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * scale;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  /**
   * Warm low-passed feedback delay bus giving electric piano & bell notes lush cafe depth.
   */
  private createWarmEchoBus(
    ctx: AudioContext,
    destination: AudioNode,
    delayTime = 0.38,
    feedbackAmt = 0.34,
    cutoffHz = 1800
  ): AudioNode {
    const input = ctx.createGain();
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const delay = ctx.createDelay(1.5);
    const feedback = ctx.createGain();
    const lp = ctx.createBiquadFilter();

    delay.delayTime.value = delayTime;
    feedback.gain.value = feedbackAmt;
    lp.type = 'lowpass';
    lp.frequency.value = cutoffHz;
    dry.gain.value = 0.85;
    wet.gain.value = 0.42;

    input.connect(dry);
    dry.connect(destination);

    input.connect(delay);
    delay.connect(lp);
    lp.connect(feedback);
    feedback.connect(delay);
    lp.connect(wet);
    wet.connect(destination);

    this.activeNodes.push(input, dry, wet, delay, feedback, lp);
    return input;
  }

  /**
   * Triggers a single mellow electric-piano / Rhodes-like voice with soft attack and natural decay.
   */
  private playRhodesNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    durationSec: number,
    peakGain = 0.065,
    bright = 0.18
  ): void {
    const fund = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const overGain = ctx.createGain();
    const env = ctx.createGain();

    fund.type = 'sine';
    fund.frequency.setValueAtTime(freq, startTime);

    // Subtle bell-like second/third harmonic character of Rhodes/Wurlitzer
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, startTime);
    overGain.gain.setValueAtTime(bright * peakGain, startTime);
    overGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.65, durationSec * 0.45));

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.028);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.55, startTime + durationSec * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    fund.connect(env);
    overtone.connect(overGain);
    overGain.connect(env);
    env.connect(dest);

    fund.start(startTime);
    overtone.start(startTime);
    fund.stop(startTime + durationSec + 0.05);
    overtone.stop(startTime + durationSec + 0.05);
  }

  private playSoftBrushHit(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer, time: number, level = 0.08): void {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 3200;
    hp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time, Math.random() * 2, 0.12);
  }

  private playSoftKick(ctx: AudioContext, dest: AudioNode, time: number, level = 0.11): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.12);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.26);
  }

  private startVinylCrackle(ctx: AudioContext, dest: AudioNode, level = 0.03): void {
    const timer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || (this.currentMode !== 'lily_pad' && this.currentMode !== 'long_day')) {
        return;
      }
      if (Math.random() > 0.36) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 1800 + Math.random() * 2600;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(level * (0.4 + Math.random() * 0.6), now + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.02);
    }, 340);
    this.timers.push(timer);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain && this.currentMode !== 'off') {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.65, this.ctx.currentTime, 0.12);
    }
  }

  public setMode(mode: AmbientMode): void {
    if (mode === this.currentMode && mode !== 'off') return;
    this.currentMode = mode;

    if (mode === 'off') {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.18);
      }
      window.setTimeout(() => {
        if (this.currentMode === 'off') this.clearNodes();
      }, 420);
      return;
    }

    const ctx = this.ensureContext();
    this.clearNodes();
    if (!this.masterGain) return;

    if (mode === 'lily_pad') {
      // Inspired by "stream cafe - lily pad": sunny cozy Rhodes lo-fi cafe + gentle brook trickle
      const masterLp = ctx.createBiquadFilter();
      masterLp.type = 'lowpass';
      masterLp.frequency.value = 2100;
      masterLp.connect(this.masterGain);
      this.activeNodes.push(masterLp);

      const echoBus = this.createWarmEchoBus(ctx, masterLp, 0.39, 0.3, 1650);

      // Gentle cafe stream / morning rain bed
      const noiseBuf = this.createPinkNoiseBuffer(ctx, 5, 0.025);
      const streamNoise = ctx.createBufferSource();
      streamNoise.buffer = noiseBuf;
      streamNoise.loop = true;
      const streamFilter = ctx.createBiquadFilter();
      streamFilter.type = 'bandpass';
      streamFilter.frequency.value = 920;
      streamFilter.Q.value = 0.7;
      const streamGain = ctx.createGain();
      streamGain.gain.value = 0.45;
      streamNoise.connect(streamFilter);
      streamFilter.connect(streamGain);
      streamGain.connect(this.masterGain);
      streamNoise.start();
      this.activeNodes.push(streamNoise, streamFilter, streamGain);

      this.startVinylCrackle(ctx, this.masterGain, 0.022);

      // Cozy Fmaj7 -> Em7 -> Dm7 -> Cmaj7 progression at ~74 BPM (3.24s per bar)
      const bars = [
        { chord: [174.61, 220.0, 261.63, 329.63, 392.0], melody: [523.25, 440.0, 392.0, 440.0] }, // Fmaj9
        { chord: [164.81, 196.0, 246.94, 293.66, 392.0], melody: [493.88, 392.0, 329.63, 392.0] }, // Em7
        { chord: [146.83, 174.61, 220.0, 261.63, 329.63], melody: [440.0, 349.23, 329.63, 293.66] }, // Dm9
        { chord: [130.81, 164.81, 196.0, 246.94, 293.66], melody: [392.0, 440.0, 493.88, 392.0] }, // Cmaj9
      ];
      const barDurationSec = 3.24;
      const beatSec = barDurationSec / 4;
      let barIdx = 0;

      const scheduleBar = () => {
        if (!this.ctx || this.currentMode !== 'lily_pad') return;
        const bar = bars[barIdx % bars.length];
        barIdx++;
        const t0 = ctx.currentTime + 0.04;

        // Warm strummed Rhodes chord
        bar.chord.forEach((freq, i) => {
          this.playRhodesNote(ctx, echoBus, freq, t0 + i * 0.042, barDurationSec * 0.96, 0.048, 0.22);
        });

        // Subtle second chord stab on beat 3.5 for relaxed lo-fi bounce
        bar.chord.slice(1, 4).forEach((freq, i) => {
          this.playRhodesNote(ctx, echoBus, freq, t0 + beatSec * 2.5 + i * 0.025, beatSec * 1.35, 0.026, 0.16);
        });

        // Soft top-line pluck melody
        this.playRhodesNote(ctx, echoBus, bar.melody[0], t0 + beatSec * 0.5, 1.05, 0.042, 0.34);
        this.playRhodesNote(ctx, echoBus, bar.melody[1], t0 + beatSec * 1.5, 0.95, 0.036, 0.32);
        if (Math.random() > 0.25) {
          this.playRhodesNote(ctx, echoBus, bar.melody[2], t0 + beatSec * 2.75, 0.9, 0.032, 0.28);
        }
        if (Math.random() > 0.35) {
          this.playRhodesNote(ctx, echoBus, bar.melody[3], t0 + beatSec * 3.5, 0.85, 0.028, 0.3);
        }

        // Gentle muffled lo-fi beat pulse
        this.playSoftKick(ctx, masterLp, t0, 0.09);
        this.playSoftBrushHit(ctx, masterLp, noiseBuf, t0 + beatSec, 0.055);
        this.playSoftKick(ctx, masterLp, t0 + beatSec * 2.25, 0.068);
        this.playSoftBrushHit(ctx, masterLp, noiseBuf, t0 + beatSec * 3, 0.05);
      };

      scheduleBar();
      const timer = window.setInterval(scheduleBar, barDurationSec * 1000);
      this.timers.push(timer);
    } else if (mode === 'long_day') {
      // Inspired by "긴 하루 (Long Day)": slow nostalgic midnight Korean ballad piano & warm pad
      const masterLp = ctx.createBiquadFilter();
      masterLp.type = 'lowpass';
      masterLp.frequency.value = 1750;
      masterLp.connect(this.masterGain);
      this.activeNodes.push(masterLp);

      const echoBus = this.createWarmEchoBus(ctx, masterLp, 0.56, 0.44, 1500);

      // Soft warm ambient string/sine pad slowly breathing underneath
      const padFreqs = [130.81, 196.0, 246.94];
      const padOscs = padFreqs.map((f) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        g.gain.value = 0.032;
        osc.connect(g);
        g.connect(masterLp);
        osc.start();
        this.activeNodes.push(osc, g);
        return osc;
      });

      // Subtle evening room tone
      const breeze = ctx.createBufferSource();
      breeze.buffer = this.createPinkNoiseBuffer(ctx, 5, 0.015);
      breeze.loop = true;
      const bFilter = ctx.createBiquadFilter();
      bFilter.type = 'lowpass';
      bFilter.frequency.value = 600;
      breeze.connect(bFilter);
      bFilter.connect(this.masterGain);
      breeze.start();
      this.activeNodes.push(breeze, bFilter);

      this.startVinylCrackle(ctx, this.masterGain, 0.016);

      // Cmaj9 -> Am9 -> Fmaj7 -> G6add9 (slow reflective 4.6s per bar)
      const bars = [
        {
          pad: [130.81, 196.0, 246.94],
          arp: [130.81, 196.0, 246.94, 293.66, 329.63],
          mel: [
            { at: 0.9, f: 523.25 },
            { at: 2.3, f: 493.88 },
            { at: 3.4, f: 392.0 },
          ],
        },
        {
          pad: [110.0, 164.81, 246.94],
          arp: [110.0, 164.81, 196.0, 246.94, 261.63],
          mel: [
            { at: 0.85, f: 440.0 },
            { at: 2.5, f: 392.0 },
            { at: 3.6, f: 329.63 },
          ],
        },
        {
          pad: [174.61, 220.0, 261.63],
          arp: [174.61, 220.0, 261.63, 329.63, 392.0],
          mel: [
            { at: 0.7, f: 392.0 },
            { at: 2.1, f: 440.0 },
            { at: 3.3, f: 523.25 },
          ],
        },
        {
          pad: [196.0, 246.94, 293.66],
          arp: [196.0, 246.94, 293.66, 329.63, 392.0],
          mel: [
            { at: 0.95, f: 493.88 },
            { at: 2.6, f: 440.0 },
            { at: 3.7, f: 392.0 },
          ],
        },
      ];

      const barDurationSec = 4.6;
      let barIdx = 0;

      const scheduleBalladBar = () => {
        if (!this.ctx || this.currentMode !== 'long_day') return;
        const bar = bars[barIdx % bars.length];
        barIdx++;
        const t0 = ctx.currentTime + 0.05;

        padOscs.forEach((osc, i) => {
          osc.frequency.setTargetAtTime(bar.pad[i], t0, 0.9);
        });

        // Slow rolled midnight piano arpeggio
        bar.arp.forEach((freq, i) => {
          this.playRhodesNote(ctx, echoBus, freq, t0 + i * 0.24, 3.8 - i * 0.22, 0.045, 0.14);
        });

        // Delicate high nostalgic melody notes
        bar.mel.forEach((n) => {
          this.playRhodesNote(ctx, echoBus, n.f, t0 + n.at, 2.1, 0.038, 0.26);
        });
      };

      scheduleBalladBar();
      const timer = window.setInterval(scheduleBalladBar, barDurationSec * 1000);
      this.timers.push(timer);
    } else if (mode === 'rain') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createPinkNoiseBuffer(ctx, 5, 0.045);
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1150;

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 180;

      noise.connect(highpass);
      highpass.connect(filter);
      filter.connect(this.masterGain);
      noise.start();
      this.activeNodes.push(noise, highpass, filter);
    } else if (mode === 'fireplace') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createPinkNoiseBuffer(ctx, 4, 0.045);
      noise.loop = true;

      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 260;

      noise.connect(rumbleFilter);
      rumbleFilter.connect(this.masterGain);
      noise.start();
      this.activeNodes.push(noise, rumbleFilter);

      const timer = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || this.currentMode !== 'fireplace') return;
        if (Math.random() > 0.45) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = 900 + Math.random() * 1400;
        const now = this.ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.08 + Math.random() * 0.08, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.04);
      }, 480);
      this.timers.push(timer);
    } else if (mode === 'lofi') {
      const chords = [
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [196.0, 246.94, 293.66, 392.0], // G6
        [164.81, 196.0, 246.94, 329.63], // Em7
      ];
      let chordIdx = 0;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 680;
      filter.connect(this.masterGain);

      const oscs = [0, 1, 2, 3].map((i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = chords[0][i];
        g.gain.value = 0.08;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        this.activeNodes.push(osc, g);
        return osc;
      });
      this.activeNodes.push(filter);

      const timer = window.setInterval(() => {
        if (!this.ctx || this.currentMode !== 'lofi') return;
        chordIdx = (chordIdx + 1) % chords.length;
        const nextChord = chords[chordIdx];
        oscs.forEach((osc, i) => {
          osc.frequency.setTargetAtTime(nextChord[i], this.ctx!.currentTime, 0.8);
        });
      }, 4500);
      this.timers.push(timer);
    }

    this.masterGain.gain.setTargetAtTime(this.volume * 0.65, ctx.currentTime, 0.25);
  }
}

export const ambientAudio = new AmbientAudioEngine();
