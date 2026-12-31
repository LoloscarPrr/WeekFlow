import {
  DEFAULT_MOVE_PREFERENCES,
  MOVE_EXPERIENCE_RANK,
  MOVE_INTENSITY_RANK,
  declaredExternalLoadRatio,
  dumbbellWeights,
  hasDumbbellPair,
  moveEquipmentAvailable,
  moveEquipmentLabel,
  type MoveEquipmentType,
  type MoveIntensity,
  type MovePreferences,
  type MoveResolvedTrainingStyle,
} from './adaptation';
import { MOVE_MUSCLE_EXERCISE_IDS } from './muscles';
import {
  MOVE_EXERCISE_BY_ID,
  MOVE_EXERCISE_LIBRARY,
  type MoveExercise,
} from './exerciseCatalog';
import {
  clampMoveDifficulty,
  moveFeedbackDifficultyDelta,
  type MoveProgressionContext,
} from './progression';
import {
  TRAINER_AMRAP_ITEMS,
  TRAINER_SET_TEMPLATES,
  TRAINER_SOURCE_RULES,
  type TrainerSetTemplate,
  type TrainerSetTemplateItem,
} from './trainerTemplates';

import {
  insufficientRoutine, isStrengthMovement, measuredInSeconds, selectStrengthExercises,
  strengthCircuit, strengthSeries, wantsStrength,
} from './strength';

export type { MoveExercise, MovePattern, MoveImpact } from './exerciseCatalog';

export type MoveCircuitItem = {
  exercise: MoveExercise;
  repsLabel: string;
};

export type MoveStepMode = 'timed' | 'set' | 'amrap';

export type MoveStep = {
  slot: number;
  exercise: MoveExercise;
  durationSec: number;
  restAfterSec: number;
  mode: MoveStepMode;
  setNumber?: number;
  setCount?: number;
  repsLabel?: string;
  blockLabel?: string;
  roundNumber?: number;
  roundCount?: number;
  circuit?: MoveCircuitItem[];
};

export type MoveRoutine = {
  id: string;
  targetMinutes: number;
  intensity: MoveIntensity;
  style: MoveResolvedTrainingStyle;
  steps: MoveStep[];
  totalSeconds: number;
  sourceTemplate?: string;
  unavailable?: string;
};

const FOCUS_ORDER: Record<MovePreferences['focus'], string[]> = {
  equilibrado: ['march', 'squat', 'wall-press', 'band-row', 'hip-hinge', 'dead-bug', 'side-step', 'supported-split-squat', 'reach', 'calf-release', 'breathing'],
  activar: ['march', 'side-step', 'squat-reach', 'knee-lift', 'step-up', 'reverse-lunge', 'toe-tap', 'march', 'side-step', 'calf-release', 'breathing'],
  fuerza: ['squat', 'reverse-lunge', 'hip-hinge', 'supported-split-squat', 'band-row', 'bridge', 'wall-press', 'dead-bug', 'plank-knees', 'heel-raise', 'breathing'],
  movilidad: ['shoulders', 'reach', 'calf-release', 'cat-cow', 'thoracic-rotation', 'hip-flexor-stretch', 'toe-tap', 'breathing'],
};

const LOADED_ORDER = [
  'db-goblet-squat',
  'kb-deadlift',
  'band-row',
  'db-rdl',
  'cable-row',
  'machine-chest-press',
  'db-floor-press',
  'barbell-rdl',
  'medicine-ball-slam',
  'weighted-vest-march',
];

const CONDITIONING_PREFIX = ['march', 'side-step', 'knee-lift', 'squat-reach'];
const MOBILITY_PREFIX = ['shoulders', 'reach', 'calf-release', 'cat-cow'];
const SAFE_FALLBACK_ORDER = ['breathing', 'calf-release', 'march'];
const STEP_COUNT: Record<number, number> = { 5: 5, 10: 9, 20: 16, 30: 22, 45: 30, 60: 36 };

function supportedDuration(value: number) {
  if (value <= 5) return 5;
  if (value <= 10) return 10;
  if (value <= 20) return 20;
  if (value <= 30) return 30;
  if (value <= 45) return 45;
  return 60;
}

function experienceCompatible(exercise: MoveExercise, preferences: MovePreferences) {
  if (!exercise.minExperience) return true;
  if (preferences.experience === 'sin_definir') return false;
  return MOVE_EXPERIENCE_RANK[preferences.experience] >= MOVE_EXPERIENCE_RANK[exercise.minExperience];
}

function intensityCompatible(exercise: MoveExercise, intensity: MoveIntensity) {
  if (!exercise.minIntensity) return true;
  return MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK[exercise.minIntensity];
}

// A single source of truth for both the generator and the reason shown by the library.
// Return one blocking prerequisite, without allocating translated UI text while ranking.
export function moveExerciseBlock(
  exercise: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity,
): MoveEquipmentType | 'pair' | 'independent-bar' | 'floor' | 'chair' | 'area' | 'impact' | 'experience' | 'intensity' | null {
  const missing = exercise.equipment?.find(item => !moveEquipmentAvailable(item, preferences));
  if (missing) return missing;
  if (exercise.equipment?.includes('dumbbells') && !exercise.singleDumbbell && !hasDumbbellPair(preferences.equipment)) return 'pair';
  if (preferences.equipment.barbellSetup === 'assembled'
    && ['barbell-back-squat', 'barbell-bench-press', 'barbell-close-grip-press'].includes(exercise.id)) return 'independent-bar';
  if (exercise.needs === 'floor' && !preferences.floorAllowed) return 'floor';
  if (exercise.needs === 'chair' && !preferences.chairAvailable) return 'chair';
  if (exercise.areas.some(area => preferences.avoidAreas.includes(area))) return 'area';
  if (preferences.lowImpactOnly && exercise.impact !== 'low') return 'impact';
  if (!experienceCompatible(exercise, preferences)) return 'experience';
  if (!intensityCompatible(exercise, intensity)) return 'intensity';
  return null;
}

