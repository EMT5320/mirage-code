import { getBgmUrl, getSeUrl, getVoiceUrl } from '../data/loader';
import { DEFAULT_CONFIG } from './saveManager';
import { soundSynth } from './soundSynth';
import type { CharacterId, GameConfig, SpeakerId } from './types';

interface FileBgmHandle {
  id: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface FileSeHandle {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

class AudioManager {
  private config: GameConfig = DEFAULT_CONFIG;
  private bufferCache = new Map<string, AudioBuffer>();
  private failedUrls = new Set<string>();
  private inflight = new Map<string, Promise<AudioBuffer | null>>();

  private desiredBgmId: string | null = null;
  private desiredBgmVolume = 1.0;
  private desiredBgmFade = 800;
  private activeFileBgm: FileBgmHandle | null = null;
  private bgmRequestToken = 0;

  private activeFileLoopSe = new Map<string, FileSeHandle>();
  private activeVoice: HTMLAudioElement | null = null;
  private activeVoiceSpeaker: SpeakerId | null = null;
  private lastHoverAt = 0;

  public unlock(): void {
    const ctx = soundSynth.unlock();
    if (ctx && this.desiredBgmId) {
      // Ensure synth/file BGM starts once unlocked
      const wasRunning = soundSynth.isUnlocked();
      if (!wasRunning) {
        ctx.resume()
          .then(() => {
            if (this.desiredBgmId && !this.activeFileBgm) {
              // Synth scheduler runs automatically once ctx is running;
              // if BGM wasn't started yet before first gesture, kick it now.
              this.ensureDesiredBgm();
            }
          })
          .catch(() => undefined);
      }
    }
  }

  public applyConfig(config: GameConfig): void {
    this.config = config;
    soundSynth.setVolumes({
      master: config.masterVolume,
      bgm: config.bgmVolume,
      se: config.seVolume,
      muted: config.muted,
    });
    if (this.activeVoice) {
      this.activeVoice.volume = this.computeVoiceVolume(this.activeVoiceSpeaker);
    }
  }

  private computeVoiceVolume(speakerId: SpeakerId | null): number {
    if (this.config.muted) return 0;
    let charMul = 1;
    if (
      speakerId &&
      speakerId in this.config.charVoiceVolumes
    ) {
      charMul = this.config.charVoiceVolumes[speakerId as CharacterId];
    }
    return Math.max(
      0,
      Math.min(1, this.config.masterVolume * this.config.voiceVolume * charMul),
    );
  }

  private async loadAudioBuffer(url: string): Promise<AudioBuffer | null> {
    if (this.failedUrls.has(url)) return null;
    const cached = this.bufferCache.get(url);
    if (cached) return cached;
    const existing = this.inflight.get(url);
    if (existing) return existing;

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this.failedUrls.add(url);
          return null;
        }
        const contentType = res.headers.get('content-type') ?? '';
        // Guard against SPA HTML fallback pages returned as 200
        if (contentType.includes('text/html')) {
          this.failedUrls.add(url);
          return null;
        }
        const ctx = soundSynth.getContext();
        if (!ctx) return null;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.bufferCache.set(url, decoded);
        return decoded;
      } catch {
        this.failedUrls.add(url);
        return null;
      } finally {
        this.inflight.delete(url);
      }
    })();

    this.inflight.set(url, promise);
    return promise;
  }

  private ensureDesiredBgm(): void {
    if (!this.desiredBgmId) return;
    if (this.activeFileBgm && this.activeFileBgm.id === this.desiredBgmId) return;
    this.playBgm(this.desiredBgmId, this.desiredBgmFade, this.desiredBgmVolume);
  }

  public playBgm(id: string | null, fadeMs = 800, volume = 1.0): void {
    if (!id) {
      this.stopBgm(fadeMs);
      return;
    }

    const token = ++this.bgmRequestToken;
    this.desiredBgmId = id;
    this.desiredBgmVolume = volume;
    this.desiredBgmFade = fadeMs;

    const ctx = soundSynth.getContext();
    const bus = soundSynth.getBgmBus();
    if (!ctx || !bus) return;

    // If same real-file BGM is already playing, smoothly adjust its volume
    if (this.activeFileBgm && this.activeFileBgm.id === id) {
      const now = ctx.currentTime;
      const g = this.activeFileBgm.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(
        Math.max(0.0001, volume),
        now + Math.max(0.04, fadeMs / 1000),
      );
      return;
    }

    const url = getBgmUrl(id);
    if (!url || this.failedUrls.has(url)) {
      this.stopFileBgm(fadeMs);
      soundSynth.playBgm(id, fadeMs, volume);
      return;
    }

    const cached = this.bufferCache.get(url);
    if (cached) {
      this.startFileBgm(id, cached, fadeMs, volume);
      return;
    }

    // Try loading real file first; smoothly fall back to synth on 404/decode error
    void this.loadAudioBuffer(url).then((buf) => {
      if (token !== this.bgmRequestToken || this.desiredBgmId !== id) return;
      if (buf) {
        this.startFileBgm(id, buf, fadeMs, volume);
      } else {
        this.stopFileBgm(fadeMs);
        soundSynth.playBgm(id, fadeMs, volume);
      }
    });
  }

  private startFileBgm(
    id: string,
    buffer: AudioBuffer,
    fadeMs: number,
    volume: number,
  ): void {
    const ctx = soundSynth.getContext();
    const bus = soundSynth.getBgmBus();
    if (!ctx || !bus) return;

    soundSynth.stopBgm(fadeMs);
    this.stopFileBgm(fadeMs);

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(
      Math.max(0.0001, volume),
      now + Math.max(0.04, fadeMs / 1000),
    );
    gain.connect(bus);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start(now);

    this.activeFileBgm = { id, source, gain };
  }

  private stopFileBgm(fadeMs: number): void {
    const prev = this.activeFileBgm;
    if (!prev) return;
    this.activeFileBgm = null;
    const ctx = soundSynth.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const fadeSec = Math.max(0.03, fadeMs / 1000);
    prev.gain.gain.cancelScheduledValues(now);
    prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), now);
    prev.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    window.setTimeout(() => {
      try {
        prev.source.stop();
        prev.source.disconnect();
        prev.gain.disconnect();
      } catch {
        // Ignore
      }
    }, Math.ceil(fadeSec * 1000) + 80);
  }

  public stopBgm(fadeMs = 600): void {
    this.bgmRequestToken++;
    this.desiredBgmId = null;
    this.stopFileBgm(fadeMs);
    soundSynth.stopBgm(fadeMs);
  }

  public playSe(id: string, opts?: { loop?: boolean; volume?: number }): void {
    const loop = opts?.loop ?? false;
    const volume = opts?.volume ?? 1.0;

    if (loop && this.activeFileLoopSe.has(id)) return;

    const url = getSeUrl(id);
    if (!url || this.failedUrls.has(url)) {
      soundSynth.playSe(id, { loop, volume });
      return;
    }

    const cached = this.bufferCache.get(url);
    if (cached) {
      this.startFileSe(id, cached, loop, volume);
      return;
    }

    void this.loadAudioBuffer(url).then((buf) => {
      if (buf) {
        this.startFileSe(id, buf, loop, volume);
      } else {
        soundSynth.playSe(id, { loop, volume });
      }
    });
  }

  private startFileSe(
    id: string,
    buffer: AudioBuffer,
    loop: boolean,
    volume: number,
  ): void {
    const ctx = soundSynth.getContext();
    const bus = soundSynth.getSeBus();
    if (!ctx || !bus) return;
    if (loop && this.activeFileLoopSe.has(id)) return;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0.001, Math.min(1.5, volume));
    gain.connect(bus);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.connect(gain);
    source.start();

    if (loop) {
      this.activeFileLoopSe.set(id, { source, gain });
    } else {
      source.onended = () => {
        try {
          source.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      };
    }
  }

  public stopSe(id: string): void {
    soundSynth.stopSe(id);
    const handle = this.activeFileLoopSe.get(id);
    if (!handle) return;
    this.activeFileLoopSe.delete(id);
    try {
      handle.source.stop();
      handle.source.disconnect();
      handle.gain.disconnect();
    } catch {
      // Ignore
    }
  }

  public stopAllSe(): void {
    soundSynth.stopAllSe();
    for (const id of Array.from(this.activeFileLoopSe.keys())) {
      this.stopSe(id);
    }
  }

  public syncLoopingSe(ids: string[]): void {
    const wanted = new Set(ids);
    for (const id of Array.from(this.activeFileLoopSe.keys())) {
      if (!wanted.has(id)) this.stopSe(id);
    }
    soundSynth.stopAllSe();
    for (const id of wanted) {
      this.playSe(id, { loop: true, volume: 1.0 });
    }
  }

  public playVoice(relPath: string | null, speakerId: SpeakerId | null = null): void {
    this.stopVoice();
    if (!relPath) return;
    const url = getVoiceUrl(relPath);
    if (this.failedUrls.has(url)) return;

    try {
      const audio = new Audio(url);
      audio.volume = this.computeVoiceVolume(speakerId);
      audio.onerror = () => {
        this.failedUrls.add(url);
        if (this.activeVoice === audio) {
          this.activeVoice = null;
          this.activeVoiceSpeaker = null;
        }
      };
      audio.onended = () => {
        if (this.activeVoice === audio) {
          this.activeVoice = null;
          this.activeVoiceSpeaker = null;
        }
      };
      this.activeVoice = audio;
      this.activeVoiceSpeaker = speakerId;
      void audio.play().catch(() => {
        // Ignore autoplay restriction or missing file
      });
    } catch {
      this.failedUrls.add(url);
    }
  }

  public stopVoice(): void {
    if (!this.activeVoice) return;
    try {
      this.activeVoice.pause();
      this.activeVoice.currentTime = 0;
    } catch {
      // Ignore
    }
    this.activeVoice = null;
    this.activeVoiceSpeaker = null;
  }

  public playUiClick(): void {
    this.unlock();
    this.playSe('se_click', { volume: 0.7 });
  }

  public playUiHover(): void {
    const now = performance.now();
    if (now - this.lastHoverAt < 65) return;
    this.lastHoverAt = now;
    if (!soundSynth.isUnlocked()) return;
    this.playSe('se_hover', { volume: 0.55 });
  }
}

export const audioManager = new AudioManager();
