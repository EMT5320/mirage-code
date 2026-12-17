/**
 * Tasteful, gentle Web Audio API procedural BGM & SE synthesizer fallback.
 * All voices route through a soft DynamicsCompressorNode so nothing clips.
 */

const SCHEDULE_AHEAD_SEC = 0.18;
const LOOKAHEAD_MS = 45;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// MIDI note constants for readable, accurate musical phrases
const N = {
  C2: 36, D2: 38, Eb2: 39, E2: 40, F2: 41, Fs2: 42, G2: 43, Gs2: 44, A2: 45, Bb2: 46, B2: 47,
  C3: 48, Cs3: 49, D3: 50, Eb3: 51, E3: 52, F3: 53, Fs3: 54, G3: 55, Gs3: 56, A3: 57, Bb3: 58, B3: 59,
  C4: 60, Cs4: 61, D4: 62, Eb4: 63, E4: 64, F4: 65, Fs4: 66, G4: 67, Gs4: 68, A4: 69, Bb4: 70, B4: 71,
  C5: 72, Cs5: 73, D5: 74, Eb5: 75, E5: 76, F5: 77, Fs5: 78, G5: 79, Gs5: 80, A5: 81, Bb5: 82, B5: 83,
  C6: 84, Cs6: 85, D6: 86, Eb6: 87, E6: 88, F6: 89, Fs6: 90, G6: 91, A6: 93, Bb6: 94, B6: 95,
  C7: 96,
} as const;

interface BgmTrackState {
  id: string;
  gain: GainNode;
  timer: number;
  step: number;
  nextNoteTime: number;
  stopped: boolean;
}

interface LoopSeHandle {
  timer: number;
  active: boolean;
}

interface SynthStepHelpers {
  epiano: (midi: number, time: number, dur: number, vel: number, cutoff?: number) => void;
  chord: (midis: number[], time: number, dur: number, vel: number, strum?: number, cutoff?: number) => void;
  pluck: (midi: number, time: number, dur: number, vel: number, brightness?: number) => void;
  bell: (midi: number, time: number, dur: number, vel: number) => void;
  bass: (midi: number, time: number, dur: number, vel: number, cutoff?: number) => void;
  hat: (time: number, dur: number, vel: number, hp?: number) => void;
  kick: (time: number, vel: number) => void;
  rim: (time: number, vel: number) => void;
}

interface BgmTrackDef {
  bpm: number;
  stepsPerBeat: number; // 2 = 8th notes, 4 = 16th notes
  totalSteps: number;
  scheduleStep: (step: number, time: number, stepDur: number, h: SynthStepHelpers) => void;
}

// 1. bgm_title: Uplifting breezy sea-breeze F major-9th piano + shimmering arp (~104 BPM)
const TITLE_CHORDS: number[][] = [
  [N.F3, N.A3, N.C4, N.E4, N.G4], // Fmaj9
  [N.D3, N.F3, N.A3, N.C4, N.E4], // Dm9
  [N.Bb3, N.D4, N.F4, N.A4],      // Bbmaj7
  [N.C3, N.G3, N.Bb3, N.D4, N.F4],// C11sus
  [N.F3, N.A3, N.C4, N.E4, N.G4], // Fmaj9
  [N.A3, N.C4, N.E4, N.G4],       // Am7
  [N.G3, N.Bb3, N.D4, N.F4, N.A4],// Gm9
  [N.C3, N.E3, N.Bb3, N.D4, N.G4],// C9
];
const TITLE_BASS = [N.F2, N.D2, N.Bb2, N.C3, N.F2, N.A2, N.G2, N.C3];
const TITLE_MELODY: (number | null)[] = [
  // bar 0 (Fmaj9)
  N.A4, null, N.C5, null, N.E5, null, N.G5, null,
  // bar 1 (Dm9)
  N.F5, null, N.E5, N.C5, N.A4, null, null, null,
  // bar 2 (Bbmaj7)
  N.D5, null, N.F5, null, N.A5, null, N.G5, N.F5,
  // bar 3 (C11sus)
  N.G5, null, null, N.F5, N.E5, null, N.D5, null,
  // bar 4 (Fmaj9)
  N.C5, null, N.E5, null, N.G5, null, N.A5, null,
  // bar 5 (Am7)
  N.G5, null, N.E5, null, N.C5, null, N.D5, N.E5,
  // bar 6 (Gm9)
  N.F5, null, N.A5, null, N.G5, null, N.F5, N.D5,
  // bar 7 (C9)
  N.E5, null, N.D5, null, N.C5, null, null, null,
];

