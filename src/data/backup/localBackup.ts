// Local, versioned export format. No I/O, network, credentials or automatic restore.
export const BACKUP_FORMAT = 'weekflow-local-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_MAX_CHARS = 2_000_000;
export const BACKUP_KEYS = [
  'user-profile', 'day-live-state', 'week-state', 'week-window-v1',
  'brain-confirmed-weekly-plan-v1', 'brain-confirmed-weekly-plan-next-v1',
  'brain-daily-energy-v1', 'habits-state', 'move-history', 'move-preferences',
  'move-feedback-notes-v1', 'food-history', 'food-pantry', 'food-preferences',
  'food-shopping', 'food-prepared',
] as const;

export type BackupKey = typeof BACKUP_KEYS[number];
export type BackupEntry = { key: BackupKey; value: unknown };
export type LocalBackup = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  entries: BackupEntry[];
};
type RecordValue = Record<string, unknown>;

const keySet: ReadonlySet<string> = new Set(BACKUP_KEYS);
const arrayKeys: ReadonlySet<string> = new Set([
  'move-history', 'move-feedback-notes-v1', 'food-history', 'food-pantry',
  'food-shopping', 'food-prepared',
]);
function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function exactKeys(value: RecordValue, keys: string[]) {
  return Object.keys(value).length === keys.length && keys.every(k =>
    Object.prototype.hasOwnProperty.call(value, k));
}

// Structural validation for export/preview only. Never use this as a
// sufficient semantic validator for writing untrusted imported records.
function expectedShape(key: BackupKey, value: unknown): boolean {
  if (arrayKeys.has(key)) return Array.isArray(value) && value.every(record);
  if (!record(value)) return false;
  if (key === 'user-profile') return typeof value.name === 'string' && typeof value.scheduleName === 'string';
  if (key === 'day-live-state') return typeof value.energy === 'string' && record(value.settings);
  if (key === 'week-state') return Array.isArray(value.shifts) && Array.isArray(value.importantMoments);
  if (key === 'week-window-v1') return typeof value.currentMonday === 'string';
  if (key === 'habits-state') return Array.isArray(value.habits) && Array.isArray(value.completions);
  if (key.startsWith('brain-confirmed-weekly-plan')) return value.status === 'confirmed' && typeof value.weekStart === 'string' && Array.isArray(value.slots);
  return true;
}

function validateTree(value: unknown, depth = 0): void {
  if (depth > 32) throw new Error('Backup nesting exceeds limit');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (Array.isArray(value)) {
    for (const item of value) validateTree(item, depth + 1);
    return;
  }
  if (!record(value)) throw new Error('Backup contains non-JSON data');
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      throw new Error('Backup contains unsupported property');
    }
    validateTree(value[key], depth + 1);
  }
}

export function parseLocalBackup(text: string): LocalBackup {
  if (typeof text !== 'string' || !text.length || text.length > BACKUP_MAX_CHARS) {
    throw new Error('Backup size invalid');
  }
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('Backup JSON invalid'); }
  if (!record(raw) || !exactKeys(raw, ['format','version','createdAt','entries'])
      || raw.format !== BACKUP_FORMAT || raw.version !== BACKUP_VERSION
      || typeof raw.createdAt !== 'string' || !Number.isFinite(Date.parse(raw.createdAt))
      || new Date(raw.createdAt).toISOString() !== raw.createdAt
      || !Array.isArray(raw.entries) || raw.entries.length === 0
      || raw.entries.length > BACKUP_KEYS.length) {
    throw new Error('Unsupported backup format');
  }
  const seen = new Set<string>();
  const entries: BackupEntry[] = [];
  for (const item of raw.entries) {
    if (!record(item) || !exactKeys(item, ['key','value'])
        || typeof item.key !== 'string' || !keySet.has(item.key) || seen.has(item.key)) {
      throw new Error('Backup record invalid');
    }
    const key = item.key as BackupKey;
    if (!expectedShape(key, item.value)) throw new Error('Backup record shape invalid');
    validateTree(item.value);
    seen.add(key);
    entries.push({ key, value: item.value });
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: raw.createdAt, entries };
}

export function createLocalBackup(entries: readonly BackupEntry[], now = new Date()): string {
  // Reject invalid values before JSON.stringify can silently normalize them.
  for (const entry of entries) validateTree(entry.value);
  const text = JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION,
    createdAt: now.toISOString(), entries });
  parseLocalBackup(text);
  return text;
}

export function previewLocalBackup(text: string) {
  const backup = parseLocalBackup(text);
  // Preview never returns personal record contents to UI or telemetry.
  return { version: backup.version, createdAt: backup.createdAt, recordCount: backup.entries.length,
    keys: backup.entries.map(entry => entry.key) };
}
