import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialJarvisState,
  deriveAssistantPhase,
  getLatestLiveCaption,
  jarvisReducer,
  mergeTranscriptChunk,
} from './jarvisReducer';

test('connection and speaking lifecycle transitions cleanly', () => {
  let state = createInitialJarvisState();
  assert.equal(deriveAssistantPhase(state), 'standby');

  state = jarvisReducer(state, { type: 'CONNECT_START' });
  assert.equal(deriveAssistantPhase(state), 'connecting');

  state = jarvisReducer(state, {
    type: 'SESSION_READY',
    sessionId: 'sess-1',
    model: 'gemini-3.8-live',
    voiceName: 'Charon',
    languageMode: 'auto',
  });
  state = jarvisReducer(state, { type: 'MIC_STATUS', status: 'active' });
  assert.equal(deriveAssistantPhase(state), 'listening');

  state = jarvisReducer(state, { type: 'ASSISTANT_SPEAKING', speaking: true });
  assert.equal(deriveAssistantPhase(state), 'speaking');

  state = jarvisReducer(state, { type: 'TOGGLE_MUTE', muted: true });
  state = jarvisReducer(state, { type: 'ASSISTANT_SPEAKING', speaking: false });
  assert.equal(deriveAssistantPhase(state), 'muted');

  state = jarvisReducer(state, { type: 'DISCONNECTED' });
  assert.equal(deriveAssistantPhase(state), 'standby');
});

test('merges streaming bilingual English and Tamil transcript fragments and handles interruption', () => {
  let state = createInitialJarvisState();
  state = jarvisReducer(state, {
    type: 'INPUT_TRANSCRIPT',
    text: 'வணக்கம் ',
    now: 1000,
  });
  state = jarvisReducer(state, {
    type: 'INPUT_TRANSCRIPT',
    text: 'JARVIS, எப்படி இருக்கீங்க?',
    now: 1010,
  });

  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].role, 'user');
  assert.equal(state.messages[0].text, 'வணக்கம் JARVIS, எப்படி இருக்கீங்க?');
  assert.equal(state.messages[0].isStreaming, true);

  // Assistant starts responding -> finalizes user turn automatically
  state = jarvisReducer(state, { type: 'ASSISTANT_SPEAKING', speaking: true });
  state = jarvisReducer(state, {
    type: 'OUTPUT_TRANSCRIPT',
    text: 'வணக்கம்! நான் நன்றாக இருக்கிறேன், ',
    now: 2000,
  });
  state = jarvisReducer(state, {
    type: 'OUTPUT_TRANSCRIPT',
    text: 'எப்படி உதவலாம்?',
    now: 2050,
  });

  assert.equal(state.messages.length, 2);
  assert.equal(state.messages[0].isStreaming, false);
  assert.equal(state.messages[1].text, 'வணக்கம்! நான் நன்றாக இருக்கிறேன், எப்படி உதவலாம்?');

  const caption = getLatestLiveCaption(state.messages);
  assert.equal(caption?.role, 'assistant');
  assert.equal(caption?.isStreaming, true);

  // User interrupts while JARVIS is speaking
  state = jarvisReducer(state, { type: 'INTERRUPTED' });
  assert.equal(state.isAssistantSpeaking, false);
  assert.equal(state.messages[1].isStreaming, false);
  assert.equal(state.messages[1].interrupted, true);
});

test('mergeTranscriptChunk avoids duplicating cumulative prefixes', () => {
  assert.equal(mergeTranscriptChunk('Hello', 'Hello there'), 'Hello there');
  assert.equal(mergeTranscriptChunk('Hello', ' world'), 'Hello world');
  assert.equal(mergeTranscriptChunk('', '  Vanakkam'), 'Vanakkam');
});

test('fatal error sets error phase and clear error resets to standby', () => {
  let state = createInitialJarvisState();
  state = jarvisReducer(state, {
    type: 'ERROR',
    error: { code: 'API_KEY_INVALID', message: 'Invalid key', recoverable: false },
  });
  assert.equal(deriveAssistantPhase(state), 'error');

  state = jarvisReducer(state, { type: 'CLEAR_ERROR' });
  assert.equal(deriveAssistantPhase(state), 'standby');
  assert.equal(state.error, null);
});