const BGM_TITLE: BgmTrackDef = {
  bpm: 104,
  stepsPerBeat: 2,
  totalSteps: 64,
  scheduleStep(step, time, stepDur, h) {
    const bar = Math.floor(step / 8);
    const beat8 = step % 8;
    const ch = TITLE_CHORDS[bar];

    if (beat8 === 0) {
      h.chord(ch, time, stepDur * 7.6, 0.16, 0.035, 2200);
      h.bass(TITLE_BASS[bar], time, stepDur * 7.2, 0.22, 360);
    } else if (beat8 === 4) {
      h.bass(TITLE_BASS[bar] + 12, time, stepDur * 3.2, 0.1, 420);
    }

    // Gentle shimmering sea-breeze arpeggio
    const arpIdx = [0, 1, 2, 3, 2, 1, 3, 2][beat8] % ch.length;
    if (beat8 % 2 === 1) {
      h.bell(ch[arpIdx] + 12, time, stepDur * 1.9, 0.075);
    }

    const mel = TITLE_MELODY[step];
    if (mel !== null) {
      h.epiano(mel, time, stepDur * 2.4, 0.17, 2900);
    }

    // Ultra-soft sunlit shaker
    if (beat8 === 2 || beat8 === 6) {
      h.hat(time, 0.045, 0.024, 7800);
    }
  },
};

// 2. bgm_daily: Cheerful bouncy galgame pop-electro (~118 BPM, C major)
const DAILY_CHORDS: number[][] = [
  [N.C4, N.E4, N.G4, N.B4], // Cmaj7
  [N.B3, N.D4, N.G4],       // G/B
  [N.A3, N.C4, N.E4, N.G4], // Am7
  [N.G3, N.B3, N.E4],       // Em/G
  [N.F3, N.A3, N.C4, N.E4], // Fmaj7
  [N.E3, N.G3, N.C4, N.E4], // C/E
  [N.D3, N.F3, N.A3, N.C4], // Dm7
  [N.G3, N.B3, N.D4, N.F4], // G7
];
const DAILY_BASS = [N.C3, N.B2, N.A2, N.G2, N.F2, N.E2, N.D2, N.G2];
const DAILY_MELODY: (number | null)[] = [
  N.E5, null, N.G5, N.A5, N.G5, null, N.E5, null,
  N.D5, null, N.G5, null, N.B5, null, N.A5, N.G5,
  N.E5, null, N.C5, N.D5, N.E5, null, N.G5, null,
  N.D5, null, null, null, null, null, N.E5, N.D5,
  N.C5, null, N.A4, N.C5, N.E5, null, N.G5, null,
  N.E5, null, N.C5, null, N.G5, null, N.E5, null,
  N.F5, null, N.E5, N.D5, N.C5, null, N.D5, null,
  N.B4, null, N.D5, null, N.G5, null, null, null,
];

