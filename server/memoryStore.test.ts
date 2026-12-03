import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectSensitiveData, MemoryStore } from './memoryStore';

function createTempDbPath(name: string): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `jarvis-mem-${name}-`));
  return { dir, dbPath: path.join(dir, 'jarvis.sqlite') };
}

test('MemoryStore persists memories across database restarts and supports search, edit, delete', () => {
  const { dir, dbPath } = createTempDbPath('persist');
  try {
    const store1 = new MemoryStore(dbPath);
    const created = store1.createMemory({
      category: 'project',
      title: 'ResearchPaperAI',
      content: 'Android Kotlin app using Jetpack Compose and Gemini API.',
      tags: ['android', 'kotlin'],
      source: 'user',
    });
    assert.ok(created.id);
    store1.close();

    // Reopen fresh instance simulating full app restart
    const store2 = new MemoryStore(dbPath);
    const found = store2.listMemories({ query: 'Kotlin' });
    assert.equal(found.length, 1);
    assert.equal(found[0].title, 'ResearchPaperAI');

    const updated = store2.updateMemory(created.id, {
      content: 'Android Kotlin app with Jetpack Compose, Room DB, and Gemini API.',
    });
    assert.ok(updated);
    assert.match(updated.content, /Room DB/);

    assert.equal(store2.deleteMemory(created.id), true);
    assert.equal(store2.listMemories().length, 0);
    store2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MemoryStore blocks API keys, passwords, and private keys', () => {
  const { dir, dbPath } = createTempDbPath('secrets');
  try {
    const store = new MemoryStore(dbPath);
    assert.throws(
      () =>
        store.createMemory({
          category: 'context',
          title: 'Key',
          content: 'My key is AIzaSyD1234567890abcdefghijklmno',
        }),
      /Blocked saving sensitive data/
    );
    assert.throws(
      () =>
        store.createMemory({
          category: 'preference',
          title: 'Login',
          content: 'password: SuperSecretPassword123!',
        }),
      /Blocked saving sensitive data/
    );
    assert.equal(detectSensitiveData('Prefer concise Tamil replies'), null);
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MemoryStore recovers safely from a corrupted SQLite file', () => {
  const { dir, dbPath } = createTempDbPath('corrupt');
  try {
    fs.writeFileSync(dbPath, 'NOT_A_VALID_SQLITE_DATABASE_HEADER');
    const store = new MemoryStore(dbPath);
    const entry = store.createMemory({
      category: 'preference',
      title: 'Language',
      content: 'Speak in natural English and Tamil.',
    });
    assert.equal(entry.title, 'Language');
    assert.equal(store.listMemories().length, 1);
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MemoryStore persists capability settings and respects category filters', () => {
  const { dir, dbPath } = createTempDbPath('caps');
  try {
    const store = new MemoryStore(dbPath);
    store.createMemory({ category: 'preference', title: 'Style', content: 'Concise' });
    store.createMemory({ category: 'project', title: 'JARVIS', content: 'Phase 2' });

    const saved = store.saveCapabilities({
      memoryEnabled: true,
      memoryCategories: { preference: true, project: false, context: false },
    });
    assert.equal(saved.memoryCategories.project, false);

    const promptMems = store.getPromptMemories(saved);
    assert.equal(promptMems.length, 1);
    assert.equal(promptMems[0].category, 'preference');
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
