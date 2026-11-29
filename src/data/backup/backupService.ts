import { sqliteStateStore } from '../local/sqlite/SQLiteStateStore';
import { BACKUP_KEYS, createLocalBackup, type BackupEntry } from './localBackup';

type BackupReader = { read<T>(key: string): T | null };

// Raw canonical keys, not application loaders that can roll weeks forward
// or migrate and save data while preparing a backup. Null plan tombstones
// and missing records are omitted. No credentials or active timers.
export function captureLocalBackup(reader: BackupReader = sqliteStateStore, now = new Date()): string {
  const entries: BackupEntry[] = [];
  for (const key of BACKUP_KEYS) {
    const value = reader.read<unknown>(key);
    if (value !== null) entries.push({ key, value });
  }
  return createLocalBackup(entries, now);
}
