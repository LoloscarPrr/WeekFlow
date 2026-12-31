import { DEFAULT_MOVE_PREFERENCES, moveGoalForDay, sanitizeMovePreferences, selectedMoveGoals, toggleMoveGoal } from '../src/move/adaptation';
import { moveExerciseCompatible, routineExercises, routineForDuration } from '../src/move/library';
import { applyMoveDraft, editMoveRoutine, nextMoveDraftEdit } from '../src/move/quickEdit';

function check(value: unknown, message: string) { if (!value) throw Error(message); }
const old = sanitizeMovePreferences({ goal: 'fuerza' });
check(selectedMoveGoals(old).join() === 'fuerza', 'legacy single goal');
const multi = sanitizeMovePreferences(JSON.parse(JSON.stringify(toggleMoveGoal(old, 'condicion'))));
check(selectedMoveGoals(multi).join() === 'fuerza,condicion', 'multiple goals round trip');
check(moveGoalForDay(multi, '2026-12-30') !== moveGoalForDay(multi, '2026-12-31'), 'alternate daily');
check(moveGoalForDay(multi, '2026-12-31') === moveGoalForDay(multi, '2026-12-31'), 'stable across reload');
check(selectedMoveGoals(toggleMoveGoal(multi, 'fuerza')).join() === 'condicion', 'remove first goal');
check(selectedMoveGoals(toggleMoveGoal(old, 'fuerza')).join() === 'fuerza', 'never zero goals');
check(selectedMoveGoals(sanitizeMovePreferences({ ...multi, goal: 'movilidad' })).join() === 'movilidad', 'legacy writer takes priority');
check(selectedMoveGoals(sanitizeMovePreferences({ goal: 'fuerza', goals: ['fuerza', 'fuerza', 'bogus'] })).join() === 'fuerza', 'dedup and filter');

const prefs = sanitizeMovePreferences({ ...DEFAULT_MOVE_PREFERENCES, focus: 'fuerza', goal: 'fuerza',
  experience: 'intermedio', floorAllowed: true,
  equipment: { dumbbellsKg: 6, secondDumbbellKg: 6, kettlebellKg: 8, barbellKg: 13, barbellSetup: 'loose' } });
for (const style of ['series', 'intervalos', 'amrap'] as const) {
  const p = { ...prefs, trainingStyle: style };
  const base = routineForDuration(30, p);
  check(base.style === style && routineExercises(base).length >= 3, 'valid base for ' + style);
  const candidates = routineExercises(base).map(e => nextMoveDraftEdit(base, p, e.id)).filter(e => e !== null);
  const edit = candidates[0];
  check(edit, 'compatible replacement for ' + style);
  const changed = editMoveRoutine(base, p, edit!)!;
  check(changed !== base && changed.totalSeconds === base.totalSeconds, 'swap keeps time');
  check(!routineExercises(changed).some(e => e.id === edit!.id), 'all occurrences changed');
  check(routineExercises(changed).some(e => e.id === edit!.replacement), 'replacement visible');
  check(routineExercises(changed).every(e => moveExerciseCompatible(e, p)), 'compatible after swap');
  const remove = { id: routineExercises(changed)[0].id, replacement: null };
  const removed = editMoveRoutine(changed, p, remove)!;
  check(!routineExercises(removed).some(e => e.id === remove.id), 'removed across steps and rounds');
  check(removed.steps.every((s, i) => s.slot === i), 'slots rebuilt');
  check(removed.steps.reduce((sum, s) => sum + s.durationSec + s.restAfterSec, 0) === removed.totalSeconds, 'accurate duration');
  check(style === 'amrap' ? removed.totalSeconds === changed.totalSeconds : removed.totalSeconds < changed.totalSeconds, 'duration fits mode');
  check(JSON.stringify(applyMoveDraft(base, p, 'same', JSON.parse(JSON.stringify({ context: 'same', edits: [edit, remove] })))) === JSON.stringify(removed), 'draft reload exact');
  check(applyMoveDraft(base, p, 'different', { context: 'same', edits: [edit!] }) === base, 'stale context ignored');
  check(applyMoveDraft(base, p, 'same', { context: 'same', edits: [{ id: edit!.id, replacement: 'unknown' }] }) === base, 'invalid persisted edit ignored');
  let minimal = removed;
  while (routineExercises(minimal).length > 2) minimal = editMoveRoutine(minimal, p, { id: routineExercises(minimal)[0].id, replacement: null })!;
  check(editMoveRoutine(minimal, p, { id: routineExercises(minimal)[0].id, replacement: null }) === null, 'never degenerate routine');
}
console.log('Move multiple goals and quick-edit regression tests passed.');
