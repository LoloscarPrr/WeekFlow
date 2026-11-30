import type { prepareCoreRestore, prepareCheckpointUndo } from './coreRestore';
import type { BackupExportResult } from './exportBackup';

type Plan = ReturnType<typeof prepareCoreRestore>;
type Undo = ReturnType<typeof prepareCheckpointUndo>;
type RestoreResult = 'applied' | 'undone' | 'conflict' | 'cancelled' | 'blocked' | 'backup-failed' | 'failed';
export type RestoreOutcome = { status: RestoreResult; remindersPending: boolean };
type RestorePorts = {
  stillActive: () => boolean;
  exportBefore: () => Promise<BackupExportResult>;
  reconcile: () => Promise<unknown>;
  onCommitted?: () => void;
};

async function afterCommit(status: 'applied' | 'undone', ports: Pick<RestorePorts,'reconcile'|'onCommitted'>): Promise<RestoreOutcome> {
  try { ports.onCommitted?.(); } catch { /* Data is already committed. */ }
  try { await ports.reconcile(); return {status,remindersPending:false}; }
  catch { return {status,remindersPending:true}; }
}
function outcome(status: RestoreResult): RestoreOutcome { return {status,remindersPending:false}; }

// Confirmation belongs to the exact prepared operation. An external backup
// must finish and pass readback verification before replacing existing rows.
export async function executePreparedRestore(plan: Plan, confirmed: boolean, ports: RestorePorts): Promise<RestoreOutcome> {
  if (!confirmed || !ports.stillActive()) return outcome('cancelled');
  try {
    if (plan.summary.existingGroups > 0) {
      const backup = await ports.exportBefore();
      if (backup.status !== 'saved') return outcome(backup.status === 'cancelled' ? 'cancelled' : 'backup-failed');
    }
    if (!ports.stillActive()) return outcome('cancelled');
    const status = plan.apply(true);
    if (status !== 'applied') return outcome(status);
  } catch { return outcome('failed'); }
  return afterCommit('applied',ports);
}
export async function executePreparedUndo(plan: Undo, confirmed: boolean, ports: Pick<RestorePorts,'stillActive'|'reconcile'|'onCommitted'>): Promise<RestoreOutcome> {
  if (!confirmed || !ports.stillActive()) return outcome('cancelled');
  try {
    const status=plan.undo(true);
    if (status!=='undone') return outcome(status);
  } catch { return outcome('failed'); }
  return afterCommit('undone',ports);
}
