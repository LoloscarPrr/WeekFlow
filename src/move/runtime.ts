import { sqliteStateStore } from '@/src/data/local/sqlite/SQLiteStateStore';
import type { MoveRoutine } from './library';
import type { ActiveMoveSession } from '@/src/state/persistence';
const RUNTIME_KEY = 'move-runtime-v1';
const NOTES_KEY = 'move-feedback-notes-v1';

export type MoveRuntime = {
  sessionId: string;
  routineId: string;
  routineSnapshot?: MoveRoutine;
  lastCheckpointAt?: string;
  phase: 'exercise' | 'rest';
  phaseStartedAt: string;
  phasePausedAt: string | null;
  phasePausedTotalMs: number;
  exerciseOverrides: Record<string, string>;
};

export function createMoveRuntime(sessionId: string, routineId: string, now = new Date(), routineSnapshot?: MoveRoutine): MoveRuntime {
  return { sessionId, routineId, ...(routineSnapshot ? { routineSnapshot } : {}), phase: 'exercise', lastCheckpointAt: now.toISOString(), phaseStartedAt: now.toISOString(), phasePausedAt: null, phasePausedTotalMs: 0, exerciseOverrides: {} };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function integer(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
function validExercise(value: unknown): boolean {
  if (!isObject(value)) return false;
  return ['id','icon','title','cue','easier','swapWith','pattern','family'].every(key => typeof value[key] === 'string')
    && ['none','chair','floor'].includes(String(value.needs))
    && ['low','medium','high'].includes(String(value.impact))
    && integer(value.difficulty,1,5)
    && Array.isArray(value.focus) && value.focus.every(item => typeof item === 'string')
    && Array.isArray(value.areas) && value.areas.every(item => typeof item === 'string')
    && (value.equipment === undefined || (Array.isArray(value.equipment) && value.equipment.every(item => typeof item === 'string')));
}

/** Reject incomplete or malformed saved routines rather than silently regenerating them. */
export function validMoveRoutineSnapshot(value: unknown, routineId: string): value is MoveRoutine {
  if (!isObject(value) || !routineId || value.id !== routineId
    || !integer(value.targetMinutes, 5, 60) || !integer(value.totalSeconds, 1, 7200)
    || !['intervalos','series','amrap'].includes(String(value.style))
    || !['recuperacion','suave','moderada','alta'].includes(String(value.intensity))
    || !Array.isArray(value.steps) || !value.steps.length || value.steps.length > 200) return false;
  return value.steps.every((step, index) => {
    if (!isObject(step) || step.slot !== index || !validExercise(step.exercise)
      || !integer(step.durationSec, 1, 3600) || !integer(step.restAfterSec, 0, 3600)
      || !['timed','set','amrap'].includes(String(step.mode))) return false;
    if (step.mode === 'set' && (!integer(step.setNumber,1,200) || !integer(step.setCount,1,200)
      || typeof step.repsLabel !== 'string')) return false;
    if (step.mode === 'amrap' && (!integer(step.roundNumber,1,200) || !integer(step.roundCount,1,200)
      || !Array.isArray(step.circuit) || !step.circuit.length || step.circuit.length > 100
      || !step.circuit.every(item => isObject(item) && validExercise(item.exercise) && typeof item.repsLabel === 'string'))) return false;
    return true;
  });
}

export function loadMoveRuntime(sessionId?: string | null): MoveRuntime | null {
  const parsed = sqliteStateStore.read<Partial<MoveRuntime>>(RUNTIME_KEY);
  if (!parsed?.sessionId || !parsed.phaseStartedAt || !Number.isFinite(Date.parse(parsed.phaseStartedAt))) return null;
  if (sessionId && parsed.sessionId !== sessionId) return null;
  return { sessionId: parsed.sessionId, routineId: typeof parsed.routineId === 'string' ? parsed.routineId : '', routineSnapshot: validMoveRoutineSnapshot(parsed.routineSnapshot, parsed.routineId ?? '') ? parsed.routineSnapshot : undefined, lastCheckpointAt: typeof parsed.lastCheckpointAt === 'string' && Number.isFinite(Date.parse(parsed.lastCheckpointAt)) ? parsed.lastCheckpointAt : undefined, phase: parsed.phase === 'rest' ? 'rest' : 'exercise', phaseStartedAt: parsed.phaseStartedAt, phasePausedAt: typeof parsed.phasePausedAt === 'string' ? parsed.phasePausedAt : null, phasePausedTotalMs: typeof parsed.phasePausedTotalMs === 'number' ? parsed.phasePausedTotalMs : 0, exerciseOverrides: parsed.exerciseOverrides && typeof parsed.exerciseOverrides === 'object' ? parsed.exerciseOverrides as Record<string, string> : {} };
}

/** A process restart has no reliable evidence of elapsed exercise time.
 * Freeze at the last committed transition; a live blur may supply a later observed tick.
 * Never change step, phase, routine or overrides during interruption.
 */
export function pauseMoveForInterruption(session: ActiveMoveSession, runtime: MoveRuntime, nowMs: number, observedMs?: number): { session: ActiveMoveSession; runtime: MoveRuntime } | null {
  if (runtime.sessionId !== session.id) return null;
  const sessionStart = Date.parse(session.startedAt);
  const phaseStart = Date.parse(runtime.phaseStartedAt);
  if (![sessionStart, phaseStart, nowMs, session.pausedTotalMs, runtime.phasePausedTotalMs].every(Number.isFinite)
    || session.pausedTotalMs < 0 || runtime.phasePausedTotalMs < 0 || phaseStart < sessionStart) return null;
  if (session.paused) {
    const pausedAt = Date.parse(session.pausedAt ?? '');
    const phasePausedAt = Date.parse(runtime.phasePausedAt ?? '');
    return Number.isFinite(pausedAt) && Number.isFinite(phasePausedAt)
      && pausedAt >= sessionStart + session.pausedTotalMs
      && phasePausedAt >= phaseStart + runtime.phasePausedTotalMs
      && pausedAt <= nowMs && phasePausedAt <= nowMs
      ? { session, runtime } : null;
  }
  if (runtime.phasePausedAt) return null;
  const lower = Math.max(sessionStart + session.pausedTotalMs, phaseStart + runtime.phasePausedTotalMs);
  if (lower > nowMs) return null;
  const committed = Date.parse(runtime.lastCheckpointAt ?? '');
  const observed = observedMs ?? committed;
  const safe = Math.min(nowMs, Math.max(lower, Number.isFinite(committed) ? committed : lower,
    Number.isFinite(observed) ? observed : lower));
  const stamp = new Date(safe).toISOString();
  return { session: { ...session, paused: true, pausedAt: stamp },
    runtime: { ...runtime, phasePausedAt: stamp, lastCheckpointAt: stamp } };
}

export function saveMoveRuntime(runtime: MoveRuntime) { sqliteStateStore.write(RUNTIME_KEY, runtime); }
export function clearMoveRuntime() { sqliteStateStore.delete(RUNTIME_KEY); }
export function phaseElapsedMs(runtime: MoveRuntime, nowMs: number) { const startedMs = Date.parse(runtime.phaseStartedAt); const currentPause = runtime.phasePausedAt ? Math.max(0, nowMs - Date.parse(runtime.phasePausedAt)) : 0; return Math.max(0, nowMs - startedMs - runtime.phasePausedTotalMs - currentPause); }
export function saveMoveFeedbackNote(sessionId: string, note: string) { const clean = note.trim(); const current = sqliteStateStore.read<Array<{ sessionId: string; note: string; savedAt: string }>>(NOTES_KEY) ?? []; const next = current.filter((item) => item.sessionId !== sessionId); if (clean) next.unshift({ sessionId, note: clean, savedAt: new Date().toISOString() }); sqliteStateStore.write(NOTES_KEY, next.slice(0, 30)); }

/** Read the note for the specific session, not the most recent unrelated note. */
export function loadMoveFeedbackNote(sessionId: string): string {
  const current = sqliteStateStore.read<Array<{ sessionId: string; note: string; savedAt: string }>>(NOTES_KEY);
  return Array.isArray(current) ? current.find(item => item?.sessionId === sessionId && typeof item.note === 'string')?.note ?? '' : '';
}