export function moveExerciseProfileCompatible(
  exercise: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity = 'moderada',
) {
  return moveExerciseBlock(exercise, preferences, intensity) === null;
}

export function moveExerciseSelectionEligible(exercise: MoveExercise, preferences: MovePreferences) {
  return moveExerciseProfileCompatible(exercise, preferences, 'alta');
}

export function moveExerciseCompatible(
  exercise: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity = 'moderada',
) {
  if (!moveExerciseProfileCompatible(exercise, preferences, intensity)) return false;
  return !preferences.excludedExerciseIds.includes(exercise.id);
}

const REST_FALLBACK: MoveExercise = {
  id: 'move-rest-fallback',
  icon: '😌',
  title: 'Pausa activa',
  cue: 'Respira cómodo y haz movimientos suaves a tu ritmo.',
  easier: 'Quédate quieto y respira naturalmente.',
  swapWith: '',
  needs: 'none',
  focus: ['equilibrado', 'activar', 'fuerza', 'movilidad'],
  areas: [],
  pattern: 'mobility',
  family: 'recovery-fallback',
  difficulty: 1,
  impact: 'low',
};

// Only used while rendering the controller with no startable session. Never recorded as a step.
export const IDLE_MOVE_STEP: MoveStep = { slot: 0, exercise: REST_FALLBACK, durationSec: 0, restAfterSec: 0, mode: 'timed' };

function firstSafeFallback(preferences: MovePreferences, intensity: MoveIntensity) {
  for (const id of SAFE_FALLBACK_ORDER) {
    const exercise = MOVE_EXERCISE_BY_ID[id];
    if (exercise && moveExerciseCompatible(exercise, preferences, intensity)) return exercise;
  }
  return MOVE_EXERCISE_LIBRARY.find((exercise) => moveExerciseCompatible(exercise, preferences, intensity)) ?? REST_FALLBACK;
}

function familyReferenceExercise(base: MoveExercise, progression: MoveProgressionContext) {
  const previousIds = progression.previousExerciseIds ?? [];
  const matches = previousIds
    .map((id) => MOVE_EXERCISE_BY_ID[id])
    .filter((exercise): exercise is MoveExercise => Boolean(exercise && exercise.family === base.family));
  if (!matches.length) return base;
  return matches.reduce((best, item) => item.difficulty > best.difficulty ? item : best, matches[0]);
}

function progressionAdjustedExercise(
  base: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
) {
  const reference = familyReferenceExercise(base, progression);
  const delta = moveFeedbackDifficultyDelta(progression.lastFeedback, progression.lastEndedEarly);
  const target = clampMoveDifficulty(reference.difficulty + delta);
  const candidates = MOVE_EXERCISE_LIBRARY
    .filter((exercise) => exercise.family === base.family)
    .filter((exercise) => moveExerciseCompatible(exercise, preferences, intensity));

  if (!candidates.length) return null;

  const directional = candidates.filter((exercise) => {
    if (delta > 0) return exercise.difficulty > reference.difficulty;
    if (delta < 0) return exercise.difficulty < reference.difficulty;
    return exercise.difficulty === reference.difficulty;
  });
  const pool = directional.length ? directional : candidates;

  return [...pool].sort((a, b) => {
    const distanceA = Math.abs(a.difficulty - target);
    const distanceB = Math.abs(b.difficulty - target);
    if (distanceA !== distanceB) return distanceA - distanceB;
    const equipmentA = a.equipment?.length ? 1 : 0;
    const equipmentB = b.equipment?.length ? 1 : 0;
    const loadGoal = preferences.goal === 'fuerza' || preferences.goal === 'musculo' || preferences.focus === 'fuerza';
    if (loadGoal && equipmentA !== equipmentB) return equipmentB - equipmentA;
    return a.title.localeCompare(b.title);
  })[0];
}

