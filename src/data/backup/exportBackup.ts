import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { captureLocalBackup } from './backupService';
import { previewLocalBackup } from './localBackup';

export type BackupExportResult =
  | { status: 'saved'; recordCount: number }
  | { status: 'cancelled' | 'unavailable' | 'failed' | 'partial' };

export type BackupFilePort = {
  chooseDirectory: () => Promise<{ granted: false } | { granted: true; directoryUri: string }>;
  createFile: (directory: string, name: string, mimeType: string) => Promise<string>;
  write: (uri: string, text: string) => Promise<void>;
  read: (uri: string) => Promise<string>;
  remove: (uri: string) => Promise<void>;
};

// Called only after explicit confirmation. Never logs contents or URI.
// SAF chooses the destination; the provider controls extension/collision naming.
export async function exportBackupWithPort(
  port: BackupFilePort,
  capture: () => string = captureLocalBackup,
  encode: (text: string) => Promise<string> = async text => text,
): Promise<BackupExportResult> {
  let createdUri: string | null = null;
  try {
    const text = capture();
    const preview = previewLocalBackup(text);
    const output = await encode(text);
    const directory = await port.chooseDirectory();
    if (!directory.granted) return { status: 'cancelled' };
    const name = 'WeekFlow-respaldo-' + preview.createdAt.replace(/[:.]/g, '-');
    createdUri = await port.createFile(directory.directoryUri, name, 'application/json');
    await port.write(createdUri, output);
    if (await port.read(createdUri) !== output) throw new Error('Backup verification failed');
    return { status: 'saved', recordCount: preview.recordCount };
  } catch {
    if (createdUri !== null) {
      try { await port.remove(createdUri); } catch { return { status: 'partial' }; }
    }
    return { status: 'failed' };
  }
}

export async function exportAndroidBackup(encode?: (text: string) => Promise<string>): Promise<BackupExportResult> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 30) {
    return { status: 'unavailable' };
  }
  const saf = FileSystem.StorageAccessFramework;
  return exportBackupWithPort({
    chooseDirectory: () => saf.requestDirectoryPermissionsAsync(),
    createFile: (directory, name, mimeType) => saf.createFileAsync(directory, name, mimeType),
    write: (uri, text) => FileSystem.writeAsStringAsync(uri, text),
    read: uri => FileSystem.readAsStringAsync(uri),
    remove: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
  }, captureLocalBackup, encode);
}
