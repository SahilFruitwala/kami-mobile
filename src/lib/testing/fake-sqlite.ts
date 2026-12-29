/**
 * Stand-in for `expo-sqlite` in tests, over Node's own SQLite, so migrations and queries really run:
 * `jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'))`.
 */
type Value = string | number | null;
type Statement = { all(...args: Value[]): unknown[]; get(...args: Value[]): unknown; run(...args: Value[]): { changes: number } };
type Database = { exec(sql: string): void; prepare(sql: string): Statement };

const { DatabaseSync } = (process as unknown as { getBuiltinModule(id: string): { DatabaseSync: new (path: string) => Database } }).getBuiltinModule('node:sqlite');

const flat = (args: (Value | Value[])[]) => args.flat() as Value[];

export async function openDatabaseAsync() {
  const db = new DatabaseSync(':memory:');
  const self = {
    execAsync: async (sql: string) => db.exec(sql),
    getAllAsync: async (sql: string, ...args: (Value | Value[])[]) => db.prepare(sql).all(...flat(args)),
    getFirstAsync: async (sql: string, ...args: (Value | Value[])[]) => db.prepare(sql).get(...flat(args)) ?? null,
    runAsync: async (sql: string, ...args: (Value | Value[])[]) => db.prepare(sql).run(...flat(args)),
    prepareAsync: async (sql: string) => {
      const statement = db.prepare(sql);
      return { executeAsync: async (args: Value[]) => statement.run(...args), finalizeAsync: async () => undefined };
    },
    // Same as the real one: a second BEGIN fails, and the ROLLBACK then undoes the first transaction.
    withTransactionAsync: async (task: () => Promise<void>) => {
      try {
        db.exec('BEGIN');
        await task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return self;
}
