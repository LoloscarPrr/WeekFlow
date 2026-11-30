import { parseLocalBackup } from './localBackup';
import { WELLNESS_RESTORE_KEYS, validWellnessRecord } from './wellnessRestoreValidation';
import { PLANNING_RESTORE_KEYS, preparePlanningRecord } from './planningRestoreValidation';
import { isLocalDateKey, mondayBasedDay, parseLocalDateKey } from '../../domain/services/calendarDate';
import { addWeek, mondayKey } from '../../domain/services/weekWindow';

export const RESTORE_CHECKPOINT_KEY = 'restore-checkpoint-v1';
const CORE = ['user-profile', 'week-state', 'week-window-v1'] as const;
const SCHEDULE_GUARDS = ['brain-confirmed-weekly-plan-v1', 'brain-confirmed-weekly-plan-next-v1',
  'move-active-session', 'move-runtime-v1', 'day-live-state'] as const;
type Scope = 'profile' | 'schedule' | 'profile-and-schedule' | 'wellness' | 'planning-review' | 'combined';
const RESTORE_KEYS: readonly string[] = [...CORE,...WELLNESS_RESTORE_KEYS,...PLANNING_RESTORE_KEYS];
type Row = { key: string; raw: string | null };
export type RestoreStore = {
  readRaw(key: string): string | null;
  compareAndSwapRawBatch(expected: readonly Row[], changes: readonly Row[]): boolean;
};
type ObjectValue = Record<string, unknown>;
type Checkpoint = { version: 1; createdAt: string; before: Row[]; after: Row[]; guards: Row[] };
type Result = 'applied' | 'undone' | 'conflict' | 'cancelled' | 'blocked';

function record(v: unknown): v is ObjectValue {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function exact(v: ObjectValue, keys: readonly string[]) {
  return Object.keys(v).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(v,k));
}
function str(v: unknown, max: number, allowEmpty = false): v is string {
  return typeof v === 'string' && v.length <= max && (allowEmpty || v.trim().length > 0);
}
function time(v: unknown): boolean {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}
function iso(v: unknown): boolean {
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
}
function profile(v: unknown): boolean {
  return record(v) && exact(v,['name','scheduleName']) && str(v.name,120,true) && str(v.scheduleName,120,true);
}
function week(v: unknown): boolean {
  if (!record(v) || !exact(v,['shifts','importantMoments','organizedAt','source']) ||
      !Array.isArray(v.shifts) || v.shifts.length !== 7 || !Array.isArray(v.importantMoments) ||
      !(v.organizedAt === null || iso(v.organizedAt)) ||
      (typeof v.source !== 'string' || !['manual','camera','library','pdf','excel','legacy'].includes(v.source))) return false;
  const days = new Set<number>();
  for (const item of v.shifts) {
    if (!record(item) || !exact(item,['day','start','end','type','breakMinutes']) ||
        typeof item.day !== 'number' || !Number.isInteger(item.day) || item.day < 0 || item.day > 6 ||
        days.has(item.day) || (typeof item.type !== 'string' || !['morning','afternoon','night','off','custom'].includes(item.type)) ||
        typeof item.breakMinutes !== 'number' || !Number.isInteger(item.breakMinutes) ||
        item.breakMinutes < 0 || item.breakMinutes > 180) return false;
    if (item.type === 'off' ? (item.start !== '' || item.end !== '' || item.breakMinutes !== 0)
      : (!time(item.start) || !time(item.end) || item.start === item.end)) return false;
    days.add(item.day);
  }
  const ids = new Set<string>();
  for (const item of v.importantMoments) {
    if (!record(item) || !exact(item,['id','date','day','time','title']) ||
        !str(item.id,300) || ids.has(item.id) || !str(item.title,80) || !time(item.time)) return false;
    const date = parseLocalDateKey(item.date);
    if (!date || item.day !== mondayBasedDay(date)) return false;
    ids.add(item.id);
  }
  return true;
}
function windowValid(v: unknown, currentMonday: string): boolean {
  if (!record(v) || !exact(v,['currentMonday','next','previous']) ||
      !isLocalDateKey(v.currentMonday) || v.currentMonday !== currentMonday) return false;
  const anchored = (item: unknown, offset: number) => item === null ||
    (record(item) && exact(item,['weekStart','week']) &&
      item.weekStart === addWeek(currentMonday,offset) && week(item.week));
  return anchored(v.next,1) && anchored(v.previous,-1);
}
function guardClear(row: Row): boolean {
  if (row.raw === null || row.raw === 'null') return true;
  if (row.key !== 'day-live-state') return false;
  const day: unknown = JSON.parse(row.raw);
  return record(day) && day.actualExit === null && day.actualExitAt === null &&
    day.actualExitShiftKey === null && day.actualExitReplanConfirmed === false;
}
function keysFor(scope: Scope): readonly string[] {
  if (scope === 'profile') return [CORE[0]];
  if (scope === 'schedule') return CORE.slice(1);
  if (scope === 'profile-and-schedule') return CORE;
  if (scope === 'wellness') return WELLNESS_RESTORE_KEYS;
  if (scope === 'planning-review') return PLANNING_RESTORE_KEYS;
  if (scope === 'combined') return RESTORE_KEYS;
  throw new Error('Unsupported restore scope');
}
function snapshot(store: RestoreStore, keys: readonly string[]): Row[] {
  return keys.map(key => ({key,raw:store.readRaw(key)}));
}
function checkpointText(value: Checkpoint) {
  const text = JSON.stringify(value);
  if (text.length > 4_000_000) throw new Error('Restore checkpoint exceeds limit');
  return text;
}
function restoreError(): never { throw new Error('Selected records are not eligible for core restore'); }

