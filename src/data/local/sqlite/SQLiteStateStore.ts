import * as SQLite from 'expo-sqlite';
import {
  currentDatabaseVersion,
  pendingDatabaseMigrations,
} from '@/src/data/migrations/databaseSchema';

// Never attach row contents, database paths or identifiers to errors.
export class LocalDataIntegrityError extends Error {
  constructor() {
    super('WeekFlow local data could not be verified.');
    this.name = 'LocalDataIntegrityError';
  }
}

function parseStoredValue(value: string): unknown {
  try {
    if (typeof value !== 'string') throw new Error();
    return JSON.parse(value);
  } catch {
    throw new LocalDataIntegrityError();
  }
}

function encodeValue(value: unknown): string {
  const encoded = JSON.stringify(value);
  if (typeof encoded !== 'string') throw new LocalDataIntegrityError();
  return encoded;
}

export class SQLiteStateStore {
  private connection: SQLite.SQLiteDatabase | null = null;
  private schemaReady = false;

  constructor(private readonly databaseName = 'weekflow.db') {}

  private get db(): SQLite.SQLiteDatabase {
    if (!this.connection) {
      const databaseName = this.databaseName;
      this.connection = SQLite.openDatabaseSync(databaseName);
    }
    return this.connection;
  }

  private ensureSchema() {
    if (this.schemaReady) return;
    const row = this.db.getFirstSync<{ user_version: number }>('PRAGMA user_version;');
    const currentVersion = row?.user_version;
    if (typeof currentVersion !== 'number' || !Number.isInteger(currentVersion)
        || currentVersion < 0 || currentVersion > currentDatabaseVersion) {
      throw new LocalDataIntegrityError();
    }
    const pending = pendingDatabaseMigrations(currentVersion);
    if (pending.length) {
      this.db.withTransactionSync(() => {
        for (const migration of pending) {
          this.db.execSync(migration.sql);
          this.db.execSync(`PRAGMA user_version = ${migration.version};`);
        }
      });
    }
    this.schemaReady = true;
  }

  // Read-only JSON integrity check after normal schema initialization.
  // No repair, deletion, data export or telemetry. Missing rows remain valid.
  verifyIntegrity(): boolean {
    try {
      this.ensureSchema();
      for (const row of this.db.getAllSync<{ value: string }>('SELECT value FROM weekflow_state;')) {
        parseStoredValue(row.value);
      }
      return true;
    } catch {
      return false;
    }
  }

  // Keep missing rows distinct from a stored JSON null, for conflict checks.
  readRaw(key: string): string | null {
    this.ensureSchema();
    const row = this.db.getFirstSync<{ value: string }>(
      'SELECT value FROM weekflow_state WHERE key = ? LIMIT 1;',
      key,
    );
    if (row === null) return null;
    parseStoredValue(row.value);
    return row.value;
  }

  read<T>(key: string): T | null {
    const raw = this.readRaw(key);
    return raw === null ? null : parseStoredValue(raw) as T;
  }

  // Compare all captured values and change all rows in a single transaction.
  // Null raw means an absent row, not JSON null. Never bypass the JSON guard.
  compareAndSwapRawBatch(
    expected: ReadonlyArray<{ key: string; raw: string | null }>,
    changes: ReadonlyArray<{ key: string; raw: string | null }>,
  ): boolean {
    this.ensureSchema();
    const checks = new Set(expected.map(entry => entry.key));
    const targets = new Set(changes.map(entry => entry.key));
    if (checks.size !== expected.length || targets.size !== changes.length ||
        changes.some(entry => !checks.has(entry.key))) throw new LocalDataIntegrityError();
    for (const entry of changes) if (entry.raw !== null) parseStoredValue(entry.raw);
    let applied = false;
    this.db.withTransactionSync(() => {
      if (expected.some(entry => this.readRaw(entry.key) !== entry.raw)) return;
      const now = new Date().toISOString();
      for (const entry of changes) {
        if (entry.raw === null) {
          this.db.runSync('DELETE FROM weekflow_state WHERE key = ?;', entry.key);
        } else {
          this.db.runSync(
            `INSERT INTO weekflow_state (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
            entry.key, entry.raw, now,
          );
        }
      }
      applied = true;
    });
    return applied;
  }

  // Validate the existing row inside the same transaction as the mutation,
  // including callers that never read it first.
  private assertWritable(key: string) {
    this.read<unknown>(key);
  }

  write(key: string, value: unknown) {
    this.writeBatch([{ key, value }]);
  }

  writeBatch(entries: ReadonlyArray<{ key: string; value: unknown }>) {
    if (!entries.length) return;
    this.ensureSchema();
    const encoded = entries.map(entry => ({ key: entry.key, value: encodeValue(entry.value) }));
    const now = new Date().toISOString();
    this.db.withTransactionSync(() => {
      for (const entry of encoded) this.assertWritable(entry.key);
      for (const entry of encoded) {
        this.db.runSync(
          `INSERT INTO weekflow_state (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
          entry.key,
          entry.value,
          now,
        );
      }
    });
  }

  delete(key: string) {
    this.ensureSchema();
    this.db.withTransactionSync(() => {
      this.assertWritable(key);
      this.db.runSync('DELETE FROM weekflow_state WHERE key = ?;', key);
    });
  }
}

export const sqliteStateStore = new SQLiteStateStore();
