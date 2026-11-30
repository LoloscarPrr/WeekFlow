import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { BACKUP_MAX_CHARS, previewLocalBackup } from './localBackup';

export const BACKUP_MAX_BYTES = BACKUP_MAX_CHARS * 3;
type Preview = ReturnType<typeof previewLocalBackup>;
export type BackupReviewResult =
  | { status: 'preview'; preview: Preview }
  | { status: 'cancelled' | 'unavailable' | 'too-large' | 'invalid' | 'failed' | 'cleanup-failed' };

type FileInfo = { exists: false } | { exists: true; isDirectory: boolean; size: number };
export type BackupReviewPort = {
  pick: () => Promise<{ uri: string; size?: number } | null>;
  info: (uri: string) => Promise<FileInfo>;
  createScratch: () => Promise<string>;
  copy: (source: string, destination: string) => Promise<void>;
  read: (uri: string) => Promise<string>;
  removeScratch: (uri: string) => Promise<void>;
};

function validSize(size: number, maxBytes: number) {
  return Number.isSafeInteger(size) && size > 0 && size <= maxBytes;
}

// Read-only inspection. No SQLite access, no imported personal values returned.
export type BackupReviewEncoding = { maxBytes: number; maxChars: number; decode: (text: string) => Promise<string> };
export async function reviewBackupWithPort(port: BackupReviewPort, inspect?: (text: string) => void, encoding?: BackupReviewEncoding): Promise<BackupReviewResult> {
  const maxBytes = encoding?.maxBytes ?? BACKUP_MAX_BYTES;
  const maxChars = encoding?.maxChars ?? BACKUP_MAX_CHARS;
  let scratch: string | null = null;
  let inspectedText: string | null = null;
  let result: BackupReviewResult = { status: 'failed' };
  try {
    const selected = await port.pick();
    if (!selected) return { status: 'cancelled' };
    if (!/^(content:\/\/|file:\/\/\/)/.test(selected.uri)) return { status: 'invalid' };
    if (selected.size !== undefined && !validSize(selected.size,maxBytes)) return { status: 'too-large' };
    const source = await port.info(selected.uri);
    if (!source.exists || source.isDirectory) return { status: 'invalid' };
    if (!validSize(source.size,maxBytes)) return { status: 'too-large' };

    scratch = await port.createScratch();
    const copy = scratch + '/review.json';
    await port.copy(selected.uri, copy);
    const copied = await port.info(copy);
    if (!copied.exists || copied.isDirectory) result = { status: 'failed' };
    else if (!validSize(copied.size,maxBytes)) result = { status: 'too-large' };
    else if (copied.size !== source.size) result = { status: 'failed' };
    else {
      const text = await port.read(copy);
      if (text.length > maxChars) result = { status: 'too-large' };
      else {
        try {
          const decoded = encoding ? await encoding.decode(text) : text;
          result = { status: 'preview', preview: previewLocalBackup(decoded) }; inspectedText = decoded;
        }
        catch { result = { status: 'invalid' }; }
      }
    }
  } catch {
    result = { status: 'failed' };
  } finally {
    // Never delete the source chosen by the user.
    if (scratch !== null) {
      try { await port.removeScratch(scratch); }
      catch { result = { status: 'cleanup-failed' }; }
    }
  }
  // Hand the exact reviewed text to the caller only after successful cleanup.
  if (result.status === 'preview' && inspectedText !== null && inspect) {
    try { inspect(inspectedText); } catch { return { status: 'failed' }; }
  }
  return result;
}

export async function reviewAndroidBackup(inspect?: (text: string) => void, encoding?: BackupReviewEncoding): Promise<BackupReviewResult> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 30) {
    return { status: 'unavailable' };
  }
  return reviewBackupWithPort({
    pick: async () => {
      const selection = await DocumentPicker.getDocumentAsync({
        type: '*/*', multiple: false, copyToCacheDirectory: false,
      });
      if (selection.canceled) return null;
      if (selection.assets.length !== 1) throw new Error('Expected one document');
      const { uri, size } = selection.assets[0];
      return { uri, size };
    },
    info: uri => FileSystem.getInfoAsync(uri),
    createScratch: async () => {
      if (!FileSystem.cacheDirectory) throw new Error('Cache unavailable');
      const dir = FileSystem.cacheDirectory + 'weekflow-backup-review-' +
        Date.now() + '-' + Math.random().toString(36).slice(2);
      await FileSystem.makeDirectoryAsync(dir, { intermediates: false });
      return dir;
    },
    copy: (from, to) => FileSystem.copyAsync({ from, to }),
    read: uri => FileSystem.readAsStringAsync(uri),
    removeScratch: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
  }, inspect, encoding);
}
