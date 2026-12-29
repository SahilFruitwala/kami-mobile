import * as SQLite from 'expo-sqlite';

const DB_NAME = 'kami.db';
const SCHEMA_VERSION = 5;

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
  // Server-owned Tidy lifecycle, so the reader can offer "Retry clean-up" / "Restore original" offline-aware.
  2: `
    ALTER TABLE items ADD COLUMN tidy_state TEXT;
    ALTER TABLE items ADD COLUMN has_original INTEGER NOT NULL DEFAULT 0;
  `,
  // Reading lists. `position` keeps the server's order (oldest first); the articles are a JSON array of ids in reading order.
  3: `
    CREATE TABLE collections (
      id TEXT PRIMARY KEY NOT NULL,
      position INTEGER NOT NULL,
      name TEXT NOT NULL,
      is_up_next INTEGER NOT NULL DEFAULT 0,
      article_ids_json TEXT NOT NULL DEFAULT '[]'
    );
  `,
  // `tried`: the write was sent at least once, so the server may have it even if no answer came.
  // Then another go for writes parked over a limit the app now keeps to (JavaScript counts an emoji as two characters,
  // SQLite as one, hence half the limits), and for those that waited behind one.
  4: `
    ALTER TABLE outbox ADD COLUMN tried INTEGER NOT NULL DEFAULT 0;
    UPDATE outbox SET tried = 1 WHERE kind = 'item.upsert';
    UPDATE outbox SET failed = 0, attempts = 0, last_error = NULL WHERE failed = 1 AND (
      kind = 'item.upsert'
      OR last_error LIKE 'Waiting for %'
      OR (kind IN ('folder.add', 'folder.rename') AND length(json_extract(payload_json, '$.name')) > 16)
      OR (kind = 'item.patch' AND (
        json_array_length(payload_json, '$.patch.tagOps') > 50
        OR json_array_length(payload_json, '$.patch.highlightOps') > 50
        OR EXISTS (SELECT 1 FROM json_each(outbox.payload_json, '$.patch.highlightOps') AS o WHERE length(json_extract(o.value, '$.highlight.text')) > 400)
        OR EXISTS (SELECT 1 FROM json_each(outbox.payload_json, '$.patch.highlights') AS h WHERE length(json_extract(h.value, '$.text')) > 400)
      ))
    );
  `,
  // Article text gets a table of its own. Inside `items`, SQLite had to walk through every article's whole text to read
  // the columns stored after it, so each list, count and search read the entire library from disk. (Hence html last.)
  // The triggers keep the text with its article, whichever way that is deleted or renamed.
  5: `
    CREATE TABLE item_bodies (
      item_id TEXT PRIMARY KEY NOT NULL,
      chars INTEGER NOT NULL,
      html TEXT NOT NULL
    );
    INSERT INTO item_bodies (item_id, chars, html) SELECT id, length(content_html), content_html FROM items WHERE content_html != '';
    ALTER TABLE items DROP COLUMN content_html;
    CREATE TRIGGER items_deleted AFTER DELETE ON items BEGIN
      DELETE FROM item_bodies WHERE item_id = OLD.id;
    END;
    CREATE TRIGGER items_renamed AFTER UPDATE OF id ON items WHEN OLD.id != NEW.id BEGIN
      UPDATE OR REPLACE item_bodies SET item_id = NEW.id WHERE item_id = OLD.id;
    END;
    DROP INDEX items_archived;
    CREATE INDEX items_archived ON items (archived, saved_at DESC, id DESC);
  `,
};

/** Exported for tests. */
export async function migrate(db: SQLite.SQLiteDatabase) {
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

export type Db = SQLite.SQLiteDatabase;

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

/** The app database; opened and migrated once. */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  opening ??= SQLite.openDatabaseAsync(DB_NAME).then(async (db) => {
    await migrate(db);
    return db;
  });
  return opening;
}

let lastTransaction: Promise<unknown> = Promise.resolve();

/**
 * Run `task` in a transaction, after any other one has finished. The app shares one connection, where a
 * second BEGIN fails and rolls the first one back; and a read-then-write must not see a half-done change.
 * Never call it from inside a task.
 */
export function transaction<T>(task: (db: Db) => Promise<T>): Promise<T> {
  const run = lastTransaction.then(async () => {
    const db = await getDb();
    let result: T | undefined;
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
    return result as T;
  });
  lastTransaction = run.catch(() => undefined);
  return run;
}

/* ---------- change notifications ---------- */

/** What a change notification can name; listeners only re-run for what they read. `bodies` is the articles' text. */
export type DbTable = 'items' | 'bodies' | 'folders' | 'progress' | 'outbox' | 'meta' | 'collections';
export const ALL_TABLES: readonly DbTable[] = ['items', 'bodies', 'folders', 'progress', 'outbox', 'meta', 'collections'];

type Listener = { fn: () => void; tables: readonly DbTable[] };
const listeners = new Set<Listener>();

/** Subscribe to changes in `tables` (default: any table). Returns an unsubscribe fn. */
export function onDbChange(fn: () => void, tables: readonly DbTable[] = ALL_TABLES): () => void {
  const listener = { fn, tables };
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tell subscribers that rows in `tables` changed. */
export function notifyDbChange(tables: readonly DbTable[]) {
  if (!tables.length) return;
  for (const l of listeners) if (l.tables.some((t) => tables.includes(t))) l.fn();
}

/* ---------- meta (small key/value in the same db) ---------- */

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  return (await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key))?.value ?? null;
}

export async function setMeta(key: string, value: string) {
  const db = await getDb();
  await db.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  notifyDbChange(['meta']);
}

/** Wipe every user table (sign-out / account switch). */
export async function clearAllData() {
  await transaction((db) =>
    db.execAsync('DELETE FROM items; DELETE FROM folders; DELETE FROM progress; DELETE FROM outbox; DELETE FROM meta; DELETE FROM collections;'),
  );
  notifyDbChange(ALL_TABLES);
}
