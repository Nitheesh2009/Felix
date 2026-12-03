import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJarvisSystemInstruction, normalizeLanguageMode, normalizeVoiceName } from './config';
import { isPlaceholderApiKey } from './modelVerification';
import { classifyGeminiError, MAX_TEXT_LENGTH, parseClientLiveMessage } from './protocol';
import { classifyMicrophoneError } from '../src/audio/microphoneCapture';

test('normalizes valid and invalid voice names safely', () => {
  assert.equal(normalizeVoiceName('Fenrir'), 'Fenrir');
  assert.equal(normalizeVoiceName('Zephyr'), 'Zephyr');
  assert.equal(normalizeVoiceName('UnknownVoice'), 'Charon');
  assert.equal(normalizeVoiceName(undefined), 'Charon');
});

test('normalizes language modes and builds bilingual system instructions', () => {
  assert.equal(normalizeLanguageMode('ta'), 'ta');
  assert.equal(normalizeLanguageMode('en'), 'en');
  assert.equal(normalizeLanguageMode('invalid'), 'auto');

  const autoPrompt = buildJarvisSystemInstruction('auto');
  assert.match(autoPrompt, /FELIX/);
  assert.match(autoPrompt, /Tamil/);
  assert.match(autoPrompt, /English/);

  const tamilPrompt = buildJarvisSystemInstruction('ta');
  assert.match(tamilPrompt, /தமிழ்/);
});

test('parses valid client WebSocket messages', () => {
  const start = parseClientLiveMessage(
    JSON.stringify({ type: 'start', config: { voiceName: 'Zephyr', languageMode: 'ta' } })
  );
  assert.equal(start.ok, true);
  if (start.ok && start.message.type === 'start') {
    assert.equal(start.message.config?.voiceName, 'Zephyr');
    assert.equal(start.message.config?.languageMode, 'ta');
  }

  const audio = parseClientLiveMessage(JSON.stringify({ type: 'audio', data: 'AAAA' }));
  assert.equal(audio.ok, true);

  const text = parseClientLiveMessage(JSON.stringify({ type: 'text', text: '  வணக்கம் FELIX  ' }));
  assert.equal(text.ok, true);
  if (text.ok && text.message.type === 'text') {
    assert.equal(text.message.text, 'வணக்கம் FELIX');
  }
});

test('rejects invalid or oversized client payloads', () => {
  const badJson = parseClientLiveMessage('{not json');
  assert.equal(badJson.ok, false);

  const emptyAudio = parseClientLiveMessage(JSON.stringify({ type: 'audio', data: '' }));
  assert.equal(emptyAudio.ok, false);

  const longText = parseClientLiveMessage(
    JSON.stringify({ type: 'text', text: 'a'.repeat(MAX_TEXT_LENGTH + 1) })
  );
  assert.equal(longText.ok, false);

  const unknownType = parseClientLiveMessage(JSON.stringify({ type: 'exec_shell' }));
  assert.equal(unknownType.ok, false);
});

test('classifies Gemini API errors accurately', () => {
  const keyErr = classifyGeminiError(new Error('403 PERMISSION_DENIED: API_KEY_INVALID'));
  assert.equal(keyErr.code, 'API_KEY_INVALID');
  assert.equal(keyErr.recoverable, false);

  const quotaErr = classifyGeminiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(quotaErr.code, 'RATE_LIMITED');
  assert.equal(quotaErr.recoverable, true);

  const genericErr = classifyGeminiError(new Error('Socket reset'));
  assert.equal(genericErr.code, 'LIVE_SESSION_ERROR');
  assert.equal(genericErr.recoverable, true);
});

test('detects missing or placeholder GEMINI_API_KEY values', () => {
  assert.equal(isPlaceholderApiKey(undefined), true);
  assert.equal(isPlaceholderApiKey(''), true);
  assert.equal(isPlaceholderApiKey('MY_GEMINI_API_KEY'), true);
  assert.equal(isPlaceholderApiKey('YOUR_GEMINI_API_KEY_HERE'), true);
  assert.equal(isPlaceholderApiKey('AIzaSyD-ExampleRealKey1234567890'), false);
});

test('classifies Windows and browser microphone capture failures clearly', () => {
  const denied = classifyMicrophoneError(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
  assert.equal(denied.status, 'denied');
  assert.match(denied.message, /Windows/i);

  const busy = classifyMicrophoneError(Object.assign(new Error('Could not start audio source'), { name: 'NotReadableError' }));
  assert.equal(busy.status, 'unavailable');
  assert.match(busy.message, /in use|locked/i);

  const missing = classifyMicrophoneError(Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' }));
  assert.equal(missing.status, 'unavailable');
  assert.match(missing.message, /No microphone/i);

  const unsupported = classifyMicrophoneError(Object.assign(new Error('API missing'), { code: 'MIC_UNAVAILABLE' }));
  assert.equal(unsupported.status, 'unavailable');
  assert.match(unsupported.message, /localhost:3000/i);
});