// Explicit selection: other backup groups are reported as skipped, never silently restored.
// The UI must bind confirmation to this prepared operation and preserve a verified external backup before overwriting.
export function prepareCoreRestore(text: string, scope: Scope, store: RestoreStore, now = new Date()) {
  const backup = parseLocalBackup(text);
  // Optional groups absent from an export must not clear existing rows.
  const partial = scope === 'wellness' || scope === 'planning-review' || scope === 'combined';
  const keys = keysFor(scope).filter(key => !partial || backup.entries.some(entry=>entry.key===key));
  if (!keys.length || (scope === 'combined' && keys.includes('week-state') !== keys.includes('week-window-v1'))) restoreError();
  const needsGuards = !(keys.length === 1 && keys[0] === 'user-profile');
  const monday = mondayKey(now);
  const before = snapshot(store,keys);
  const allGuards = needsGuards ? snapshot(store,SCHEDULE_GUARDS) : [];
  if (allGuards.some(row => !guardClear(row)) ||
      before.some(row => (PLANNING_RESTORE_KEYS as readonly string[]).includes(row.key) && !guardClear(row)) ||
      store.readRaw(RESTORE_CHECKPOINT_KEY) !== null) {
    throw new Error('Restore blocked by existing dependent state or pending undo');
  }
  const guards = allGuards.filter(row => !keys.includes(row.key));
  const after = keys.map(key => {
    const item = backup.entries.find(entry => entry.key === key);
    if (!item) restoreError();
    if ((PLANNING_RESTORE_KEYS as readonly string[]).includes(key)) {
      const rawBefore = before.find(row=>row.key===key)?.raw ?? null;
      const prepared = preparePlanningRecord(key,item.value,rawBefore===null?null:JSON.parse(rawBefore),now);
      if (!prepared) restoreError();
      return {key,raw:JSON.stringify(prepared)};
    }
    if (!(key === 'user-profile' ? profile(item.value)
      : key === 'week-state' ? week(item.value)
      : key === 'week-window-v1' ? windowValid(item.value,monday) : validWellnessRecord(key,item.value))) restoreError();
    return {key,raw:JSON.stringify(item.value)};
  });
  if (scope === 'combined') {
    const currentPlan = after.find(row=>row.key==='brain-confirmed-weekly-plan-v1');
    const nextPlan = after.find(row=>row.key==='brain-confirmed-weekly-plan-next-v1');
    const weekWindow = after.find(row=>row.key==='week-window-v1');
    if ((currentPlan || nextPlan) && !weekWindow) restoreError();
    const habits = after.find(row=>row.key==='habits-state');
    const habitState: unknown = habits?.raw ? JSON.parse(habits.raw) : null;
    const habitIds = new Set(record(habitState) && Array.isArray(habitState.habits)
      ? habitState.habits.filter(record).map(h=>h.id) : []);
    for (const restored of [currentPlan,nextPlan]) {
      if (!restored?.raw) continue;
      const value: unknown = JSON.parse(restored.raw);
      if (!record(value) || !Array.isArray(value.slots) || !Array.isArray(value.shortfalls)) restoreError();
      if ([...value.slots,...value.shortfalls].some(item=>!record(item)||!habitIds.has(item.habitId))) restoreError();
    }
    if (nextPlan && weekWindow?.raw) {
      const anchored: unknown = JSON.parse(weekWindow.raw);
      if (!record(anchored) || !record(anchored.next)) restoreError();
    }
  }
  const checkpoint: Checkpoint = {version:1,createdAt:now.toISOString(),before,after,guards};
  const raw = checkpointText(checkpoint);
  const expected = [...before,...guards,{key:RESTORE_CHECKPOINT_KEY,raw:null}];
  const changes = [...after,{key:RESTORE_CHECKPOINT_KEY,raw}];
  return {
    summary: { scope, createdAt:backup.createdAt, selectedKeys:[...keys],
      skippedKeys:backup.entries.filter(entry=>!keys.includes(entry.key)).map(entry=>entry.key),
      existingGroups:before.filter(row=>row.raw!==null).length,
      planningRequiresReview:keys.some(key=>key.startsWith('brain-confirmed-weekly-plan')),
      restoresOnlyDaySettings:keys.includes('day-live-state') },
    apply(confirmed: boolean, at = new Date()): Result {
      if (confirmed !== true) return 'cancelled';
      if (needsGuards && mondayKey(at) !== monday) return 'blocked';
      return store.compareAndSwapRawBatch(expected,changes) ? 'applied' : 'conflict';
    },
  };
}

