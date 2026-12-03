import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToInt16,
  computeRmsLevel,
  float32ToInt16Pcm,
  int16ToBase64,
  int16ToFloat32,
  normalizeSpectrumBars,
  resampleFloat32,
} from './pcm';

test('float32ToInt16Pcm clamps out-of-range samples and maps polarity accurately', () => {
  const input = new Float32Array([-2.0, -1.0, -0.5, 0, 0.5, 1.0, 2.5]);
  const pcm = float32ToInt16Pcm(input);
  assert.equal(pcm[0], -32768);
  assert.equal(pcm[1], -32768);
  assert.equal(pcm[3], 0);
  assert.equal(pcm[5], 32767);
  assert.equal(pcm[6], 32767);
});

test('int16ToBase64 and base64ToInt16 round-trip little-endian PCM losslessly', () => {
  const original = new Int16Array([-32768, -12345, -1, 0, 1, 12345, 32767]);
  const encoded = int16ToBase64(original);
  const decoded = base64ToInt16(encoded);
  assert.deepEqual(Array.from(decoded), Array.from(original));
});

test('int16ToFloat32 converts signed 16-bit PCM back to [-1, 1]', () => {
  const pcm = new Int16Array([-32768, 0, 16384]);
  const floats = int16ToFloat32(pcm);
  assert.equal(floats[0], -1);
  assert.equal(floats[1], 0);
  assert.ok(Math.abs(floats[2] - 0.5) < 0.001);
});

test('resampleFloat32 downsamples 48kHz to 16kHz cleanly', () => {
  const input = new Float32Array(480);
  for (let i = 0; i < input.length; i++) {
    input[i] = Math.sin((2 * Math.PI * i) / 48);
  }
  const output = resampleFloat32(input, 48000, 16000);
  assert.equal(output.length, 160);
  assert.ok(Math.abs(output[0] - input[0]) < 0.001);
});

test('computeRmsLevel returns bounded 0..1 amplitude', () => {
  assert.equal(computeRmsLevel(new Float32Array([0, 0, 0, 0])), 0);
  const loud = computeRmsLevel(new Float32Array([0.9, -0.9, 0.9, -0.9]));
  assert.equal(loud, 1);
  const soft = computeRmsLevel(new Float32Array([0.1, -0.1, 0.1, -0.1]));
  assert.ok(soft > 0.25 && soft < 0.4);
});

test('normalizeSpectrumBars outputs requested bar count in [0, 1]', () => {
  const freq = new Uint8Array(128);
  freq.fill(128);
  const bars = normalizeSpectrumBars(freq, 32);
  assert.equal(bars.length, 32);
  for (const v of bars) {
    assert.ok(v > 0.45 && v < 0.55);
  }
});