const BGM_DAILY: BgmTrackDef = {
  bpm: 118,
  stepsPerBeat: 2,
  totalSteps: 64,
  scheduleStep(step, time, stepDur, h) {
    const bar = Math.floor(step / 8);
    const b = step % 8;
    const ch = DAILY_CHORDS[bar];

    // Bouncy electric-piano chord pulse
    if (b === 0 || b === 3 || b === 6) {
      h.chord(ch, time, stepDur * 1.4, b === 0 ? 0.14 : 0.1, 0.012, 2600);
    }

    // Walking bouncy bass
    if (b === 0 || b === 4) {
      h.bass(DAILY_BASS[bar] + (b === 4 ? 7 : 0), time, stepDur * 1.6, 0.21, 520);
    } else if (b === 6) {
      h.bass(DAILY_BASS[bar] + 12, time, stepDur * 0.9, 0.12, 580);
    }

    const mel = DAILY_MELODY[step];
    if (mel !== null) {
      h.pluck(mel, time, stepDur * 1.5, 0.17, 3600);
      if (b === 0 || b === 4) {
        h.bell(mel + 12, time, stepDur * 0.9, 0.045);
      }
    }

    // Light pop beat
    if (b === 0 || b === 4) h.kick(time, 0.16);
    if (b === 2 || b === 6) h.rim(time, 0.08);
    if (b % 2 === 1) h.hat(time, 0.032, 0.03, 8200);
  },
};

// 3. bgm_stealth: Sleek cool D minor-9th spy groove (~112 BPM)
const STEALTH_CHORDS: number[][] = [
  [N.D3, N.F3, N.A3, N.C4, N.E4],  // Dm9
  [N.D3, N.F3, N.A3, N.C4, N.E4],  // Dm9
  [N.Bb3, N.D4, N.F4, N.A4],       // Bbmaj7
  [N.A3, N.Cs4, N.E4, N.G4],       // A7
  [N.D3, N.F3, N.A3, N.C4, N.E4],  // Dm9
  [N.G3, N.Bb3, N.D4, N.F4, N.A4], // Gm9
  [N.E3, N.G3, N.Bb3, N.D4],       // Em7b5
  [N.A3, N.D4, N.E4, N.G4],        // A7sus4
];
const STEALTH_BASS_ROOTS = [N.D2, N.D2, N.Bb2, N.A2, N.D2, N.G2, N.E2, N.A2];

const BGM_STEALTH: BgmTrackDef = {
  bpm: 112,
  stepsPerBeat: 4, // 16th-note groove
  totalSteps: 128,
  scheduleStep(step, time, stepDur, h) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const ch = STEALTH_CHORDS[bar];
    const root = STEALTH_BASS_ROOTS[bar];

    // Sleek syncopated muted bassline
    const bassOffsets: Record<number, number> = {
      0: 0,
      3: 0,
      6: 7,
      8: 10,
      10: 7,
      12: 5,
      14: 3,
    };
    if (s in bassOffsets) {
      const midi = root + bassOffsets[s];
      h.bass(midi, time, stepDur * (s === 0 ? 2.4 : 1.3), s === 0 ? 0.28 : 0.2, 460);
    }

    // Cool off-beat Rhodes stabs
    if (s === 2 || s === 11) {
      h.chord(ch, time, stepDur * 2.2, s === 2 ? 0.13 : 0.095, 0.014, 1750);
    }

    // Sparse sleek glassy spy ping / motif
    if (bar % 2 === 0 && s === 12) {
      h.bell(ch[ch.length - 1] + 12, time, stepDur * 5, 0.075);
    }
    if (bar === 1 && (s === 4 || s === 7 || s === 10)) {
      const note = s === 4 ? N.A4 : s === 7 ? N.F4 : N.E4;
      h.pluck(note, time, stepDur * 1.8, 0.12, 1900);
    }
    if (bar === 3 && (s === 4 || s === 8)) {
      h.pluck(s === 4 ? N.G5 : N.E5, time, stepDur * 2.2, 0.1, 2100);
    }
    if (bar === 5 && (s === 4 || s === 7 || s === 10)) {
      const note = s === 4 ? N.D5 : s === 7 ? N.Bb4 : N.A4;
      h.pluck(note, time, stepDur * 1.8, 0.12, 1900);
    }
    if (bar === 7 && s === 8) {
      h.epiano(N.Cs5, time, stepDur * 6, 0.11, 1800);
    }

    // Crisp soft brushed percussion
    if (s === 0 || s === 10) h.kick(time, 0.2);
    if (s === 4 || s === 12) h.rim(time, 0.09);
    if (s % 2 === 0) {
      h.hat(time, 0.025, s % 4 === 2 ? 0.042 : 0.02, 7200);
    }
  },
};

