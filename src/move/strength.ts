import { declaredExternalLoadRatio, type MoveIntensity, type MovePreferences } from './adaptation';
import { MOVE_EXERCISE_BY_ID, type MoveExercise } from './exerciseCatalog';
import type { MoveRoutine, MoveStep } from './library';
import { MOVE_MUSCLE_EXERCISE_IDS } from './muscles';
import { clampMoveDifficulty, moveFeedbackDifficultyDelta, type MoveProgressionContext } from './progression';
import { TRAINER_SOURCE_RULES } from './trainerTemplates';

export function wantsStrength(p: MovePreferences) {
  return p.focus === 'fuerza' || (p.focus === 'equilibrado' && (p.goal === 'fuerza' || p.goal === 'musculo'));
}

export function isStrengthMovement(exercise: MoveExercise) {
  return exercise.focus.includes('fuerza') && exercise.pattern !== 'mobility' && exercise.pattern !== 'conditioning';
}

const basics = ['squat', 'pushup', 'knee-pushup', 'reverse-lunge', 'hip-hinge', 'supported-split-squat', 'plank', 'bridge'];
const lightAccessories = new Set(['seated-knee-lift-core', 'standing-scapular-retraction', 'standing-core-brace',
  'wall-press', 'self-resisted-biceps-curl', 'heel-slide-core', 'seated-knee-extension']);
const timedIds = new Set(['plank', 'plank-knees', 'side-plank', 'side-plank-knees', 'hollow-hold',
  'standing-core-brace', 'wall-sit-supported', 'db-farmer-carry', 'kb-suitcase-carry', 'db-suitcase-march', 'db-standing-march-hold']);

export function measuredInSeconds(exercise: MoveExercise) {
  return timedIds.has(exercise.id);
}

function freeWeight(exercise: MoveExercise) {
  return exercise.equipment?.find(item => item === 'dumbbells' || item === 'kettlebell' || item === 'barbell');
}

// Rank actual compatible variants instead of replacing several slots with the same family winner.
export function selectStrengthExercises(
  pool: MoveExercise[], preferences: MovePreferences, intensity: MoveIntensity, minutes: number,
  progression: MoveProgressionContext,
) {
  const previous = new Set(progression.previousExerciseIds);
  const delta = moveFeedbackDifficultyDelta(progression.lastFeedback, progression.lastEndedEarly);
  const eligible = pool.filter(isStrengthMovement);
  const main = eligible.filter(exercise => !lightAccessories.has(exercise.id));
  const remaining = main.length >= (minutes === 30 ? 3 : minutes === 45 ? 5 : 6) ? main : eligible;
  const selected: MoveExercise[] = [];
  const covered = new Set<string>();
  const patterns = new Set<string>();
  const families = new Set<string>();
  const equipment = new Set<string>();
  const limit = minutes === 30 ? 5 : minutes === 45 ? 7 : 9;
  const groups = preferences.targetMuscles;
  const classic = ['pushup', 'knee-pushup'].find(id => remaining.some(e => e.id === id));
  const heavy = (declaredExternalLoadRatio(preferences) ?? 0) > 0.35;
  const soften = intensity === 'suave' || delta < 0;
  const loadLimit = soften ? 2 : heavy ? 3 : limit;
  let loaded = 0;
  const ranking = new Map(remaining.map(exercise => {
    const reference = [...previous].map(id => MOVE_EXERCISE_BY_ID[id])
      .filter(e => e?.family === exercise.family).sort((a, b) => b.difficulty - a.difficulty)[0];
    const distance = reference ? Math.abs(exercise.difficulty - clampMoveDifficulty(reference.difficulty + delta)) : 0;
    const basic = basics.indexOf(exercise.id);
    const priority = (basic < 0 ? 0 : 10 - basic) - (lightAccessories.has(exercise.id) ? 100 : 0)
      - (previous.has(exercise.id) ? 14 : 0) - (delta ? 12 : 2) * distance
      - (soften ? 4 * exercise.difficulty : 0);
    return [exercise.id, priority] as const;
  }));
  function score(exercise: MoveExercise) {
    const item = freeWeight(exercise);
    let result = ranking.get(exercise.id) ?? 0;
    if (groups.some(g => !covered.has(g) && MOVE_MUSCLE_EXERCISE_IDS[g].includes(exercise.id))) result += 110;
    if (!patterns.has(exercise.pattern)) result += 38;
    if (!families.has(exercise.family)) result += 32;
    if (exercise.equipment?.length) {
      result += loaded >= loadLimit ? -80 : item ? 60 : 32;
      if (item && !equipment.has(item)) result += 18;
    }
    // Keep a familiar press in a chest session without displacing the first two loaded options.
    if (exercise.id === classic && groups.length === 1 && groups[0] === 'pecho' && selected.length === 2) result += 200;
    return result;
  }
  while (remaining.length && selected.length < limit) {
    const scores = remaining.map(score);
    const [chosen] = remaining.splice(scores.indexOf(Math.max(...scores)), 1);
    selected.push(chosen);
    for (const group of groups) if (MOVE_MUSCLE_EXERCISE_IDS[group].includes(chosen.id)) covered.add(group);
    patterns.add(chosen.pattern);
    families.add(chosen.family);
    if (chosen.equipment?.length) loaded++;
    for (const item of chosen.equipment ?? []) equipment.add(item);
  }
  return selected;
}