// Validate the internal checkpoint before undo; never treat an imported file as a checkpoint.
export function undoCoreRestore(store: RestoreStore, confirmed: boolean, expectedCheckpoint?: string): Result {
  if (confirmed !== true) return 'cancelled';
  const raw = store.readRaw(RESTORE_CHECKPOINT_KEY);
  if (raw === null || raw.length > 4_000_000) return 'blocked';
  if (expectedCheckpoint !== undefined && raw !== expectedCheckpoint) return 'conflict';
  let cp: unknown;
  try { cp = JSON.parse(raw); } catch { return 'blocked'; }
  if (!record(cp) || !exact(cp,['version','createdAt','before','after','guards']) ||
      cp.version !== 1 || !iso(cp.createdAt) || !Array.isArray(cp.before) ||
      !Array.isArray(cp.after) || !Array.isArray(cp.guards)) return 'blocked';
  const validRows = (rows: unknown[], allowed: readonly string[]): rows is Row[] => {
    const seen = new Set<string>();
    return rows.every(row => {
      if (!record(row) || !exact(row,['key','raw']) || typeof row.key !== 'string' ||
          !allowed.includes(row.key) || seen.has(row.key) || !(row.raw === null || typeof row.raw === 'string')) return false;
      if (typeof row.raw === 'string') { try { JSON.parse(row.raw); } catch { return false; } }
      seen.add(row.key); return true;
    });
  };
  if (!validRows(cp.before,RESTORE_KEYS) || !validRows(cp.after,RESTORE_KEYS) || !validRows(cp.guards,SCHEDULE_GUARDS)) return 'blocked';
  const keys = cp.after.map(row=>row.key);
  const scope = keys.length===1 && keys[0]===CORE[0] ? 'profile'
    : keys.length===2 && keys.includes(CORE[1]) && keys.includes(CORE[2]) ? 'schedule'
    : keys.length===3 && CORE.every(key=>keys.includes(key)) ? 'profile-and-schedule'
    : keys.length>0 && keys.every(key=>(WELLNESS_RESTORE_KEYS as readonly string[]).includes(key)) ? 'wellness'
    : keys.length>0 && keys.every(key=>(PLANNING_RESTORE_KEYS as readonly string[]).includes(key)) ? 'planning-review'
    : keys.length>0 && keys.includes('week-state')===keys.includes('week-window-v1') ? 'combined' : null;
  const expectedGuardKeys = scope==='profile' ? [] : SCHEDULE_GUARDS.filter(key=>!keys.includes(key));
  if (!scope || cp.before.length!==keys.length || cp.before.some(row=>!keys.includes(row.key)) ||
      cp.after.some(row=>row.raw===null) ||
      cp.guards.length!==expectedGuardKeys.length || cp.guards.some(row=>!(expectedGuardKeys as readonly string[]).includes(row.key)||!guardClear(row)) ||
      cp.before.some(row=>(PLANNING_RESTORE_KEYS as readonly string[]).includes(row.key)&&!guardClear(row))) return 'blocked';
  return store.compareAndSwapRawBatch(
    [...cp.after,...cp.guards,{key:RESTORE_CHECKPOINT_KEY,raw}],
    [...cp.before,{key:RESTORE_CHECKPOINT_KEY,raw:null}],
  ) ? 'undone' : 'conflict';
}

// A previous checkpoint can be kept until the user explicitly accepts losing
// the undo option. Capture the exact checkpoint for the confirmation dialog;
// never remove a replacement checkpoint created after that dialog.
export function prepareCheckpointDiscard(store: RestoreStore) {
  const raw = store.readRaw(RESTORE_CHECKPOINT_KEY);
  return {
    available: raw !== null,
    discard(confirmed: boolean): 'discarded' | 'cancelled' | 'blocked' | 'conflict' {
      if (confirmed !== true) return 'cancelled';
      if (raw === null) return 'blocked';
      return store.compareAndSwapRawBatch(
        [{key:RESTORE_CHECKPOINT_KEY,raw}],
        [{key:RESTORE_CHECKPOINT_KEY,raw:null}],
      ) ? 'discarded' : 'conflict';
    },
  };
}

export function prepareCheckpointUndo(store: RestoreStore) {
  const raw = store.readRaw(RESTORE_CHECKPOINT_KEY);
  return {
    available: raw !== null,
    undo(confirmed: boolean): Result {
      if (confirmed !== true) return 'cancelled';
      return raw === null ? 'blocked' : undoCoreRestore(store,true,raw);
    },
  };
}
