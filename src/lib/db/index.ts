import * as SQLite from 'expo-sqlite';

const DB_NAME = 'kami.db';
const SCHEMA_VERSION = 1;

/** Ordered, append-only migrations. Never edit a shipped step — add a new one. */
const MIGRATIONS: Record<number, string> = {
  1: `
    CREATE TABLE items (
      id TEXT PRIMARY KEY NOT NULL,
      url TEXT NOT NULL,
      canonical_url TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      site_name TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'blog',
      word_count INTEGER NOT NULL DEFAULT 0,
      reading_minutes INTEGER NOT NULL DEFAULT 0,
      excerpt TEXT NOT NULL DEFAULT '',
      content_html TEXT NOT NULL DEFAULT '',
      hero_image TEXT,
      published TEXT,
      saved_at INTEGER NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      favorited INTEGER NOT NULL DEFAULT 0,
      folder_id TEXT,
      note TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      highlights_json TEXT NOT NULL DEFAULT '[]',
      pending INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX items_saved_at ON items (saved_at DESC, id DESC);
    CREATE INDEX items_archived ON items (archived, saved_at DESC);
    CREATE TABLE folders (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL
    );
    CREATE TABLE progress (
      item_id TEXT PRIMARY KEY NOT NULL,
      value REAL NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      item_id TEXT,
      payload_json TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      failed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX outbox_item ON outbox (item_id);
    CREATE TABLE meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `,
};

async function migrate(db: SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= SCHEMA_VERSION) return;
  await db.execAsync('PRAGMA journal_mode = WAL');
  while (version < SCHEMA_VERSION) {
    version += 1;
    const sql = MIGRATIONS[version];
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${version}`);
    });
  }
}

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

/** The app database; opened and migrated once. */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  opening ??= SQLite.openDatabaseAsync(DB_NAME).then(async (db) => {
    await migrate(db);
    return db;
  });
  return opening;
}

/* ---------- change notifications ---------- */

type Listener = () => void;
const listeners = new Set<Listener>();

/** Subscribe to any local data change (items, folders, outbox). Returns an unsubscribe fn. */
export function onDbChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyDbChange() {
  for (const fn of listeners) fn();
}

/* ---------- meta (small key/value in the same db) ---------- */

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  return (await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key))?.value ?? null;
}

export async function setMeta(key: string, value: string) {
  const db = await getDb();
  await db.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  notifyDbChange();
}

/** Wipe every user table (sign-out / account switch). */
export async function clearAllData() {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM items; DELETE FROM folders; DELETE FROM progress; DELETE FROM outbox; DELETE FROM meta;');
  });
  notifyDbChange();
}