// 4. bgm_comedy: Playful quirky pizzicato rom-com motif (~132 BPM, G major)
const COMEDY_CHORDS: number[][] = [
  [N.G3, N.B3, N.D4],       // G
  [N.E3, N.Gs3, N.B3, N.D4],// E7
  [N.A3, N.C4, N.E4],       // Am
  [N.D3, N.Fs3, N.A3, N.C4],// D7
  [N.G3, N.B3, N.D4],       // G
  [N.B3, N.Eb4, N.Fs4, N.A4],// B7
  [N.E3, N.G3, N.B3],        // Em
  [N.D3, N.Fs3, N.A3, N.C4], // D7
];

const COMEDY_BASS = [N.G2, N.E2, N.A2, N.D2, N.G2, N.B2, N.E2, N.D2];
const COMEDY_MELODY: (number | null)[] = [
  N.B4, N.D5, N.G5, null, N.E5, N.D5, N.B4, null,
  N.E5, null, N.D5, N.B4, N.Gs4, null, N.B4, null,
  N.C5, N.E5, N.A5, null, N.G5, N.E5, N.C5, null,
  N.D5, null, N.Fs5, null, N.A5, null, N.G5, N.Fs5,
  N.G5, null, N.D5, N.B4, N.G4, null, N.B4, N.D5,
  N.Fs5, null, N.Eb5, N.B4, N.Fs5, null, N.A5, null,
  N.G5, N.Fs5, N.E5, null, N.B4, null, N.E5, null,
  N.D5, N.C5, N.B4, N.A4, N.G4, null, null, null,
];

const BGM_COMEDY: BgmTrackDef = {
  bpm: 132,
  stepsPerBeat: 2,
  totalSteps: 64,
  scheduleStep(step, time, stepDur, h) {
    const bar = Math.floor(step / 8);
    const b = step % 8;
    const ch = COMEDY_CHORDS[bar];

    // Cheeky um-pah staccato pizzicato
    if (b === 0 || b === 4) {
      h.bass(COMEDY_BASS[bar] + (b === 4 ? 7 : 0), time, stepDur * 0.75, 0.23, 620);
    } else if (b === 2 || b === 6) {
      for (const m of ch) {
        h.pluck(m, time, stepDur * 0.6, 0.085, 2500);
      }
    }

    const mel = COMEDY_MELODY[step];
    if (mel !== null) {
      h.pluck(mel, time, stepDur * 0.72, 0.18, 4200);
    }

    if (b === 0 || b === 4) h.kick(time, 0.11);
    if (b === 2 || b === 6) h.rim(time, 0.095);
    if (b === 7 && bar % 2 === 1) h.hat(time, 0.03, 0.04, 8600);
  },
};

const BGM_TRACKS: Record<string, BgmTrackDef> = {
  bgm_title: BGM_TITLE,
  bgm_daily: BGM_DAILY,
  bgm_stealth: BGM_STEALTH,
  bgm_comedy: BGM_COMEDY,
};

const LOOP_SE_INTERVALS_MS: Record<string, number> = {
  se_heartbeat: 920,
  se_alarm: 1350,
  se_phone_vibe: 1150,
  se_parfait_alarm: 2300,
};

export class SoundSynth {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private seBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private masterLevel = 0.85;
  private bgmLevel = 0.55;
  private seLevel = 0.75;
  private muted = false;

  private currentBgm: BgmTrackState | null = null;
  private loopingSe = new Map<string, LoopSeHandle>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 14;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.18;

    const master = ctx.createGain();
    const bgm = ctx.createGain();
    const se = ctx.createGain();

