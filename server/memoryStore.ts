import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_CAPABILITY_SETTINGS } from '../shared/protocol.ts';
import type {
  ActivityCategory,
  ActivityLogEntry,
  ActivityStatus,
  CapabilitySettings,
  MemoryCategory,
  MemoryEntry,
} from '../shared/protocol.ts';

const VALID_MEMORY_CATEGORIES = new Set<MemoryCategory>(['preference', 'project', 'context']);

const SENSITIVE_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: 'API key', regex: /\b(AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9\-]{10,})\b/i },
  { label: 'private key', regex: /-----BEGIN\s+(RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE KEY-----/i },
  { label: 'credential or password', regex: /\b(password|passwd|passcode|secret\s*key|api[\s_-]*key|access[\s_-]*token|refresh[\s_-]*token|bearer\s+[A-Za-z0-9\-._~+/]+=*)\s*[:=]\s*\S+/i },
  { label: 'payment card number', regex: /\b(?:\d[ -]*?){13,19}\b/ },
];

export function detectSensitiveData(text: string): string | null {
  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.regex.test(text)) {
      return rule.label;
    }
  }
  return null;
}

export interface CreateMemoryInput {
  category: MemoryCategory;
  title: string;
  content: string;
  tags?: string[];
  source?: 'user' | 'assistant';
}

export interface UpdateMemoryInput {
  category?: MemoryCategory;
  title?: string;
  content?: string;
  tags?: string[];
}

export class MemoryStore {
  private db: DatabaseSync;
  private readonly dbPath: string;

  constructor(dbPath?: string) {
    this.dbPath = dbPath ?? path.resolve(process.cwd(), 'data', 'jarvis.sqlite');
    this.db = this.openDatabaseSafely(this.dbPath);
    this.initSchema();
  }

