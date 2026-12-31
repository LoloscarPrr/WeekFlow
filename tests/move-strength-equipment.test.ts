import {
  dumbbellWeights, hasDumbbellPair, moveEquipmentAvailable, sanitizeMovePreferences,
  type BarbellSetup, type MovePreferences,
} from '../src/move/adaptation';
import { MOVE_EXERCISE_BY_ID as catalog, MOVE_EXERCISE_LIBRARY } from '../src/move/exerciseCatalog';
import {
  alternateExercise, moveExerciseCompatible, moveExerciseEquipmentLabel, routineExercises, routineForDuration,
} from '../src/move/library';
import { moveBlockMessage } from '../src/move/compatibilityCopy';
import { moveExerciseProfileCompatible, moveExerciseSelectionEligible } from '../src/move/library';
import { isStrengthMovement } from '../src/move/strength';

function check(value: unknown, message: string) { if (!value) throw Error(message); }
function profile(barbellSetup: BarbellSetup, overrides: Record<string, unknown> = {}) {
  return sanitizeMovePreferences({
    focus: 'fuerza', experience: 'intermedio', floorAllowed: false,
    equipment: { dumbbellsKg: 6, secondDumbbellKg: 6, kettlebellKg: 8, barbellKg: 13, barbellSetup, ...overrides },
    excludedExerciseIds: ['reach', 'shoulders', 'standing-core-brace', 'db-supported-split-squat'],
  });
}
const legacy = sanitizeMovePreferences({ equipment: { dumbbellsKg: 4 }, excludedExerciseIds: ['reach'] });
check(dumbbellWeights(legacy.equipment).join() === '4,4' && legacy.excludedExerciseIds[0] === 'reach', 'old per-unit value and exclusions survive');
const one = profile('loose', { secondDumbbellKg: null });
const unequal = profile('loose', { secondDumbbellKg: '4,5' });
const secondOnly = profile('loose', { dumbbellsKg: null });
for (const prefs of [one, unequal, secondOnly]) {
  const stored = sanitizeMovePreferences(JSON.parse(JSON.stringify(prefs)));
  check(!hasDumbbellPair(stored.equipment), 'never silently duplicate an explicit unit');
  check(moveExerciseCompatible(catalog['db-goblet-squat'], stored), 'single-unit work available');
  check(!moveExerciseCompatible(catalog['db-row'], stored), 'matched pair needed');
  check(!moveEquipmentAvailable('barbell', stored), 'shared pieces cannot also be a bar');
}
check(unequal.equipment.secondDumbbellKg === 4.5, 'accept decimal comma');
check(moveExerciseEquipmentLabel(catalog['db-goblet-squat'], unequal)?.includes('6 o 4.5'), 'alternatives for a single unit');
for (const missing of [{ barbellKg: null }, { secondDumbbellKg: null }, { secondDumbbellKg: 4 }]) {
  const prefs = profile('assembled', missing);
  check(!moveEquipmentAvailable('barbell', prefs) && !routineForDuration(30, prefs).steps.length, 'incomplete bar cannot start');
}
const independent = profile('independent');
check(moveEquipmentAvailable('barbell', independent) && moveEquipmentAvailable('dumbbells', independent), 'standalone equipment can coexist');
for (const setup of ['loose', 'assembled'] as const) {
  const prefs = profile(setup);
  const expected = setup === 'assembled' ? 'barbell' : 'dumbbells';
  const forbidden = setup === 'assembled' ? 'dumbbells' : 'barbell';
  for (const minutes of [30, 45, 60]) {
    for (const trainingStyle of ['auto', 'series', 'amrap', 'intervalos'] as const) {
      const p = { ...prefs, trainingStyle };
      const r = routineForDuration(minutes, p);
      const exercises = routineExercises(r);
      check(exercises.length >= 5 && exercises.every(isStrengthMovement), 'full body strength has distinct strength movements');
      check(exercises.some(e => e.equipment?.includes(expected)) && exercises.some(e => e.equipment?.includes('kettlebell')), 'active kit + kettlebell');
      check(exercises.every(e => !e.equipment?.includes(forbidden) && moveExerciseCompatible(e, p)), 'no shared equipment conflict');
      check(r.totalSeconds === 60 * minutes && r.steps.reduce((sum, step) => sum + step.durationSec + step.restAfterSec, 0) === r.totalSeconds, 'honest time budget');
      check(r.steps[r.steps.length - 1].restAfterSec === 0, 'no rest padding at the end');
      if (r.style === 'series') {
        check(r.steps.every(s => s.mode === 'set' && (s.setCount ?? 0) <= 4 && s.restAfterSec <= 120), 'bounded manual sets');
        if (minutes === 30) check(r.steps.length === 14 && r.steps[0].restAfterSec === 90, '14 sets + 13 rests');
      }
      const taken = exercises.map(e => e.id);
      for (const ex of exercises) {
        const swap = alternateExercise(ex, p, 'moderada', taken);
        check(swap.id === ex.id || (!taken.includes(swap.id) && moveExerciseCompatible(swap, p) && isStrengthMovement(swap)), 'swap respects kit, exclusions and variety');
      }
    }
  }
  const recovery = routineForDuration(30, prefs, 'recuperacion');
  check(recovery.steps.length && routineExercises(recovery).every(e => !e.equipment?.length), 'recovery excludes weights');
}
const originalFailure = sanitizeMovePreferences({
  focus: 'fuerza', experience: 'intermedio', targetMuscles: ['hombros', 'core'],
  excludedExerciseIds: ['standing-core-brace', 'reach', 'shoulders'],
});
const blocked = routineForDuration(30, originalFailure);
check(blocked.unavailable && !blocked.steps.length && !blocked.totalSeconds, 'one knee lift cannot represent 30 minutes');
const corrected = routineForDuration(30, { ...profile('loose'), targetMuscles: originalFailure.targetMuscles });
check(routineExercises(corrected).length === 5 && routineExercises(corrected).every(e => e.equipment?.length), 'backfill from all eligible options');
for (const trainingStyle of ['series', 'intervalos', 'amrap'] as const) {
  const restricted: MovePreferences = {
    ...profile('loose'), trainingStyle, excludedExerciseIds: MOVE_EXERCISE_LIBRARY.filter(e => e.id !== 'db-single-curl').map(e => e.id),
  };
  check(!routineForDuration(30, restricted).steps.length, 'never recycle a single remaining movement');
}
const gentle = routineForDuration(30, profile('loose'), 'suave', { lastFeedback: 'Difícil' });
check(gentle.steps.length < 14 && gentle.totalSeconds === 1800, 'less work and more recovery after hard feedback');
console.log('Move convertible equipment and strength regression tests passed.');

