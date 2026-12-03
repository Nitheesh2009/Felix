import {
  computeRmsLevel,
  float32ToInt16Pcm,
  int16ToBase64,
  normalizeSpectrumBars,
  resampleFloat32,
} from './pcm';

const TARGET_SAMPLE_RATE = 16000;
const WORKLET_CODE = `
class JarvisMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    let idx = 0;
    while (idx < channel.length) {
      const remaining = this._buffer.length - this._offset;
      const toCopy = Math.min(remaining, channel.length - idx);
      this._buffer.set(channel.subarray(idx, idx + toCopy), this._offset);
      this._offset += toCopy;
      idx += toCopy;
      if (this._offset >= this._buffer.length) {
        const copy = new Float32Array(this._buffer);
        this.port.postMessage(copy.buffer, [copy.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('jarvis-mic-processor', JarvisMicProcessor);
`;

export interface MicrophoneCaptureOptions {
  onAudioFrame: (base64Pcm16k: string) => void;
  onLevel?: (level: number) => void;
}

export interface MicrophoneErrorDiagnosis {
  status: 'denied' | 'unavailable';
  code: string;
  message: string;
}

export function classifyMicrophoneError(err: unknown): MicrophoneErrorDiagnosis {
  const errObj = err && typeof err === 'object' ? (err as { name?: string; code?: string; message?: string }) : null;
  const name = errObj?.name ?? '';
  const code = errObj?.code ?? '';
  const rawMessage = errObj?.message ?? (typeof err === 'string' ? err : '');

  if (code === 'MIC_UNAVAILABLE') {
    return {
      status: 'unavailable',
      code: 'MIC_UNAVAILABLE',
      message:
        'Microphone API is unavailable in this window. Open FELIX in the Desktop Companion or via http://localhost:3000 in Chrome/Edge.',
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      status: 'denied',
      code: name || 'NotAllowedError',
      message:
        'Microphone access was blocked. On Windows, enable Settings > Privacy & security > Microphone > "Let desktop apps access your microphone" and allow mic access in your browser/FELIX.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      status: 'unavailable',
      code: name || 'NotFoundError',
      message:
        'No microphone input device was found. Check Windows Sound settings or connect a headset/microphone, then try again.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      status: 'unavailable',
      code: name || 'NotReadableError',
      message:
        'Your microphone could not be opened (it may be in use by another app or locked by Windows audio/Bluetooth). Close other voice apps and try again.',
    };
  }

  if (name === 'OverconstrainedError') {
    return {
      status: 'unavailable',
      code: 'OverconstrainedError',
      message:
        'Your microphone driver rejected audio capture settings. Check your default Windows recording device and try again.',
    };
  }

  const detail = [name, rawMessage].filter(Boolean).join(': ');
  return {
    status: 'unavailable',
    code: name || code || 'MIC_ERROR',
    message: detail
      ? `Microphone failed to start (${detail}). You can still type below.`
      : 'Microphone failed to start. Check Windows Microphone privacy settings and your default input device.',
  };
}

function createResilientAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw Object.assign(new Error('Web Audio API is unavailable in this browser.'), {
      code: 'MIC_UNAVAILABLE',
    });
  }
  try {
    return new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
  } catch {
    // Many Windows Realtek/Intel/Bluetooth WASAPI drivers reject explicit 16 kHz AudioContexts.
    // Falling back to the native hardware rate works seamlessly because handleFloatChunk resamples to 16 kHz.
    return new AudioCtx();
  }
}

export class MicrophoneCapture {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private workletBlobUrl: string | null = null;
  private frequencyBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private muted = false;
  private active = false;
  private currentLevel = 0;
  private readonly options: MicrophoneCaptureOptions;

  constructor(options: MicrophoneCaptureOptions) {
    this.options = options;
  }

  private async requestAudioStream(): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      // Do not retry if the user/OS denied permission or no device exists at all
      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError' ||
        name === 'NotFoundError' ||
        name === 'DevicesNotFoundError'
      ) {
        throw err;
      }
      // Fall back to unconstrained audio for Windows WASAPI/USB/Bluetooth mics that reject voice constraints
      return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
  }

  async start(): Promise<void> {
    if (this.active) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw Object.assign(new Error('Microphone API is unavailable in this browser context.'), {
        code: 'MIC_UNAVAILABLE',
      });
    }

    const stream = await this.requestAudioStream();
    if (stream.getAudioTracks().length === 0) {
      for (const track of stream.getTracks()) track.stop();
      throw Object.assign(new Error('Microphone stream returned no audio tracks.'), {
        name: 'NotFoundError',
      });
    }

    this.stream = stream;

    try {
      const audioCtx = createResilientAudioContext();
      this.audioCtx = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      this.sourceNode = source;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      this.analyser = analyser;
      this.frequencyBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      this.silentGain = silentGain;

      source.connect(analyser);

      const handleFloatChunk = (floatSamples: Float32Array) => {
        if (!this.active || this.muted) {
          this.currentLevel = 0;
          this.options.onLevel?.(0);
          return;
        }
        const level = computeRmsLevel(floatSamples);
        this.currentLevel = level;
        this.options.onLevel?.(level);

        const resampled =
          audioCtx.sampleRate === TARGET_SAMPLE_RATE
            ? floatSamples
            : resampleFloat32(floatSamples, audioCtx.sampleRate, TARGET_SAMPLE_RATE);

        const pcm16 = float32ToInt16Pcm(resampled);
        const base64 = int16ToBase64(pcm16);
        this.options.onAudioFrame(base64);
      };

      if (audioCtx.audioWorklet) {
        try {
          const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
          this.workletBlobUrl = URL.createObjectURL(blob);
          await audioCtx.audioWorklet.addModule(this.workletBlobUrl);
          const workletNode = new AudioWorkletNode(audioCtx, 'jarvis-mic-processor');
          workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
            handleFloatChunk(new Float32Array(event.data));
          };
          analyser.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(audioCtx.destination);
          this.workletNode = workletNode;
          this.active = true;
          return;
        } catch {
          // Fall through cleanly to ScriptProcessorNode if worklet fails under CSP/sandbox
        }
      }

      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      processor.onaudioprocess = (event) => {
        const channelData = event.inputBuffer.getChannelData(0);
        handleFloatChunk(new Float32Array(channelData));
      };
      analyser.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);
      this.scriptProcessor = processor;
      this.active = true;
    } catch (err) {
      this.stop();
      throw err;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (muted) {
      this.currentLevel = 0;
      this.options.onLevel?.(0);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  isActive(): boolean {
    return this.active;
  }

  getLevel(): number {
    return this.muted ? 0 : this.currentLevel;
  }

  getSpectrumBars(barCount: number): number[] {
    if (!this.active || this.muted || !this.analyser) {
      return new Array<number>(barCount).fill(0);
    }
    this.analyser.getByteFrequencyData(this.frequencyBuffer);
    return normalizeSpectrumBars(this.frequencyBuffer, barCount);
  }

  stop(): void {
    this.active = false;
    this.muted = false;
    this.currentLevel = 0;

    try {
      this.workletNode?.disconnect();
    } catch {
      // ignore
    }
    this.workletNode = null;

    try {
      this.scriptProcessor?.disconnect();
    } catch {
      // ignore
    }
    this.scriptProcessor = null;

    try {
      this.analyser?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // ignore
    }
    this.analyser = null;
    this.sourceNode = null;
    this.silentGain = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