  private openDatabaseSafely(targetPath: string): DatabaseSync {
    if (targetPath !== ':memory:') {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    }

    try {
      const db = new DatabaseSync(targetPath);
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA integrity_check;');
      return db;
    } catch {
      // Recover safely from a corrupted local SQLite file by quarantining it
      if (targetPath !== ':memory:' && fs.existsSync(targetPath)) {
        const corruptBackup = `${targetPath}.corrupt-${Date.now()}`;
        try {
          fs.renameSync(targetPath, corruptBackup);
        } catch {
          fs.rmSync(targetPath, { force: true });
        }
      }
      const fresh = new DatabaseSync(targetPath);
      fresh.exec('PRAGMA journal_mode = WAL;');
      return fresh;
    }
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        source TEXT NOT NULL DEFAULT 'user',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_memories_category ON memories(category);
      CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories(updated_at DESC);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL,
        status TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activity_ts ON activity_logs(timestamp DESC);
    `);
  }

  private rowToMemory(row: Record<string, unknown>): MemoryEntry {
    let tags: string[] = [];
    try {
      const parsed = JSON.parse(String(row.tags_json ?? '[]'));
      if (Array.isArray(parsed)) {
        tags = parsed.filter((t): t is string => typeof t === 'string');
      }
    } catch {
      tags = [];
    }

    const cat = String(row.category);
    return {
      id: String(row.id),
      category: VALID_MEMORY_CATEGORIES.has(cat as MemoryCategory)
        ? (cat as MemoryCategory)
        : 'context',
      title: String(row.title),
      content: String(row.content),
      tags,
      source: row.source === 'assistant' ? 'assistant' : 'user',
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  private sanitizeTags(tags?: string[]): string[] {
    if (!Array.isArray(tags)) return [];
    const unique = new Set<string>();
    for (const t of tags) {
      const cleaned = String(t).trim().slice(0, 32);
      if (cleaned) unique.add(cleaned);
      if (unique.size >= 8) break;
    }
    return Array.from(unique);
  }

  listMemories(options?: { query?: string; category?: MemoryCategory; limit?: number }): MemoryEntry[] {
    const limit = Math.min(200, Math.max(1, options?.limit ?? 100));
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (options?.category && VALID_MEMORY_CATEGORIES.has(options.category)) {
      conditions.push('category = ?');
      params.push(options.category);
    }

    const trimmedQuery = options?.query?.trim();
    if (trimmedQuery) {
      const like = `%${trimmedQuery.toLowerCase()}%`;
      conditions.push('(LOWER(title) LIKE ? OR LOWER(content) LIKE ? OR LOWER(tags_json) LIKE ?)');
      params.push(like, like, like);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const stmt = this.db.prepare(
      `SELECT id, category, title, content, tags_json, source, created_at, updated_at
       FROM memories ${where}
       ORDER BY updated_at DESC
       LIMIT ?`
    );
    const rows = stmt.all(...params, limit) as Record<string, unknown>[];
    return rows.map((r) => this.rowToMemory(r));
  }

  getMemoryById(id: string): MemoryEntry | null {
    const stmt = this.db.prepare(
      'SELECT id, category, title, content, tags_json, source, created_at, updated_at FROM memories WHERE id = ?'
    );
    const row = stmt.get(id) as Record<string, unknown> | undefined;
    return row ? this.rowToMemory(row) : null;
  }

  createMemory(input: CreateMemoryInput): MemoryEntry {
    const category: MemoryCategory = VALID_MEMORY_CATEGORIES.has(input.category)
      ? input.category
      : 'context';
    const title = input.title.trim().slice(0, 140);
    const content = input.content.trim().slice(0, 2000);

    if (!title || !content) {
      throw new Error('Memory title and content are required.');
    }

    const sensitive = detectSensitiveData(`${title}\n${content}`);
    if (sensitive) {
      throw new Error(
        `Blocked saving sensitive data (${sensitive}). FELIX never stores API keys, passwords, or payment credentials in memory.`
      );
    }

    const tags = this.sanitizeTags(input.tags);
    const now = Date.now();
    const id = randomUUID();
    const source = input.source === 'assistant' ? 'assistant' : 'user';

    const stmt = this.db.prepare(
      `INSERT INTO memories (id, category, title, content, tags_json, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    stmt.run(id, category, title, content, JSON.stringify(tags), source, now, now);

    return {
      id,
      category,
      title,
      content,
      tags,
      source,
      createdAt: now,
      updatedAt: now,
    };
  }

  updateMemory(id: string, input: UpdateMemoryInput): MemoryEntry | null {
    const existing = this.getMemoryById(id);
    if (!existing) return null;

    const category: MemoryCategory =
      input.category && VALID_MEMORY_CATEGORIES.has(input.category)
        ? input.category
        : existing.category;
    const title = (input.title !== undefined ? input.title : existing.title).trim().slice(0, 140);
    const content = (input.content !== undefined ? input.content : existing.content)
      .trim()
      .slice(0, 2000);
    const tags = input.tags !== undefined ? this.sanitizeTags(input.tags) : existing.tags;

    if (!title || !content) {
      throw new Error('Memory title and content cannot be empty.');
    }

    const sensitive = detectSensitiveData(`${title}\n${content}`);
    if (sensitive) {
      throw new Error(
        `Blocked saving sensitive data (${sensitive}). FELIX never stores API keys, passwords, or payment credentials in memory.`
      );
    }

    const now = Date.now();
    const stmt = this.db.prepare(
      `UPDATE memories
       SET category = ?, title = ?, content = ?, tags_json = ?, updated_at = ?
       WHERE id = ?`
    );
    stmt.run(category, title, content, JSON.stringify(tags), now, id);

    return {
      ...existing,
      category,
      title,
      content,
      tags,
      updatedAt: now,
    };
  }

  deleteMemory(id: string): boolean {
    const stmt = this.db.prepare('DELETE FROM memories WHERE id = ?');
    const result = stmt.run(id);
    return Number(result.changes) > 0;
  }

  clearMemories(): number {
    const stmt = this.db.prepare('DELETE FROM memories');
    const result = stmt.run();
    return Number(result.changes);
  }

  getPromptMemories(capabilities: CapabilitySettings, limit = 12): MemoryEntry[] {
    if (!capabilities.memoryEnabled) return [];
    const allowed: MemoryCategory[] = [];
    if (capabilities.memoryCategories.preference) allowed.push('preference');
    if (capabilities.memoryCategories.project) allowed.push('project');
    if (capabilities.memoryCategories.context) allowed.push('context');
    if (allowed.length === 0) return [];

    const placeholders = allowed.map(() => '?').join(', ');
    const stmt = this.db.prepare(
      `SELECT id, category, title, content, tags_json, source, created_at, updated_at
       FROM memories
       WHERE category IN (${placeholders})
       ORDER BY updated_at DESC
       LIMIT ?`
    );
    const rows = stmt.all(...allowed, limit) as Record<string, unknown>[];
    return rows.map((r) => this.rowToMemory(r));
  }

  getCapabilities(): CapabilitySettings {
    const stmt = this.db.prepare('SELECT value_json FROM settings WHERE key = ?');
    const row = stmt.get('capabilities') as { value_json?: string } | undefined;
    if (!row?.value_json) {
      return structuredClone(DEFAULT_CAPABILITY_SETTINGS);
    }
    try {
      const parsed = JSON.parse(row.value_json) as Partial<CapabilitySettings>;
      return {
        screenVisionEnabled:
          typeof parsed.screenVisionEnabled === 'boolean'
            ? parsed.screenVisionEnabled
            : DEFAULT_CAPABILITY_SETTINGS.screenVisionEnabled,
        computerControlEnabled:
          typeof parsed.computerControlEnabled === 'boolean'
            ? parsed.computerControlEnabled
            : DEFAULT_CAPABILITY_SETTINGS.computerControlEnabled,
        memoryEnabled:
          typeof parsed.memoryEnabled === 'boolean'
            ? parsed.memoryEnabled
            : DEFAULT_CAPABILITY_SETTINGS.memoryEnabled,
        memoryCategories: {
          preference:
            typeof parsed.memoryCategories?.preference === 'boolean'
              ? parsed.memoryCategories.preference
              : DEFAULT_CAPABILITY_SETTINGS.memoryCategories.preference,
          project:
            typeof parsed.memoryCategories?.project === 'boolean'
              ? parsed.memoryCategories.project
              : DEFAULT_CAPABILITY_SETTINGS.memoryCategories.project,
          context:
            typeof parsed.memoryCategories?.context === 'boolean'
              ? parsed.memoryCategories.context
              : DEFAULT_CAPABILITY_SETTINGS.memoryCategories.context,
        },
      };
    } catch {
      return structuredClone(DEFAULT_CAPABILITY_SETTINGS);
    }
  }

  saveCapabilities(next: Partial<CapabilitySettings>): CapabilitySettings {
    const current = this.getCapabilities();
    const merged: CapabilitySettings = {
      screenVisionEnabled:
        typeof next.screenVisionEnabled === 'boolean'
          ? next.screenVisionEnabled
          : current.screenVisionEnabled,
      computerControlEnabled:
        typeof next.computerControlEnabled === 'boolean'
          ? next.computerControlEnabled
          : current.computerControlEnabled,
      memoryEnabled:
        typeof next.memoryEnabled === 'boolean' ? next.memoryEnabled : current.memoryEnabled,
      memoryCategories: {
        preference:
          typeof next.memoryCategories?.preference === 'boolean'
            ? next.memoryCategories.preference
            : current.memoryCategories.preference,
        project:
          typeof next.memoryCategories?.project === 'boolean'
            ? next.memoryCategories.project
            : current.memoryCategories.project,
        context:
          typeof next.memoryCategories?.context === 'boolean'
            ? next.memoryCategories.context
            : current.memoryCategories.context,
      },
    };

    const stmt = this.db.prepare(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    );
    stmt.run('capabilities', JSON.stringify(merged), Date.now());
    return merged;
  }

  logActivity(input: {
    category: ActivityCategory;
    title: string;
    detail: string;
    status: ActivityStatus;
  }): ActivityLogEntry {
    const entry: ActivityLogEntry = {
      id: randomUUID(),
      category: input.category,
      title: input.title.trim().slice(0, 140),
      detail: input.detail.trim().slice(0, 600),
      status: input.status,
      timestamp: Date.now(),
    };

    const stmt = this.db.prepare(
      `INSERT INTO activity_logs (id, category, title, detail, status, timestamp)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    stmt.run(entry.id, entry.category, entry.title, entry.detail, entry.status, entry.timestamp);

    // Keep audit log bounded to latest 250 entries
    this.db.exec(`
      DELETE FROM activity_logs
      WHERE id NOT IN (
        SELECT id FROM activity_logs ORDER BY timestamp DESC LIMIT 250
      )
    `);

    return entry;
  }

  listActivities(limit = 60): ActivityLogEntry[] {
    const bounded = Math.min(200, Math.max(1, limit));
    const stmt = this.db.prepare(
      `SELECT id, category, title, detail, status, timestamp
       FROM activity_logs
       ORDER BY timestamp DESC
       LIMIT ?`
    );
    const rows = stmt.all(bounded) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      category: String(r.category) as ActivityCategory,
      title: String(r.title),
      detail: String(r.detail),
      status: String(r.status) as ActivityStatus,
      timestamp: Number(r.timestamp),
    }));
  }

  clearActivities(): number {
    const result = this.db.prepare('DELETE FROM activity_logs').run();
    return Number(result.changes);
  }

  close(): void {
    this.db.close();
  }
}

let sharedStore: MemoryStore | null = null;

export function getSharedMemoryStore(): MemoryStore {
  if (!sharedStore) {
    const customPath = process.env.JARVIS_DB_PATH?.trim();
    sharedStore = new MemoryStore(customPath || undefined);
  }
  return sharedStore;
}
