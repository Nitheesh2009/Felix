/**
 * Pure PCM audio conversion and spectrum utilities for Gemini Live API
 * (16kHz 16-bit PCM little-endian input, 24kHz 16-bit PCM little-endian output).
 */

export function float32ToInt16Pcm(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return output;
}

export function int16ToFloat32(input: Int16Array): Float32Array<ArrayBuffer> {
  const output = new Float32Array(new ArrayBuffer(input.length * 4));
  for (let i = 0; i < input.length; i++) {
    output[i] = input[i] / 32768;
  }
  return output;
}

export function resampleFloat32(
  input: Float32Array,
  fromSampleRate: number,
  toSampleRate: number
): Float32Array {
  if (input.length === 0 || fromSampleRate <= 0 || toSampleRate <= 0) {
    return new Float32Array(0);
  }
  if (fromSampleRate === toSampleRate) {
    return input;
  }

  const ratio = fromSampleRate / toSampleRate;
  const targetLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(targetLength);

  for (let i = 0; i < targetLength; i++) {
    const sourceIndex = i * ratio;
    const lower = Math.floor(sourceIndex);
    const upper = Math.min(lower + 1, input.length - 1);
    const weight = sourceIndex - lower;
    output[i] = input[lower] * (1 - weight) + input[upper] * weight;
  }

  return output;
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToInt16(base64: string): Int16Array {
  if (!base64) return new Int16Array(0);
  if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    const alignedLength = Math.floor(buf.byteLength / 2) * 2;
    const copy = new Uint8Array(alignedLength);
    copy.set(buf.subarray(0, alignedLength));
    return new Int16Array(copy.buffer);
  }
  const binary = atob(base64);
  const alignedLength = Math.floor(binary.length / 2) * 2;
  const bytes = new Uint8Array(alignedLength);
  for (let i = 0; i < alignedLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return Math.min(1, rms * 3.2);
}

export function normalizeSpectrumBars(frequencyData: Uint8Array, barCount: number): number[] {
  if (barCount <= 0) return [];
  if (frequencyData.length === 0) {
    return new Array<number>(barCount).fill(0);
  }
  // Focus on vocal frequencies (lower ~70% of FFT bins)
  const usableBins = Math.max(barCount, Math.floor(frequencyData.length * 0.72));
  const binsPerBar = Math.max(1, Math.floor(usableBins / barCount));
  const bars: number[] = new Array(barCount);

  for (let i = 0; i < barCount; i++) {
    const start = Math.min(frequencyData.length - 1, i * binsPerBar);
    const end = Math.min(frequencyData.length, start + binsPerBar);
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += frequencyData[j];
    }
    const avg = end > start ? sum / (end - start) : 0;
    bars[i] = Math.min(1, avg / 255);
  }
  return bars;
}