    bgm.connect(master);
    se.connect(master);
    master.connect(compressor);
    compressor.connect(ctx.destination);

    this.ctx = ctx;
    this.compressor = compressor;
    this.masterGain = master;
    this.bgmBus = bgm;
    this.seBus = se;
    this.applyGains();
    return ctx;
  }

  public getContext(): AudioContext | null {
    return this.ensureContext();
  }

  public getBgmBus(): GainNode | null {
    this.ensureContext();
    return this.bgmBus;
  }

  public getSeBus(): GainNode | null {
    this.ensureContext();
    return this.seBus;
  }

  public getMasterGain(): GainNode | null {
    this.ensureContext();
    return this.masterGain;
  }

  public unlock(): AudioContext | null {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  }

  public isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public setVolumes(opts: {
    master?: number;
    bgm?: number;
    se?: number;
    muted?: boolean;
  }): void {
    if (opts.master !== undefined) this.masterLevel = opts.master;
    if (opts.bgm !== undefined) this.bgmLevel = opts.bgm;
    if (opts.se !== undefined) this.seLevel = opts.se;
    if (opts.muted !== undefined) this.muted = opts.muted;
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.bgmBus || !this.seBus || !this.compressor) {
      return;
    }
    const now = this.ctx.currentTime;
    const m = this.muted ? 0 : this.masterLevel;
    this.masterGain.gain.setTargetAtTime(m, now, 0.025);
    // Keep synth BGM gently seated behind dialogue
    this.bgmBus.gain.setTargetAtTime(this.bgmLevel * 0.65, now, 0.03);
    this.seBus.gain.setTargetAtTime(this.seLevel * 0.85, now, 0.02);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private createHelpers(ctx: AudioContext, dest: AudioNode): SynthStepHelpers {
    const noise = () => this.getNoiseBuffer(ctx);

    const epiano = (
      midi: number,
      time: number,
      dur: number,
      vel: number,
      cutoff = 2400,
    ) => {
      const freq = midiToFreq(midi);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(400, cutoff * 0.42), time + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.014);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0001, vel * 0.35), time + dur * 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, time);

      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2, time);
      const g2 = ctx.createGain();
      g2.gain.value = 0.2;

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);
      filter.connect(env);
      env.connect(dest);

      o1.start(time);
      o2.start(time);
      o1.stop(time + dur + 0.03);
      o2.stop(time + dur + 0.03);
    };

    const chord = (
      midis: number[],
      time: number,
      dur: number,
      vel: number,
      strum = 0.02,
      cutoff = 2100,
    ) => {
      const perNote = vel / Math.sqrt(Math.max(1, midis.length));
      midis.forEach((m, idx) => {
        epiano(m, time + idx * strum, dur, perNote, cutoff);
      });
    };

    const pluck = (
      midi: number,
      time: number,
      dur: number,
      vel: number,
      brightness = 3200,
    ) => {
      const freq = midiToFreq(midi);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(brightness, time);
      filter.frequency.exponentialRampToValueAtTime(520, time + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.007);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(filter);
      filter.connect(env);
      env.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    };

    const bell = (midi: number, time: number, dur: number, vel: number) => {
      const freq = midiToFreq(midi);
      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, time);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 3, time);
      const g2 = ctx.createGain();
      g2.gain.value = 0.14;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      o1.connect(env);
      o2.connect(g2);
      g2.connect(env);
      env.connect(dest);
      o1.start(time);
      o2.start(time);
      o1.stop(time + dur + 0.03);
      o2.stop(time + dur + 0.03);
    };

    const bass = (
      midi: number,
      time: number,
      dur: number,
      vel: number,
      cutoff = 450,
    ) => {
      const freq = midiToFreq(midi);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(140, cutoff * 0.45), time + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(filter);
      filter.connect(env);
      env.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    };

    const hat = (time: number, dur: number, vel: number, hp = 7600) => {
      const src = ctx.createBufferSource();
      src.buffer = noise();
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(hp, time);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      src.connect(filter);
      filter.connect(env);
      env.connect(dest);
      src.start(time);
      src.stop(time + dur + 0.01);
    };

    const kick = (time: number, vel: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(112, time);
      osc.frequency.exponentialRampToValueAtTime(46, time + 0.09);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

      osc.connect(env);
      env.connect(dest);
      osc.start(time);
      osc.stop(time + 0.18);
    };

    const rim = (time: number, vel: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, time);
      osc.frequency.exponentialRampToValueAtTime(240, time + 0.03);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vel, time + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

      osc.connect(env);
      env.connect(dest);
      osc.start(time);
      osc.stop(time + 0.055);
    };

    return { epiano, chord, pluck, bell, bass, hat, kick, rim };
  }

  public hasBgm(id: string): boolean {
    return id in BGM_TRACKS;
  }

  public playBgm(id: string, fadeMs = 800, trackVolume = 1.0): void {
    const def = BGM_TRACKS[id];
    if (!def) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;
    const now = ctx.currentTime;
    const fadeSec = Math.max(0.04, fadeMs / 1000);
    const target = Math.max(0.0001, Math.min(1.5, trackVolume));

    if (this.currentBgm && this.currentBgm.id === id && !this.currentBgm.stopped) {
      this.currentBgm.gain.gain.cancelScheduledValues(now);
      this.currentBgm.gain.gain.setValueAtTime(
        Math.max(0.0001, this.currentBgm.gain.gain.value),
        now,
      );
      this.currentBgm.gain.gain.linearRampToValueAtTime(target, now + fadeSec);
      return;
    }

    this.stopBgm(fadeMs);

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(target, now + fadeSec);
    trackGain.connect(this.bgmBus);

    const helpers = this.createHelpers(ctx, trackGain);
    const stepDur = 60 / def.bpm / def.stepsPerBeat;

    const state: BgmTrackState = {
      id,
      gain: trackGain,
      timer: 0,
      step: 0,
      nextNoteTime: now + 0.05,
      stopped: false,
    };

    const tick = () => {
      if (state.stopped || !this.ctx) return;
      if (this.ctx.state !== 'running') {
        state.nextNoteTime = this.ctx.currentTime + 0.06;
        return;
      }
      // Avoid burst scheduling if tab was backgrounded
      if (state.nextNoteTime < this.ctx.currentTime - 0.3) {
        state.nextNoteTime = this.ctx.currentTime + 0.04;
      }
      while (state.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        def.scheduleStep(state.step, state.nextNoteTime, stepDur, helpers);
        state.step = (state.step + 1) % def.totalSteps;
        state.nextNoteTime += stepDur;
      }
    };

    state.timer = window.setInterval(tick, LOOKAHEAD_MS);
    tick();
    this.currentBgm = state;
  }

  public stopBgm(fadeMs = 500): void {
    const prev = this.currentBgm;
    if (!prev) return;
    this.currentBgm = null;
    prev.stopped = true;
    window.clearInterval(prev.timer);

    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const fadeSec = Math.max(0.03, fadeMs / 1000);
    prev.gain.gain.cancelScheduledValues(now);
    prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), now);
    prev.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    window.setTimeout(() => {
      try {
        prev.gain.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    }, Math.ceil(fadeSec * 1000) + 80);
  }

  public playSe(id: string, opts?: { loop?: boolean; volume?: number }): void {
    const loop = opts?.loop ?? false;
    const volume = opts?.volume ?? 1.0;

    if (loop) {
      if (this.loopingSe.has(id)) return;
      const handle: LoopSeHandle = { timer: 0, active: true };
      const interval = LOOP_SE_INTERVALS_MS[id] ?? 1000;
      const fire = () => {
        if (!handle.active) return;
        this.triggerSeOnce(id, volume);
      };
      this.loopingSe.set(id, handle);
      fire();
      handle.timer = window.setInterval(fire, interval);
      return;
    }

    this.triggerSeOnce(id, volume);
  }

  public stopSe(id: string): void {
    const handle = this.loopingSe.get(id);
    if (!handle) return;
    handle.active = false;
    window.clearInterval(handle.timer);
    this.loopingSe.delete(id);
  }

  public stopAllSe(): void {
    for (const id of Array.from(this.loopingSe.keys())) {
      this.stopSe(id);
    }
  }

  private triggerSeOnce(id: string, volume: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.seBus) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime + 0.005;
    const out = ctx.createGain();
    out.gain.value = Math.max(0.001, Math.min(1.4, volume));
    out.connect(this.seBus);

    const h = this.createHelpers(ctx, out);
    const tone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      t: number,
      dur: number,
      vel: number,
      lpFreq?: number,
    ) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + dur);
      }
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vel, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (lpFreq) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = lpFreq;
        osc.connect(lp);
        lp.connect(env);
      } else {
        osc.connect(env);
      }
      env.connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    const noiseBurst = (
      t: number,
      dur: number,
      vel: number,
      filterType: BiquadFilterType,
      fStart: number,
      fEnd: number,
      q = 1.2,
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.Q.value = q;
      flt.frequency.setValueAtTime(fStart, t);
      if (fEnd !== fStart) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t + dur);
      }
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vel, t + Math.min(0.015, dur * 0.2));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt);
      flt.connect(env);
      env.connect(out);
      src.start(t);
      src.stop(t + dur + 0.02);
    };

    switch (id) {
      case 'se_click':
        tone('sine', 960, 1420, now, 0.045, 0.2);
        tone('triangle', 1680, 1320, now + 0.015, 0.04, 0.09);
        break;

      case 'se_hover':
        tone('sine', 1180, 1340, now, 0.028, 0.07);
        break;

      case 'se_bell': {
        // Gentle Kin-Kon-Kan-Kon school chime (A5 - F5 - G5 - C5)
        const notes = [N.A5, N.F5, N.G5, N.C5];
        notes.forEach((m, i) => {
          h.bell(m, now + i * 0.48, 0.95, 0.24);
          h.epiano(m - 12, now + i * 0.48, 0.85, 0.1, 2200);
        });
        break;
      }

      case 'se_comms_on':
        tone('sine', 784, 784, now, 0.065, 0.16);
        tone('sine', 1175, 1175, now + 0.055, 0.075, 0.18);
        tone('sine', 1568, 1620, now + 0.11, 0.14, 0.16);
        break;

      case 'se_comms_off':
        tone('sine', 1175, 1100, now, 0.06, 0.14);
        tone('sine', 784, 587, now + 0.055, 0.12, 0.15);
        break;

      case 'se_clash':
        tone('sine', 145, 48, now, 0.16, 0.34);
        noiseBurst(now, 0.24, 0.28, 'bandpass', 2600, 900, 1.8);
        tone('triangle', 1420, 1280, now, 0.26, 0.14);
        tone('sine', 2180, 2090, now + 0.008, 0.32, 0.11);
        tone('sine', 3110, 2940, now + 0.012, 0.22, 0.07);
        break;

      case 'se_alarm':
        for (let i = 0; i < 3; i++) {
          const t = now + i * 0.34;
          tone('triangle', 540, 440, t, 0.22, 0.2, 1300);
          tone('sine', 415, 360, t + 0.02, 0.2, 0.14);
        }
        break;

      case 'se_locker_close':
        tone('sine', 135, 52, now, 0.22, 0.36);
        noiseBurst(now, 0.14, 0.22, 'bandpass', 620, 260, 2.4);
        tone('triangle', 430, 390, now + 0.01, 0.19, 0.14, 980);
        tone('sine', 1240, 880, now + 0.08, 0.04, 0.12); // metal latch click
        break;

      case 'se_locker_open':
        tone('sine', 1100, 1480, now, 0.04, 0.14);
        tone('triangle', 290, 470, now + 0.05, 0.28, 0.09, 920);
        noiseBurst(now + 0.04, 0.22, 0.1, 'bandpass', 780, 1200, 3.0);
        break;

      case 'se_heartbeat':
        tone('sine', 62, 36, now, 0.18, 0.42, 180);
        tone('sine', 54, 32, now + 0.23, 0.22, 0.3, 160);
        break;

      case 'se_parfait_alarm': {
        // Adorable sparkling strawberry-parfait flash-sale music-box jingle!
        const melody = [
          { m: N.C6, t: 0.0, d: 0.2 },
          { m: N.E6, t: 0.13, d: 0.2 },
          { m: N.G6, t: 0.26, d: 0.2 },
          { m: N.C7, t: 0.39, d: 0.32 },
          { m: N.A6, t: 0.56, d: 0.2 },
          { m: N.G6, t: 0.69, d: 0.2 },
          { m: N.E6, t: 0.82, d: 0.2 },
          { m: N.G6, t: 0.95, d: 0.2 },
          { m: N.C7, t: 1.09, d: 0.52 },
        ];
        for (const n of melody) {
          h.bell(n.m, now + n.t, n.d, 0.2);
          h.pluck(n.m - 12, now + n.t, n.d * 0.7, 0.08, 4800);
        }
        break;
      }

      case 'se_phone_vibe':
        for (let i = 0; i < 2; i++) {
          const t = now + i * 0.26;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = 138;
          const lfo = ctx.createOscillator();
          lfo.frequency.value = 28;
          const lfoGain = ctx.createGain();
          lfoGain.gain.value = 0.08;
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t);
          env.gain.linearRampToValueAtTime(0.18, t + 0.02);
          env.gain.setValueAtTime(0.16, t + 0.14);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
          lfo.connect(lfoGain);
          lfoGain.connect(env.gain);
          osc.connect(env);
          env.connect(out);
          osc.start(t);
          lfo.start(t);
          osc.stop(t + 0.2);
          lfo.stop(t + 0.2);
        }
        break;

      case 'se_land':
        tone('sine', 105, 42, now, 0.17, 0.3);
        noiseBurst(now, 0.12, 0.14, 'lowpass', 720, 200);
        break;

      case 'se_steam':
        noiseBurst(now, 0.68, 0.16, 'bandpass', 1850, 3400, 1.5);
        break;

      case 'se_footstep_stop':
        [0, 0.34, 0.72].forEach((offset, idx) => {
          const t = now + offset;
          const v = 0.2 - idx * 0.035;
          tone('sine', 95, 48, t, 0.09, v);
          noiseBurst(t, 0.07, v * 0.7, 'bandpass', 520, 300, 1.6);
        });
        noiseBurst(now + 0.84, 0.12, 0.08, 'bandpass', 900, 480, 1.2);
        break;

      case 'se_curtain':
        noiseBurst(now, 0.52, 0.16, 'bandpass', 950, 2100, 1.0);
        for (let i = 0; i < 6; i++) {
          tone('sine', 1800 + i * 90, 1500, now + i * 0.065, 0.03, 0.05);
        }
        break;

      case 'se_affection': {
        const arp = [N.F5, N.A5, N.C6, N.E6, N.G6, N.C7];
        arp.forEach((m, i) => {
          h.bell(m, now + i * 0.065, 0.75, 0.19 - i * 0.01);
        });
        break;
      }

      case 'se_scan':
        tone('sine', 420, 1520, now, 0.42, 0.14);
        tone('triangle', 210, 760, now + 0.04, 0.38, 0.08, 1800);
        tone('sine', 1760, 1760, now + 0.44, 0.07, 0.12);
        break;

      default:
        // Gentle generic fallback blip for any unmapped custom SE
        tone('sine', 880, 1040, now, 0.06, 0.12);
        break;
    }

    // Disconnect transient wrapper after longest SE finishes
    window.setTimeout(() => {
      try {
        out.disconnect();
      } catch {
        // Ignore
      }
    }, 2800);
  }
}

export const soundSynth = new SoundSynth();