// The user's independent bar is already registered. Explain the actual blocker.
const noLevel = sanitizeMovePreferences({ focus: 'fuerza', equipment: { barbellKg: 11, kettlebellKg: 8 } });
const deadlift = catalog['barbell-deadlift'];
const why = moveBlockMessage(deadlift, noLevel, 'moderada') ?? '';
check(why.includes('Intermedio') && why.includes('sin definir') && !why.includes('Falta'), 'do not ask for a registered bar');
check(moveBlockMessage(deadlift, independent, 'suave')?.includes('Moderada'), 'today is softer than the exercise minimum');
check(moveExerciseSelectionEligible(deadlift, independent), 'a temporary daily limit does not prevent editing a preference');
check(!moveBlockMessage(deadlift, independent, 'moderada'), 'qualified user can use the bar');
check(moveBlockMessage(deadlift, profile('loose'), 'alta')?.includes('sueltas'), 'linked bar not mounted');
check(moveBlockMessage(catalog['db-row'], profile('assembled'), 'alta')?.includes('armada'), 'kit already in use');
check(moveBlockMessage(catalog['db-row'], unequal, 'alta')?.includes('mismo peso'), 'pair mismatch');
check(moveBlockMessage(catalog['db-floor-press'], independent, 'alta')?.includes('suelo'), 'floor required');
check(moveBlockMessage(catalog['barbell-bench-press'], independent, 'alta')?.includes('Banco'), 'name the missing accessory');
check(moveBlockMessage(deadlift, { ...independent, avoidAreas:['lowerBack'] }, 'alta')?.includes('Espalda baja'), 'area veto');
const libraryProfiles: MovePreferences[] = [noLevel, independent, one, unequal, secondOnly, profile('loose'),
  profile('assembled'), { ...independent, lowImpactOnly:true, chairAvailable:false, avoidAreas:['wrists','knees'] }];
for (const prefs of libraryProfiles) {
  for (const intensity of ['recuperacion','suave','moderada','alta'] as const) {
    for (const movement of MOVE_EXERCISE_LIBRARY) {
      const message = moveBlockMessage(movement, prefs, intensity);
      const allowedByProfile = moveExerciseProfileCompatible(movement, prefs, intensity);
      check((message === null) === allowedByProfile, 'message mirrors the engine for ' + movement.id);
      check(!message?.includes('undefined'), 'all blocker labels are defined');
      check(moveExerciseCompatible(movement,prefs,intensity) ===
        (allowedByProfile && !prefs.excludedExerciseIds.includes(movement.id)), 'discards are independent of profile restrictions');
    }
  }
}
console.log('Move library lock reasons and user selection checks passed.');