function preserveSelectedClassic(
  exercise: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveExercise | null {
  // Selecting an eligible familiar push-up is intentional. Don't silently
  // replace it with a different press simply because equal-difficulty
  // weighted presses exist. Explicit feedback still controls progression.
  if ((exercise.id === 'pushup' || exercise.id === 'knee-pushup')
    && !progression.lastFeedback && !progression.lastEndedEarly
    && moveExerciseCompatible(exercise, preferences, intensity)) return exercise;
  return null;
}

function compatibleExercise(
  exercise: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
) {
  const classic = preserveSelectedClassic(exercise, preferences, intensity, progression);
  if (classic) return classic;
  const progressed = progressionAdjustedExercise(exercise, preferences, intensity, progression);
  if (progressed) return progressed;
  if (moveExerciseCompatible(exercise, preferences, intensity)) return exercise;
  const swap = MOVE_EXERCISE_BY_ID[exercise.swapWith];
  if (swap && moveExerciseCompatible(swap, preferences, intensity)) return swap;
  return firstSafeFallback(preferences, intensity);
}

function loadPriorityCount(preferences: MovePreferences) {
  const ratio = declaredExternalLoadRatio(preferences);
  if (ratio === null) return 2;
  if (ratio <= 0.15) return 3;
  if (ratio <= 0.35) return 2;
  return 1;
}

/** Standard push-ups belong to normal strength work for trained users.
 * Knee push-ups are the first-floor option for new or undefined profiles.
 * Neither variant can override floor, intensity or avoid-area restrictions. */
function preferredPushupIds(preferences: MovePreferences): string[] {
  return preferences.experience === 'intermedio' || preferences.experience === 'avanzado'
    ? ['pushup', 'knee-pushup']
    : ['knee-pushup'];
}

function prioritizeChestExercises(
  eligible: MoveExercise[],
  preferences: MovePreferences,
  intensity: MoveIntensity,
  prefersLoads: boolean,
): MoveExercise[] {
  if (MOVE_INTENSITY_RANK[intensity] < MOVE_INTENSITY_RANK.moderada) return eligible;
  const classic = preferredPushupIds(preferences)
    .map(id => eligible.find(exercise => exercise.id === id))
    .find((exercise): exercise is MoveExercise => Boolean(exercise));
  if (!classic) return eligible;
  const remaining = eligible.filter(exercise => exercise.id !== classic.id);
  if (!prefersLoads) return [classic, ...remaining];
  // Keep registered weights first, but don't fill the entire chest preview
  // with loaded presses while the most familiar bodyweight move is eligible.
  const loaded = remaining.filter(exercise => Boolean(exercise.equipment?.length));
  const bodyweight = remaining.filter(exercise => !exercise.equipment?.length);
  return [...loaded.slice(0, 2), classic, ...loaded.slice(2), ...bodyweight];
}

// Alterna grupos musculares, usa solo ejercicios realmente compatibles
// y no confunde zona de entrenamiento con las zonas que el usuario evita.
export function compatibleTargetedExercises(preferences: MovePreferences, intensity: MoveIntensity) {
  const prefersLoads = (preferences.focus === 'fuerza'
    || preferences.goal === 'fuerza' || preferences.goal === 'musculo')
    && MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK.suave;
  const groups = preferences.targetMuscles.map((group) => {
    const eligible = MOVE_MUSCLE_EXERCISE_IDS[group]
      .map((id) => MOVE_EXERCISE_BY_ID[id])
      .filter((exercise): exercise is MoveExercise => Boolean(exercise))
      .filter((exercise) => moveExerciseCompatible(exercise, preferences, intensity))
      .filter(exercise => !wantsStrength(preferences) || intensity === 'recuperacion' || isStrengthMovement(exercise))
      // Weight-based exercises still lead when strength and owned equipment match.
      .sort((left, right) => {
        if (!prefersLoads) return 0;
        const leftLoaded = left.equipment?.length ? 1 : 0;
        const rightLoaded = right.equipment?.length ? 1 : 0;
        return rightLoaded - leftLoaded;
      });
    return group === 'pecho'
      ? prioritizeChestExercises(eligible, preferences, intensity, prefersLoads)
      : eligible;
  });
  const ordered: MoveExercise[] = [];
  const max = Math.max(0, ...groups.map((items) => items.length));
  for (let index = 0; index < max; index += 1) {
    for (const items of groups) {
      const item = items[index];
      if (item && !ordered.some((existing) => existing.id === item.id)) ordered.push(item);
    }
  }
  return ordered;
}

/** Prefer eligible exercises not performed in the previous session.
 * Original muscle round-robin order remains the tiebreaker; no randomness. */
function freshTargetedExercises(
  preferences: MovePreferences, intensity: MoveIntensity, progression: MoveProgressionContext,
): MoveExercise[] {
  const previous = new Set(progression.previousExerciseIds ?? []);
  const eligible = compatibleTargetedExercises(preferences, intensity);
  const fresh = eligible.filter(exercise => !previous.has(exercise.id));
  const repeated = eligible.filter(exercise => previous.has(exercise.id));
  return [...fresh, ...repeated];
}

function orderedIds(preferences: MovePreferences, intensity: MoveIntensity, progression: MoveProgressionContext = {}) {
  if (preferences.targetMuscles.length) {
    return freshTargetedExercises(preferences, intensity, progression).map((exercise) => exercise.id);
  }
  let order = [...(FOCUS_ORDER[preferences.focus] ?? FOCUS_ORDER.equilibrado)];
  // Classic compound patterns are the lead of a regular strength/balanced
  // workout. Keep gentle movement first on recovery, mobility or low energy.
  const strengthBasics = MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK.moderada
    && (preferences.focus === 'fuerza'
      || (preferences.focus === 'equilibrado'
        && preferences.goal !== 'condicion' && preferences.goal !== 'movilidad'));
  if (strengthBasics) {
    const floorBasics = preferences.floorAllowed
      ? [preferredPushupIds(preferences)[0], preferences.experience === 'intermedio' || preferences.experience === 'avanzado' ? 'plank' : 'plank-knees']
      : [];
    const basics = preferences.focus === 'fuerza'
      ? ['squat', ...floorBasics.slice(0, 1), 'reverse-lunge', ...floorBasics.slice(1), 'hip-hinge']
      : ['squat', ...floorBasics.slice(0, 1), 'reverse-lunge', ...floorBasics.slice(1), 'march'];
    order = [...basics, ...order.filter(id => !basics.includes(id))];
  }
  if (preferences.focus === 'equilibrado' && preferences.goal === 'condicion') order = [...CONDITIONING_PREFIX, ...order];
  if (preferences.focus === 'equilibrado' && preferences.goal === 'movilidad') order = [...MOBILITY_PREFIX, ...order];

  const loadGoal = preferences.goal === 'fuerza' || preferences.goal === 'musculo' || preferences.focus === 'fuerza';
  if (loadGoal && MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK.suave) {
    const loadLimit = intensity === 'suave' ? 1 : loadPriorityCount(preferences);
    const compatibleLoaded = LOADED_ORDER
      .map((id) => MOVE_EXERCISE_BY_ID[id])
      .filter((exercise): exercise is MoveExercise => Boolean(exercise))
      .filter((exercise) => moveExerciseCompatible(exercise, preferences, intensity))
      .map((exercise) => exercise.id)
      .slice(0, loadLimit);
    if (compatibleLoaded.length) order = [...compatibleLoaded, ...order];
  }
  return order;
}

function idsFor(
  preferences: MovePreferences,
  count: number,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
) {
  const order = orderedIds(preferences, intensity, progression);
  const selected: MoveExercise[] = [];
  let cursor = 0;
  while (selected.length < count) {
    const base = MOVE_EXERCISE_BY_ID[order[cursor % order.length]] ?? MOVE_EXERCISE_BY_ID.breathing;
    selected.push(compatibleExercise(base, preferences, intensity, progression));
    cursor += 1;
  }
  if (selected.length && !preferences.targetMuscles.length) selected[selected.length - 1] = firstSafeFallback(preferences, intensity);
  return selected;
}

function restSecondsFor(targetMinutes: number, intensity: MoveIntensity) {
  const base = targetMinutes <= 5 ? 8 : targetMinutes <= 10 ? 10 : 12;
  if (intensity === 'recuperacion') return base + 10;
  if (intensity === 'suave') return base + 5;
  if (intensity === 'alta') return Math.max(5, base - 3);
  return base;
}

export function resolveMoveTrainingStyle(
  value: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
): MoveResolvedTrainingStyle {
  const targetMinutes = supportedDuration(value);
  if (intensity === 'recuperacion' || preferences.focus === 'movilidad' || (preferences.goal === 'movilidad' && preferences.focus !== 'fuerza')) return 'intervalos';
  // 10-minute gentle strength is a light movement circuit, not multi-set
  // lifting that can accidentally multiply weighted repetitions.
  if (targetMinutes <= 10 && intensity === 'suave') return 'intervalos';
  if (preferences.targetMuscles.length && preferences.trainingStyle === 'auto') return targetMinutes >= 10 ? 'series' : 'intervalos';

  if (preferences.trainingStyle === 'intervalos') return 'intervalos';
  if (preferences.trainingStyle === 'series') return targetMinutes >= 10 ? 'series' : 'intervalos';
  if (preferences.trainingStyle === 'amrap') {
    return targetMinutes >= 10 && MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK.moderada ? 'amrap' : 'intervalos';
  }

  if (
    targetMinutes >= 20
    && MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK.moderada
    && preferences.focus !== 'fuerza'
    && (preferences.goal === 'condicion' || preferences.focus === 'activar')
  ) return 'amrap';

  if (
    targetMinutes >= 10
    && (preferences.goal === 'fuerza' || preferences.goal === 'musculo' || preferences.focus === 'fuerza')
  ) return 'series';

  return 'intervalos';
}

function intervalRoutine(
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
  movements?: MoveExercise[],
): MoveRoutine {
  const proposedExercises = movements
    ? Array.from({ length: STEP_COUNT[targetMinutes] }, (_, slot) => movements[slot % movements.length])
    : idsFor(preferences, STEP_COUNT[targetMinutes], intensity, progression);
  // At most one externally weighted *step* in a short gentle circuit.
  let loadedSteps = 0;
  const exercises = proposedExercises.map(exercise => {
    if (!(targetMinutes <= 10 && intensity === 'suave' && exercise.equipment?.length)) return exercise;
    loadedSteps++;
    if (loadedSteps === 1) return exercise;
    return MOVE_EXERCISE_LIBRARY.find(candidate => candidate.family === exercise.family
      && !candidate.equipment?.length && moveExerciseCompatible(candidate, preferences, intensity))
      ?? firstSafeFallback(preferences, intensity);
  });
  const restAfterSec = restSecondsFor(targetMinutes, intensity);
  const targetSeconds = targetMinutes * 60;
  const restBudget = restAfterSec * Math.max(0, exercises.length - 1);
  const exerciseBudget = targetSeconds - restBudget;
  const base = Math.floor(exerciseBudget / exercises.length);
  let remaining = exerciseBudget - base * exercises.length;

  const steps = exercises.map((exercise, slot) => {
    const durationSec = base + (remaining > 0 ? 1 : 0);
    if (remaining > 0) remaining -= 1;
    return {
      slot,
      exercise,
      durationSec,
      restAfterSec: slot === exercises.length - 1 ? 0 : restAfterSec,
      mode: 'timed' as const,
    };
  });

  return {
    id: `move-${targetMinutes}-${preferences.focus}-${intensity}-intervalos-${moveFeedbackDifficultyDelta(progression.lastFeedback, progression.lastEndedEarly)}`,
    targetMinutes,
    intensity,
    style: 'intervalos',
    steps,
    totalSeconds: steps.reduce((total, step) => total + step.durationSec + step.restAfterSec, 0),
  };
}

function templateExercise(
  item: TrainerSetTemplateItem,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
) {
  const base = MOVE_EXERCISE_BY_ID[item.exerciseId];
  if (!base) return null;
  return progressionAdjustedExercise(base, preferences, intensity, progression);
}

function templateScore(
  template: TrainerSetTemplate,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
) {
  const compatible = template.items.filter((item) => templateExercise(item, preferences, intensity, progression)).length;
  const goalBoost = template.goals.includes(preferences.goal) ? 3 : 0;
  return compatible * 10 + goalBoost;
}

function selectSetTemplate(
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
) {
  return [...TRAINER_SET_TEMPLATES].sort(
    (a, b) => templateScore(b, preferences, intensity, progression) - templateScore(a, preferences, intensity, progression),
  )[0];
}

function adaptedSetCount(sourceSets: number, targetMinutes: number, intensity: MoveIntensity) {
  let cap = targetMinutes <= 10 ? 3 : targetMinutes <= 20 ? 4 : 5;
  if (intensity === 'suave') cap = Math.min(cap, 3);
  return Math.max(2, Math.min(sourceSets, cap));
}

/** A regular bodyweight strength session should not depend on gym-machine
 * templates that leave only one eligible exercise (or wall-press).
 * Keep the same set/rest semantics without inventing equipment. */
function bodyweightSeriesRoutine(
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveRoutine | null {
  const basics = ['squat', ...preferredPushupIds(preferences).slice(0, 1), 'reverse-lunge',
    preferences.experience === 'intermedio' || preferences.experience === 'avanzado' ? 'plank' : 'plank-knees'];
  const exercises = basics
    .map(id => MOVE_EXERCISE_BY_ID[id])
    .filter((exercise): exercise is MoveExercise => Boolean(exercise && moveExerciseCompatible(exercise, preferences, intensity)))
    .map(exercise => progressionAdjustedExercise(exercise, preferences, intensity, progression) ?? exercise)
    .filter((exercise, index, array) => array.findIndex(item => item.id === exercise.id) === index)
    .slice(0, targetMinutes <= 10 ? 2 : targetMinutes <= 20 ? 3 : 4);
  if (exercises.length < 2) return null;
  const setCount = targetMinutes >= 45 ? 4 : targetMinutes <= 10 ? 2 : 3;
  const steps: MoveStep[] = [];
  for (const exercise of exercises) {
    for (let setNumber = 1; setNumber <= setCount; setNumber += 1) {
      steps.push({
        slot: steps.length, exercise, durationSec: 45,
        restAfterSec: TRAINER_SOURCE_RULES.structuredRestSec,
        mode: 'set',
        setNumber, setCount,
        repsLabel: exercise.pattern === 'core' ? '20–30 s' : '8–12',
        blockLabel: 'Fuerza · básicos con peso corporal',
      });
    }
  }
  steps[steps.length - 1].restAfterSec = 0;
  return {
    id: `move-${targetMinutes}-bodyweight-strength-${intensity}-series`,
    targetMinutes, intensity, style: 'series', steps,
    totalSeconds: steps.reduce((sum, step) => sum + step.durationSec + step.restAfterSec, 0),
    sourceTemplate: 'bodyweight-basics',
  };
}

function seriesRoutine(
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveRoutine | null {
  const template = selectSetTemplate(preferences, intensity, progression);
  if (!template) return null;

  const exerciseLimit = targetMinutes <= 10 ? 2 : targetMinutes <= 20 ? 3 : 4;
  const items = template.items
    .map((item) => {
      const exercise = templateExercise(item, preferences, intensity, progression);
      return exercise ? { item, exercise } : null;
    })
    .filter((item): item is { item: TrainerSetTemplateItem; exercise: MoveExercise } => Boolean(item))
    .slice(0, exerciseLimit);

  if (items.length < 2) return null;

  const steps: MoveStep[] = [];
  const restSec = targetMinutes <= 10 ? 60 : TRAINER_SOURCE_RULES.structuredRestSec;

  for (const { item, exercise } of items) {
    const exactSourceVariant = exercise.id === item.exerciseId;
    const setCount = exactSourceVariant
      ? adaptedSetCount(item.sets, targetMinutes, intensity)
      : Math.min(3, adaptedSetCount(item.sets, targetMinutes, intensity));
    const repsLabel = exactSourceVariant ? item.reps : (item.unilateral ? '10/lado' : '10');

    for (let setNumber = 1; setNumber <= setCount; setNumber += 1) {
      steps.push({
        slot: steps.length,
        exercise,
        durationSec: 35,
        restAfterSec: restSec,
        mode: 'set',
        setNumber,
        setCount,
        repsLabel,
        blockLabel: template.title,
      });
    }
  }

  if (steps.length) steps[steps.length - 1].restAfterSec = 0;

  return {
    id: `move-${targetMinutes}-${preferences.focus}-${intensity}-series-${template.id}-${moveFeedbackDifficultyDelta(progression.lastFeedback, progression.lastEndedEarly)}`,
    targetMinutes,
    intensity,
    style: 'series',
    steps,
    totalSeconds: steps.reduce((total, step) => total + step.durationSec + step.restAfterSec, 0),
    sourceTemplate: template.id,
  };
}

function amrapRoutine(
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveRoutine | null {
  const circuit = TRAINER_AMRAP_ITEMS
    .map((item) => {
      const base = MOVE_EXERCISE_BY_ID[item.exerciseId];
      if (!base) return null;
      const exercise = progressionAdjustedExercise(base, preferences, intensity, progression);
      return exercise ? { exercise, repsLabel: item.reps } : null;
    })
    .filter((item): item is MoveCircuitItem => Boolean(item));

  const uniqueCircuit = circuit.filter(
    (item, index, all) => all.findIndex((candidate) => candidate.exercise.id === item.exercise.id) === index,
  ).slice(0, 6);

  if (uniqueCircuit.length < 3) return null;

  const roundCount = targetMinutes >= 20 ? 3 : 1;
  const steps: MoveStep[] = Array.from({ length: roundCount }, (_, index) => ({
    slot: index,
    exercise: uniqueCircuit[0].exercise,
    durationSec: TRAINER_SOURCE_RULES.amrapWorkSec,
    restAfterSec: index === roundCount - 1 ? 0 : TRAINER_SOURCE_RULES.amrapRestSec,
    mode: 'amrap',
    roundNumber: index + 1,
    roundCount,
    circuit: uniqueCircuit,
    blockLabel: 'AMRAP',
  }));

  return {
    id: `move-${targetMinutes}-${preferences.focus}-${intensity}-amrap-${moveFeedbackDifficultyDelta(progression.lastFeedback, progression.lastEndedEarly)}`,
    targetMinutes,
    intensity,
    style: 'amrap',
    steps,
    totalSeconds: steps.reduce((total, step) => total + step.durationSec + step.restAfterSec, 0),
    sourceTemplate: 'trainer-amrap-5-2',
  };
}

// Extiende las sesiones estructuradas largas con bloques cronometrados compatibles,
// sin modificar las rutinas históricas de 5/10/20/30 minutos.
function extendStructuredRoutine(
  routine: MoveRoutine,
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveRoutine {
  const missingSeconds = targetMinutes * 60 - routine.totalSeconds;
  if (targetMinutes <= 30 || missingSeconds <= 0) return routine;

  const count = Math.max(1, Math.ceil(missingSeconds / 180));
  const restSec = intensity === 'suave' ? 20 : 10;
  const exerciseSeconds = missingSeconds - restSec * (count - 1);
  const each = Math.floor(exerciseSeconds / count);
  let spare = exerciseSeconds - each * count;
  const fillers = idsFor(preferences, count, intensity, progression).map((exercise, index) => {
    const durationSec = each + (spare > 0 ? 1 : 0);
    if (spare > 0) spare -= 1;
    return {
      slot: routine.steps.length + index,
      exercise,
      durationSec,
      restAfterSec: index === count - 1 ? 0 : restSec,
      mode: 'timed' as const,
    };
  });

  return { ...routine, steps: [...routine.steps, ...fillers], totalSeconds: targetMinutes * 60 };
}

// Respeta el enfoque muscular incluso en sesiones estructuradas. El volumen
// sigue adaptándose a duración, intensidad, equipamiento y feedback.
function targetedSeriesRoutine(
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveRoutine | null {
  const exercises = freshTargetedExercises(preferences, intensity, progression)
    .slice(0, targetMinutes >= 45 ? 6 : 4)
    .map((exercise) => preserveSelectedClassic(exercise, preferences, intensity, progression)
      ?? progressionAdjustedExercise(exercise, preferences, intensity, progression) ?? exercise);
  const unique = exercises.filter((exercise, i) => exercises.findIndex((item) => item.id === exercise.id) === i);
  if (!unique.length) return null;
  const setCount = intensity === 'suave' ? 2 : targetMinutes >= 45 ? 4 : 3;
  const restSec = intensity === 'suave' ? 60 : TRAINER_SOURCE_RULES.structuredRestSec;
  const steps: MoveStep[] = [];
  for (const exercise of unique) {
    for (let setNumber = 1; setNumber <= setCount; setNumber += 1) {
      steps.push({
        slot: steps.length,
        exercise,
        durationSec: 45,
        restAfterSec: restSec,
        mode: 'set',
        setNumber,
        setCount,
        repsLabel: intensity === 'suave' ? '8-10' : '8-12',
        blockLabel: 'Grupos musculares seleccionados',
      });
    }
  }
  steps[steps.length - 1].restAfterSec = 0;
  return {
    id: `move-muscles-${preferences.targetMuscles.join('-')}-${targetMinutes}-${intensity}-series`,
    targetMinutes,
    intensity,
    style: 'series',
    steps,
    totalSeconds: steps.reduce((sum, step) => sum + step.durationSec + step.restAfterSec, 0),
    sourceTemplate: 'muscle-target',
  };
}

function targetedAmrapRoutine(
  targetMinutes: number,
  preferences: MovePreferences,
  intensity: MoveIntensity,
  progression: MoveProgressionContext,
): MoveRoutine | null {
  const exercises = freshTargetedExercises(preferences, intensity, progression).slice(0, 6);
  if (exercises.length < 3) return null;
  const circuit = exercises.map((exercise) => ({
    exercise: preserveSelectedClassic(exercise, preferences, intensity, progression)
      ?? progressionAdjustedExercise(exercise, preferences, intensity, progression) ?? exercise,
    repsLabel: '8-12',
  }));
  const roundCount = targetMinutes >= 20 ? 3 : 1;
  const steps: MoveStep[] = Array.from({ length: roundCount }, (_, index) => ({
    slot: index,
    exercise: circuit[0].exercise,
    durationSec: TRAINER_SOURCE_RULES.amrapWorkSec,
    restAfterSec: index === roundCount - 1 ? 0 : TRAINER_SOURCE_RULES.amrapRestSec,
    mode: 'amrap',
    roundNumber: index + 1,
    roundCount,
    circuit,
    blockLabel: 'AMRAP por músculos',
  }));
  return {
    id: `move-muscles-${preferences.targetMuscles.join('-')}-${targetMinutes}-amrap`,
    targetMinutes, intensity, style: 'amrap', steps,
    totalSeconds: steps.reduce((sum, step) => sum + step.durationSec + step.restAfterSec, 0),
    sourceTemplate: 'muscle-amrap',
  };
}

function templateRoutineForDuration(
  value: number,
  preferences: MovePreferences = DEFAULT_MOVE_PREFERENCES,
  intensity: MoveIntensity = 'moderada',
  progression: MoveProgressionContext = {},
): MoveRoutine {
  const targetMinutes = supportedDuration(value);
  const requestedStyle = resolveMoveTrainingStyle(targetMinutes, preferences, intensity);

  if (preferences.targetMuscles.length) {
    if (requestedStyle === 'series') {
      const focused = targetedSeriesRoutine(targetMinutes, preferences, intensity, progression);
      if (focused) return extendStructuredRoutine(focused, targetMinutes, preferences, intensity, progression);
    }
    if (requestedStyle === 'amrap') {
      const focused = targetedAmrapRoutine(targetMinutes, preferences, intensity, progression);
      if (focused) return extendStructuredRoutine(focused, targetMinutes, preferences, intensity, progression);
    }
    return intervalRoutine(targetMinutes, preferences, intensity, progression);
  }

  if (requestedStyle === 'series') {
    const strengthGoal = preferences.focus === 'fuerza'
      || preferences.goal === 'fuerza' || preferences.goal === 'musculo';
    const hasCompatibleExternalLoad = LOADED_ORDER.some(id => {
      const exercise = MOVE_EXERCISE_BY_ID[id];
      return Boolean(exercise?.equipment?.length && moveExerciseCompatible(exercise, preferences, intensity));
    });
    if (strengthGoal && MOVE_INTENSITY_RANK[intensity] >= MOVE_INTENSITY_RANK.moderada
      && !hasCompatibleExternalLoad) {
      const bodyweight = bodyweightSeriesRoutine(targetMinutes, preferences, intensity, progression);
      if (bodyweight) return extendStructuredRoutine(bodyweight, targetMinutes, preferences, intensity, progression);
    }
    const structured = seriesRoutine(targetMinutes, preferences, intensity, progression);
    if (structured) return extendStructuredRoutine(structured, targetMinutes, preferences, intensity, progression);
  }

  if (requestedStyle === 'amrap') {
    const structured = amrapRoutine(targetMinutes, preferences, intensity, progression);
    if (structured) return extendStructuredRoutine(structured, targetMinutes, preferences, intensity, progression);
  }

  return intervalRoutine(targetMinutes, preferences, intensity, progression);
}

export function routineForDuration(
  value: number,
  preferences: MovePreferences = DEFAULT_MOVE_PREFERENCES,
  intensity: MoveIntensity = 'moderada',
  progression: MoveProgressionContext = {},
): MoveRoutine {
  const minutes = supportedDuration(value);
  const style = resolveMoveTrainingStyle(minutes, preferences, intensity);
  if (minutes >= 30 && preferences.equipment.barbellSetup === 'assembled' && !moveEquipmentAvailable('barbell', preferences)) {
    return { id: 'move-incomplete-bar', targetMinutes: minutes, intensity, style, steps: [], totalSeconds: 0,
      unavailable: 'Registra dos mancuernas del mismo peso y el peso total de la barra armada o cambia de montaje.' };
  }
  if (minutes >= 30 && intensity !== 'recuperacion' && (style === 'series' || wantsStrength(preferences))) {
    const pool = preferences.targetMuscles.length
      ? compatibleTargetedExercises(preferences, intensity)
      : compatibleLibraryExercises(preferences, intensity);
    const selected = selectStrengthExercises(pool, preferences, intensity, minutes, progression);
    if (style === 'series') return strengthSeries(minutes, intensity, selected, progression);
    const minimum = minutes === 30 ? 3 : minutes === 45 ? 4 : 5;
    if (selected.length < minimum) return insufficientRoutine(minutes, intensity, style, selected.length, minimum);
    return style === 'amrap' ? strengthCircuit(minutes, intensity, selected)
      : intervalRoutine(minutes, preferences, intensity, progression, selected);
  }
  const routine = templateRoutineForDuration(value, preferences, intensity, progression);
  if (minutes < 30) return routine;
  const actual = routineExercises(routine).filter(exercise => exercise.id !== REST_FALLBACK.id);
  if (actual.length < 2) return insufficientRoutine(minutes, intensity, routine.style, actual.length, 2);
  return routine;
}

export function previewForDuration(
  value: number,
  preferences: MovePreferences = DEFAULT_MOVE_PREFERENCES,
  intensity: MoveIntensity = 'moderada',
  progression: MoveProgressionContext = {},
) {
  return routineExercises(routineForDuration(value, preferences, intensity, progression)).slice(0, 4);
}

export function routineExercises(routine: MoveRoutine) {
  const unique: MoveExercise[] = [];

  for (const step of routine.steps) {
    const candidates = step.mode === 'amrap' && step.circuit?.length
      ? step.circuit.map((item) => item.exercise)
      : [step.exercise];
    for (const exercise of candidates) {
      if (!unique.some((item) => item.id === exercise.id)) unique.push(exercise);
    }
  }

  return unique;
}

export function routineExercisePrescription(routine: MoveRoutine, exerciseId: string) {
  for (const step of routine.steps) {
    if (step.mode === 'set' && step.exercise.id === exerciseId) {
      return `${step.setCount ?? 1}×${step.repsLabel ?? 'reps'} · descanso ${step.restAfterSec || TRAINER_SOURCE_RULES.structuredRestSec}s`;
    }
    if (step.mode === 'amrap') {
      const item = step.circuit?.find((candidate) => candidate.exercise.id === exerciseId);
      if (item) return `${item.repsLabel} · AMRAP`;
    }
  }
  return null;
}

export function routineStyleLabel(style: MoveResolvedTrainingStyle) {
  if (style === 'series') return 'Series + repeticiones';
  if (style === 'amrap') return 'AMRAP';
  return 'Intervalos';
}

export function routineSummary(routine: MoveRoutine) {
  if (routine.style === 'series') {
    const uniqueExercises = new Set(routine.steps.map((step) => step.exercise.id)).size;
    return `${uniqueExercises} ejercicios · series/repeticiones · descanso estructurado`;
  }
  if (routine.style === 'amrap') {
    const rounds = routine.steps[0]?.roundCount ?? routine.steps.length;
    const items = routine.steps[0]?.circuit?.length ?? 0;
    return `${rounds} ronda${rounds === 1 ? '' : 's'} · hasta 5 min de trabajo · 2 min de descanso · ${items} ejercicios`;
  }
  return `${Math.round(routine.totalSeconds / 60)} min por intervalos adaptativos`;
}

export function exerciseById(id: string | undefined, fallback: MoveExercise) {
  return id ? MOVE_EXERCISE_BY_ID[id] ?? fallback : fallback;
}

export function alternateExercise(
  current: MoveExercise,
  preferences: MovePreferences,
  intensity: MoveIntensity = 'moderada',
  occupied: readonly string[] = [],
  strengthSet = false,
) {
  if (intensity !== 'recuperacion' && (wantsStrength(preferences) || strengthSet)) {
    const candidates = preferences.targetMuscles.length
      ? compatibleTargetedExercises(preferences, intensity) : compatibleLibraryExercises(preferences, intensity);
    const compatible = candidates.filter(exercise => exercise.id !== current.id && !occupied.includes(exercise.id)
      && isStrengthMovement(exercise) && measuredInSeconds(exercise) === measuredInSeconds(current)
      && (exercise.family === current.family || exercise.pattern === current.pattern));
    const priority = (exercise: MoveExercise) => Number(exercise.family === current.family) * 10
      + Number(Boolean(exercise.equipment?.length)) * 5 - Math.abs(exercise.difficulty - current.difficulty);
    return compatible.sort((a, b) => priority(b) - priority(a))[0] ?? current;
  }
  const sameFamily = MOVE_EXERCISE_LIBRARY
    .filter((exercise) => exercise.family === current.family && exercise.id !== current.id)
    .filter((exercise) => moveExerciseCompatible(exercise, preferences, intensity))
    .sort((a, b) => {
      const distanceA = Math.abs(a.difficulty - current.difficulty);
      const distanceB = Math.abs(b.difficulty - current.difficulty);
      if (distanceA !== distanceB) return distanceA - distanceB;
      return a.difficulty - b.difficulty;
    });

  if (sameFamily[0]) return sameFamily[0];
  const explicitSwap = MOVE_EXERCISE_BY_ID[current.swapWith];
  if (explicitSwap && moveExerciseCompatible(explicitSwap, preferences, intensity)) return explicitSwap;
  return firstSafeFallback(preferences, intensity);
}

export function moveExerciseEquipmentLabel(exercise: MoveExercise, preferences: MovePreferences) {
  const labels = (exercise.equipment ?? [])
    .map((item) => {
      if (item === 'dumbbells' && exercise.singleDumbbell && moveEquipmentAvailable(item, preferences)) {
        const kg = [...new Set(dumbbellWeights(preferences.equipment))];
        return `1 mancuerna · ${kg.join(' o ')} kg`;
      }
      return moveEquipmentLabel(item, preferences);
    })
    .filter((item): item is string => Boolean(item));
  return labels.length ? labels.join(' · ') : null;
}

export function exerciseCueForPreferences(exercise: MoveExercise, preferences: MovePreferences) {
  const equipment = moveExerciseEquipmentLabel(exercise, preferences);
  if (!equipment) return exercise.cue;
  return `${exercise.cue} Equipo registrado: ${equipment}. Si ese nivel no se siente controlable, cambia el ejercicio.`;
}

export function compatibleLibraryExercises(
  preferences: MovePreferences,
  intensity: MoveIntensity = 'moderada',
) {
  return MOVE_EXERCISE_LIBRARY.filter((exercise) => moveExerciseCompatible(exercise, preferences, intensity));
}