export function insufficientRoutine(
  targetMinutes: number, intensity: MoveIntensity, style: MoveRoutine['style'], available: number, minimum: number,
): MoveRoutine {
  return {
    id: `move-insufficient-${targetMinutes}-${intensity}-${style}`, targetMinutes, intensity, style, steps: [], totalSeconds: 0,
    unavailable: `Para ${targetMinutes} min se necesitan al menos ${minimum} ejercicios distintos. ${available === 1
      ? 'Solo queda uno compatible.' : 'Hay ' + available + ' compatibles.'} Revisa el equipo, los músculos o tus descartes.`,
  };
}

function prescription(exercise: MoveExercise, soft: boolean) {
  if (measuredInSeconds(exercise)) return soft ? '20 s' : '30 s';
  return soft ? '6–8' : '8–12';
}

export function strengthSeries(
  targetMinutes: number, intensity: MoveIntensity, exercises: MoveExercise[], progression: MoveProgressionContext,
): MoveRoutine {
  const soft = intensity === 'suave' || moveFeedbackDifficultyDelta(progression.lastFeedback, progression.lastEndedEarly) < 0;
  const totalSeconds = targetMinutes * 60;
  const workSec = 45; // Estimate only. A manual set ends when the user confirms it.
  const maxRest = 120;
  const maxSets = 4;
  const nominalRest = soft ? 110 : TRAINER_SOURCE_RULES.structuredRestSec;
  const minimumSets = Math.ceil((totalSeconds + maxRest) / (workSec + maxRest));
  const minimum = Math.ceil(minimumSets / maxSets);
  if (exercises.length < minimum) return insufficientRoutine(targetMinutes, intensity, 'series', exercises.length, minimum);
  const count = Math.min(maxSets * exercises.length, Math.round((totalSeconds + nominalRest) / (workSec + nominalRest)));
  const restBudget = totalSeconds - count * workSec;
  const rest = Math.floor(restBudget / (count - 1));
  const extra = restBudget % (count - 1);
  const steps: MoveStep[] = [];
  exercises.forEach((exercise, index) => {
    const setCount = Math.floor(count / exercises.length) + Number(index < count % exercises.length);
    for (let setNumber = 1; setNumber <= setCount; setNumber++) {
      const slot = steps.length;
      steps.push({
        slot, exercise, mode: 'set', durationSec: workSec, setNumber, setCount,
        restAfterSec: slot === count - 1 ? 0 : rest + Number(slot < extra),
        repsLabel: prescription(exercise, soft), blockLabel: 'Fuerza',
      });
    }
  });
  return {
    id: `move-strength-${targetMinutes}-${intensity}-${exercises.map(e => e.id).join('-')}`,
    targetMinutes, intensity, style: 'series', steps, totalSeconds, sourceTemplate: 'strength-equipment',
  };
}

export function strengthCircuit(targetMinutes: number, intensity: MoveIntensity, exercises: MoveExercise[]): MoveRoutine {
  const totalSeconds = targetMinutes * 60;
  const work = TRAINER_SOURCE_RULES.amrapWorkSec;
  const rest = TRAINER_SOURCE_RULES.amrapRestSec;
  const roundCount = Math.ceil(totalSeconds / (work + rest));
  const circuit = exercises.slice(0, 6).map(exercise => ({ exercise, repsLabel: prescription(exercise, false) }));
  const steps: MoveStep[] = Array.from({ length: roundCount }, (_, slot) => ({
    slot, exercise: circuit[0].exercise, mode: 'amrap', circuit, roundNumber: slot + 1, roundCount,
    durationSec: Math.min(work, totalSeconds - slot * (work + rest)), restAfterSec: slot === roundCount - 1 ? 0 : rest,
  }));
  return { id: `move-strength-amrap-${targetMinutes}-${intensity}`, targetMinutes, intensity, style: 'amrap', totalSeconds, steps };
}
