import {
  base64ToInt16,
  computeRmsLevel,
  int16ToFloat32,
  normalizeSpectrumBars,
} from './pcm';

const OUTPUT_SAMPLE_RATE = 24000;

export interface PcmAudioPlayerOptions {
  onPlaybackStateChange?: (isPlaying: boolean) => void;
}

/**
 * Dedicated 24kHz gapless PCM audio playback engine for Gemini Live API output.
 * Supports instantaneous barge-in interruption and real-time FFT visualization.
 */
export class PcmAudioPlayer {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private frequencyBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private playing = false;
  private currentLevel = 0;
  private readonly options: PcmAudioPlayerOptions;

  constructor(options: PcmAudioPlayerOptions = {}) {
    this.options = options;
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;

      const gain = ctx.createGain();
      gain.gain.value = 1.0;

      gain.connect(analyser);
      analyser.connect(ctx.destination);

      this.audioCtx = ctx;
      this.analyser = analyser;
      this.gainNode = gain;
      this.frequencyBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /**
   * Call during a user gesture (e.g. clicking Start Voice) to unlock browser audio playback.
   */
  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  enqueueBase64Pcm(base64Pcm24k: string): void {
    const pcm16 = base64ToInt16(base64Pcm24k);
    if (pcm16.length === 0) return;

    const ctx = this.ensureContext();
    const float32 = int16ToFloat32(pcm16);
    this.currentLevel = computeRmsLevel(float32);

    const audioBuffer = ctx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.gainNode!);

    const now = ctx.currentTime;
    // Slight 25ms lead-in cushion when starting a fresh burst to prevent clicks/underruns
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.025;
    }

    const startAt = this.nextStartTime;
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    if (!this.playing) {
      this.playing = true;
      this.options.onPlaybackStateChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      try {
        source.disconnect();
      } catch {
        // ignore
      }
      if (this.activeSources.size === 0) {
        this.playing = false;
        this.currentLevel = 0;
        this.nextStartTime = 0;
        this.options.onPlaybackStateChange?.(false);
      }
    };

    source.start(startAt);
  }

  /**
   * Immediately halts all scheduled & playing audio for real-time user interruption (barge-in).
   */
  interrupt(): void {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore already stopped sources
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.currentLevel = 0;

    if (this.playing) {
      this.playing = false;
      this.options.onPlaybackStateChange?.(false);
    }
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getLevel(): number {
    return this.playing ? this.currentLevel : 0;
  }

  getSpectrumBars(barCount: number): number[] {
    if (!this.playing || !this.analyser) {
      return new Array<number>(barCount).fill(0);
    }
    this.analyser.getByteFrequencyData(this.frequencyBuffer);
    return normalizeSpectrumBars(this.frequencyBuffer, barCount);
  }

  dispose(): void {
    this.interrupt();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
      this.gainNode = null;
    }
  }
}
