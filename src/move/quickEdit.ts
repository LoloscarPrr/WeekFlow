import type { MovePreferences } from './adaptation';
import { compatibleLibraryExercises, compatibleTargetedExercises, routineExercises, type MoveRoutine } from './library';
import { isStrengthMovement, measuredInSeconds, wantsStrength } from './strength';

export type MoveDraft = { context: string; edits: MoveDraftEdit[] };
export type MoveDraftEdit = { id: string; replacement: string | null };

/** Rebuild from the canonical base, never trust a stored exercise definition. */
export function editMoveRoutine(routine: MoveRoutine, preferences: MovePreferences, edit: MoveDraftEdit): MoveRoutine | null {
  const exercises = routineExercises(routine);
  const current = exercises.find(item => item.id === edit.id);
  if (!current || routine.unavailable) return null;
  const hasSets = routine.steps.some(step => step.mode === 'set' && step.exercise.id === current.id);
  const candidates = preferences.targetMuscles.length
    ? compatibleTargetedExercises(preferences, routine.intensity) : compatibleLibraryExercises(preferences, routine.intensity);
  const replacement = edit.replacement === null ? null : candidates.find(item => item.id === edit.replacement);
  if (edit.replacement !== null && (!replacement || replacement.pattern !== current.pattern
    || ((hasSets || routine.style === 'amrap') && measuredInSeconds(replacement) !== measuredInSeconds(current))
    || ((hasSets || wantsStrength(preferences)) && !isStrengthMovement(replacement))
    || exercises.some(item => item.id === replacement.id))) return null;
  if (edit.replacement === null && exercises.length <= 2) return null;

  const steps = routine.steps.flatMap(step => {
    if (step.mode === 'amrap' && step.circuit) {
      const circuit = step.circuit.flatMap(item => item.exercise.id !== edit.id ? [item]
        : replacement ? [{ ...item, exercise: replacement }] : []);
      return circuit.length ? [{ ...step, circuit, exercise: circuit[0].exercise }] : [];
    }
    return step.exercise.id !== edit.id ? [step] : replacement ? [{ ...step, exercise: replacement }] : [];
  }).map((step, slot) => ({ ...step, slot }));
  if (!steps.length) return null;
  steps[steps.length - 1] = { ...steps[steps.length - 1], restAfterSec: 0 };
  const edited = { ...routine, steps, totalSeconds: steps.reduce((sum, step) => sum + step.durationSec + step.restAfterSec, 0) };
  return routineExercises(edited).length >= 2 ? edited : null;
}

export function nextMoveDraftEdit(routine: MoveRoutine, preferences: MovePreferences, id: string): MoveDraftEdit | null {
  const list = (preferences.targetMuscles.length ? compatibleTargetedExercises(preferences, routine.intensity)
    : compatibleLibraryExercises(preferences, routine.intensity)).map(item => item.id).sort();
  const index = list.indexOf(id);
  const ordered = [...list.slice(index + 1), ...list.slice(0, index + 1)];
  for (const replacement of ordered) {
    const edit = { id, replacement };
    if (editMoveRoutine(routine, preferences, edit)) return edit;
  }
  return null;
}

export function applyMoveDraft(base: MoveRoutine, preferences: MovePreferences, context: string, draft: MoveDraft | null): MoveRoutine {
  if (!draft || draft.context !== context || !Array.isArray(draft.edits) || draft.edits.length > 500) return base;
  let routine = base;
  for (const edit of draft.edits) {
    if (!edit || typeof edit.id !== 'string' || !(edit.replacement === null || typeof edit.replacement === 'string')) return base;
    const next = editMoveRoutine(routine, preferences, edit);
    if (!next) return base;
    routine = next;
  }
  return routine;
}
