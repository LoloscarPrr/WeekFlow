import type { Energy } from '@/src/domain/entities/DailyState';
import { sanitizeTargetMuscles, type MoveMuscleGroup } from './muscles';
export type { MoveMuscleGroup } from './muscles';
import type { Shift } from '@/src/domain/entities/Shift';

export type MoveFocus = 'equilibrado' | 'activar' | 'fuerza' | 'movilidad';
export type MoveAvoidArea = 'shoulders' | 'knees' | 'wrists' | 'lowerBack';
export type MoveExperience = 'sin_definir' | 'principiante' | 'intermedio' | 'avanzado';
export type MoveGoal = 'bienestar' | 'fuerza' | 'musculo' | 'condicion' | 'movilidad';
export type MoveIntensity = 'recuperacion' | 'suave' | 'moderada' | 'alta';
export type MoveTrainingStyle = 'auto' | 'intervalos' | 'series' | 'amrap';
export type MoveResolvedTrainingStyle = Exclude<MoveTrainingStyle, 'auto'>;
export type MoveEquipmentType = 'dumbbells' | 'kettlebell' | 'band' | 'barbell' | 'bench' | 'pullupBar' | 'cable' | 'machine' | 'suspension' | 'medicineBall' | 'jumpRope' | 'stepBox' | 'foamRoller' | 'weightedVest' | 'battleRope' | 'parallelBars';

export type BarbellSetup = 'independent' | 'loose' | 'assembled';

export type MoveEquipment = {
  // Missing on old profiles, which recorded a single weight per dumbbell.
  secondDumbbellKg?: number | null;
  barbellSetup?: BarbellSetup;
  dumbbellsKg: number | null;
  kettlebellKg: number | null;
  resistanceBand: boolean;
  barbellKg: number | null;
  bench: boolean;
  pullupBar: boolean;
  cableMachine: boolean;
  gymMachines: boolean;
  suspensionTrainer: boolean;
  medicineBallKg: number | null;
  jumpRope: boolean;
  stepBox: boolean;
  foamRoller: boolean;
  weightedVestKg: number | null;
  battleRope: boolean;
  parallelBars: boolean;
};

export type MoveEquipmentLoadField = 'dumbbellsKg' | 'secondDumbbellKg' | 'kettlebellKg' | 'barbellKg' | 'medicineBallKg' | 'weightedVestKg';
export type MoveEquipmentToggleField =
  | 'resistanceBand'
  | 'bench'
  | 'pullupBar'
  | 'cableMachine'
  | 'gymMachines'
  | 'suspensionTrainer'
  | 'jumpRope'
  | 'stepBox'
  | 'foamRoller'
  | 'battleRope'
  | 'parallelBars';

export type MovePreferences = {
  focus: MoveFocus;
  // Move es un pilar: objetivos independientes de Habit.
  weeklyTargetSessions: number; // 0 = no programar automáticamente
  preferredSessionMinutes: 30 | 45 | 60;
  targetMuscles: MoveMuscleGroup[];
  floorAllowed: boolean;
  chairAvailable: boolean;
  avoidAreas: MoveAvoidArea[];
  experience: MoveExperience;
  goal: MoveGoal;
  goals?: MoveGoal[]; // Optional for legacy profiles; goal remains the first selection.
  weightKg: number | null;
  heightCm: number | null;
  equipment: MoveEquipment;
  lowImpactOnly: boolean;
  excludedExerciseIds: string[];
  trainingStyle: MoveTrainingStyle;
};

export const DEFAULT_MOVE_EQUIPMENT: MoveEquipment = {
  dumbbellsKg: null,
  kettlebellKg: null,
  resistanceBand: false,
  barbellKg: null,
  bench: false,
  pullupBar: false,
  cableMachine: false,
  gymMachines: false,
  suspensionTrainer: false,
  medicineBallKg: null,
  jumpRope: false,
  stepBox: false,
  foamRoller: false,
  weightedVestKg: null,
  battleRope: false,
  parallelBars: false,
};

export const DEFAULT_MOVE_PREFERENCES: MovePreferences = {
  focus: 'equilibrado',
  weeklyTargetSessions: 3,
  preferredSessionMinutes: 30,
  targetMuscles: [],
  floorAllowed: false,
  chairAvailable: true,
  avoidAreas: [],
  experience: 'sin_definir',
  goal: 'bienestar',
  weightKg: null,
  heightCm: null,
  equipment: DEFAULT_MOVE_EQUIPMENT,
  lowImpactOnly: false,
  excludedExerciseIds: [],
  trainingStyle: 'auto',
};

export const MOVE_FOCUS_OPTIONS: { value: MoveFocus; label: string; icon: string; copy: string }[] = [
  { value: 'equilibrado', label: 'Equilibrado', icon: '⚖️', copy: 'Combina movilidad, activación y fuerza general sin ir a un extremo.' },
  { value: 'activar', label: 'Activarme', icon: '⚡', copy: 'Movimiento continuo y dinámico para subir el ritmo de forma progresiva.' },
  { value: 'fuerza', label: 'Fuerza', icon: '💪', copy: 'Fuerza general controlada con tu cuerpo y el equipo que realmente tengas.' },
  { value: 'movilidad', label: 'Movilidad', icon: '🌿', copy: 'Mover articulaciones y soltar rigidez con rango cómodo y baja intensidad.' },
];

export const MOVE_AVOID_AREA_OPTIONS: { value: MoveAvoidArea; label: string; icon: string }[] = [
  { value: 'shoulders', label: 'Hombros', icon: '🙆' },
  { value: 'knees', label: 'Rodillas', icon: '🦵' },
  { value: 'wrists', label: 'Muñecas', icon: '🤲' },
  { value: 'lowerBack', label: 'Espalda baja', icon: '🧍' },
];

export const MOVE_EXPERIENCE_OPTIONS: { value: MoveExperience; label: string }[] = [
  { value: 'sin_definir', label: 'Sin definir' },
  { value: 'principiante', label: 'Principiante' },
  { value: 'intermedio', label: 'Intermedio' },
  { value: 'avanzado', label: 'Avanzado' },
];

export const MOVE_GOAL_OPTIONS: { value: MoveGoal; label: string }[] = [
  { value: 'bienestar', label: 'Bienestar' },
  { value: 'fuerza', label: 'Fuerza' },
  { value: 'musculo', label: 'Músculo' },
  { value: 'condicion', label: 'Condición' },
  { value: 'movilidad', label: 'Movilidad' },
];

export const MOVE_INTENSITY_LABELS: Record<MoveIntensity, string> = {
  recuperacion: 'Recuperación',
  suave: 'Suave',
  moderada: 'Moderada',
  alta: 'Alta',
};

export const MOVE_INTENSITY_RANK: Record<MoveIntensity, number> = {
  recuperacion: 0,
  suave: 1,
  moderada: 2,
  alta: 3,
};

export const MOVE_EXPERIENCE_RANK: Record<MoveExperience, number> = {
  sin_definir: 99,
  principiante: 0,
  intermedio: 1,
  avanzado: 2,
};

const MOVE_AVOID_AREAS = new Set<MoveAvoidArea>(MOVE_AVOID_AREA_OPTIONS.map((item) => item.value));
const MOVE_EXPERIENCES = new Set<MoveExperience>(MOVE_EXPERIENCE_OPTIONS.map((item) => item.value));
const MOVE_GOALS = new Set<MoveGoal>(MOVE_GOAL_OPTIONS.map((item) => item.value));

function baseMinutes(energy: Energy) {
  // El tiempo mínimo es explícito; los días difíciles se ajustan en intensidad.
  return energy === 'vigoroso' ? 45 : 30;
}

function previousIntensity(value: MoveIntensity): MoveIntensity {
  if (value === 'alta') return 'moderada';
  if (value === 'moderada') return 'suave';
  if (value === 'suave') return 'recuperacion';
  return 'recuperacion';
}

function normalizedNumber(value: unknown, min: number, max: number) {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
      ? Number(value.replace(',', '.'))
      : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return Math.round(parsed * 100) / 100;
}

export function recommendMoveMinutes(
  energy: Energy,
  lastFeedback: string | null | undefined,
  shift: Shift,
  lastEndedEarly = false,
) {
  let minutes = baseMinutes(energy);

  if (lastFeedback === 'Demasiado' || lastFeedback === 'Difícil' || lastEndedEarly) minutes = 30;
  if (shift.type !== 'off') minutes = 30;
  return minutes;
}

export function recommendMoveIntensity(
  energy: Energy,
  experience: MoveExperience,
  lastFeedback: string | null | undefined,
  lastEndedEarly = false,
): MoveIntensity {
  let intensity: MoveIntensity;
  if (energy === 'agotado') intensity = 'recuperacion';
  else if (energy === 'cansado') intensity = 'suave';
  else if (energy === 'vigoroso' && (experience === 'intermedio' || experience === 'avanzado')) intensity = 'alta';
  else intensity = 'moderada';

  if (lastFeedback === 'Demasiado') return 'recuperacion';
  if (lastFeedback === 'Difícil') return previousIntensity(intensity);
  if (lastEndedEarly && !lastFeedback) return previousIntensity(intensity);
  return intensity;
}

export function dumbbellWeights(equipment: MoveEquipment): number[] {
  const second = equipment.secondDumbbellKg === undefined ? equipment.dumbbellsKg : equipment.secondDumbbellKg;
  return [equipment.dumbbellsKg, second].filter((kg): kg is number => typeof kg === 'number' && Number.isFinite(kg) && kg > 0);
}

export function hasDumbbellPair(equipment: MoveEquipment) {
  const kg = dumbbellWeights(equipment);
  return kg.length === 2 && kg[0] === kg[1];
}

export function moveEquipmentAvailable(type: MoveEquipmentType, preferences: MovePreferences) {
  const equipment = preferences.equipment;
  if (type === 'dumbbells') return equipment.barbellSetup !== 'assembled' && dumbbellWeights(equipment).length > 0;
  if (type === 'kettlebell') return typeof equipment.kettlebellKg === 'number' && equipment.kettlebellKg > 0;
  if (type === 'band') return equipment.resistanceBand;
  if (type === 'barbell') return equipment.barbellSetup !== 'loose'
    && (equipment.barbellSetup !== 'assembled' || hasDumbbellPair(equipment))
    && typeof equipment.barbellKg === 'number' && equipment.barbellKg > 0;
  if (type === 'bench') return equipment.bench;
  if (type === 'pullupBar') return equipment.pullupBar;
  if (type === 'cable') return equipment.cableMachine;
  if (type === 'machine') return equipment.gymMachines;
  if (type === 'suspension') return equipment.suspensionTrainer;
  if (type === 'medicineBall') return typeof equipment.medicineBallKg === 'number' && equipment.medicineBallKg > 0;
  if (type === 'jumpRope') return equipment.jumpRope;
  if (type === 'stepBox') return equipment.stepBox;
  if (type === 'foamRoller') return equipment.foamRoller;
  if (type === 'battleRope') return equipment.battleRope;
  if (type === 'parallelBars') return equipment.parallelBars;
  return typeof equipment.weightedVestKg === 'number' && equipment.weightedVestKg > 0;
}

export function moveEquipmentLabel(type: MoveEquipmentType, preferences: MovePreferences) {
  const equipment = preferences.equipment;
  if (type === 'dumbbells' && moveEquipmentAvailable(type, preferences)) {
    const kg = dumbbellWeights(equipment);
    if (kg.length === 1) return `Mancuerna · ${kg[0]} kg`;
    return hasDumbbellPair(equipment) ? `Mancuernas · 2 × ${kg[0]} kg` : `Mancuernas · ${kg.join(' y ')} kg`;
  }
  if (type === 'kettlebell' && moveEquipmentAvailable(type, preferences)) return `Kettlebell · ${equipment.kettlebellKg} kg`;
  if (type === 'band' && moveEquipmentAvailable(type, preferences)) return 'Banda de resistencia';
  if (type === 'barbell' && moveEquipmentAvailable(type, preferences)) return `${equipment.barbellSetup === 'assembled' ? 'Barra armada' : 'Barra'} · ${equipment.barbellKg} kg`;
  if (type === 'bench' && moveEquipmentAvailable(type, preferences)) return 'Banco';
  if (type === 'pullupBar' && moveEquipmentAvailable(type, preferences)) return 'Barra de dominadas';
  if (type === 'cable' && moveEquipmentAvailable(type, preferences)) return 'Polea / cable';
  if (type === 'machine' && moveEquipmentAvailable(type, preferences)) return 'Máquinas de gimnasio';
  if (type === 'suspension' && moveEquipmentAvailable(type, preferences)) return 'TRX / suspensión';
  if (type === 'medicineBall' && moveEquipmentAvailable(type, preferences)) return `Balón medicinal · ${equipment.medicineBallKg} kg`;
  if (type === 'jumpRope' && moveEquipmentAvailable(type, preferences)) return 'Cuerda para saltar';
  if (type === 'stepBox' && moveEquipmentAvailable(type, preferences)) return 'Step / cajón';
  if (type === 'foamRoller' && moveEquipmentAvailable(type, preferences)) return 'Foam roller';
  if (type === 'battleRope' && moveEquipmentAvailable(type, preferences)) return 'Battle rope';
  if (type === 'parallelBars' && moveEquipmentAvailable(type, preferences)) return 'Paralelas';
  if (type === 'weightedVest' && moveEquipmentAvailable(type, preferences)) return `Chaleco lastrado · ${equipment.weightedVestKg} kg`;
  return null;
}

/**
 * Contextual ratio only. It is intentionally not a safety score, strength class,
 * BMI surrogate or body-type label. It is used only to moderate how often
 * external-load variants are prioritised in a session.
 */
export function declaredExternalLoadRatio(preferences: MovePreferences) {
  if (!preferences.weightKg || preferences.weightKg <= 0) return null;
  const loads: number[] = [];
  if (moveEquipmentAvailable('dumbbells', preferences)) {
    const kg = dumbbellWeights(preferences.equipment);
    loads.push(hasDumbbellPair(preferences.equipment) ? kg[0] * 2 : Math.max(...kg));
  }
  if (moveEquipmentAvailable('kettlebell', preferences) && preferences.equipment.kettlebellKg) loads.push(preferences.equipment.kettlebellKg);
  if (moveEquipmentAvailable('barbell', preferences) && preferences.equipment.barbellKg) loads.push(preferences.equipment.barbellKg);
  if (moveEquipmentAvailable('medicineBall', preferences) && preferences.equipment.medicineBallKg) loads.push(preferences.equipment.medicineBallKg);
  if (moveEquipmentAvailable('weightedVest', preferences) && preferences.equipment.weightedVestKg) loads.push(preferences.equipment.weightedVestKg);
  if (!loads.length) return null;
  return Math.max(...loads) / preferences.weightKg;
}

export function moveRecommendationCopy(
  energy: Energy,
  lastFeedback: string | null | undefined,
  shift: Shift,
  preferences: MovePreferences,
  lastEndedEarly = false,
) {
  const intensity = MOVE_INTENSITY_LABELS[recommendMoveIntensity(energy, preferences.experience, lastFeedback, lastEndedEarly)].toLowerCase();
  if (lastFeedback === 'Muy fácil') return 'La última sesión se sintió muy fácil. Hoy Move buscará variantes un poco más exigentes dentro de la misma familia, sin aumentar automáticamente tus kilos.';
  if (lastFeedback === 'Demasiado') return 'La última sesión fue demasiado. Hoy reducimos claramente carga, dificultad y densidad, con más recuperación entre esfuerzos.';
  if (lastFeedback === 'Difícil') return 'La última sesión se sintió difícil, así que hoy bajamos intensidad y buscamos variantes más simples antes de volver a subir.';
  if (lastEndedEarly && !lastFeedback) return 'Hoy priorizamos variantes suaves y más descansos.';
  if (energy === 'agotado') return 'Marcaste poca energía. La propuesta usa intensidad de recuperación y puedes terminar antes sin perder la sesión.';
  if (energy === 'cansado') return 'Hoy priorizamos una sesión suave, con más recuperación entre bloques para que sume sin convertirse en otra obligación.';
  if (shift.type !== 'off') return `Hay jornada ${shift.start}–${shift.end}. Move queda acotado, con intensidad ${intensity} y enfoque ${preferences.focus}.`;
  return `Día libre: tienes más margen, pero la duración sigue siendo una propuesta. Intensidad ${intensity} · enfoque ${preferences.focus}.`;
}

/** Legacy profiles contain only goal. A stale array must not override an explicit legacy goal edit. */
export function selectedMoveGoals(preferences: Pick<MovePreferences, 'goal' | 'goals'>): MoveGoal[] {
  const primary = MOVE_GOALS.has(preferences.goal) ? preferences.goal : 'bienestar';
  const goals = Array.isArray(preferences.goals)
    ? [...new Set(preferences.goals.filter(goal => MOVE_GOALS.has(goal)))] : [];
  return goals[0] === primary ? goals : [primary];
}

export function toggleMoveGoal(preferences: MovePreferences, goal: MoveGoal): MovePreferences {
  const current = selectedMoveGoals(preferences);
  const next = current.includes(goal) ? current.filter(item => item !== goal) : [...current, goal];
  return next.length ? { ...preferences, goal: next[0], goals: next } : preferences;
}

/** Calendar-day rotation is stable across closing/reopening Move. */
export function moveGoalForDay(preferences: MovePreferences, localDay: string): MoveGoal {
  const goals = selectedMoveGoals(preferences);
  const day = Math.floor(Date.parse(localDay + 'T00:00:00Z') / 86400000);
  return Number.isFinite(day) ? goals[((day % goals.length) + goals.length) % goals.length] : goals[0];
}

export function sanitizeMovePreferences(value: unknown): MovePreferences {
  if (!value || typeof value !== 'object') return DEFAULT_MOVE_PREFERENCES;
  const candidate = value as Partial<MovePreferences> & { equipment?: Partial<MoveEquipment> };
  const focus: MoveFocus = candidate.focus === 'activar' || candidate.focus === 'fuerza' || candidate.focus === 'movilidad'
    ? candidate.focus
    : 'equilibrado';
  const avoidAreas = Array.isArray(candidate.avoidAreas)
    ? candidate.avoidAreas.filter((area): area is MoveAvoidArea => MOVE_AVOID_AREAS.has(area as MoveAvoidArea))
    : [];
  const experience = MOVE_EXPERIENCES.has(candidate.experience as MoveExperience)
    ? candidate.experience as MoveExperience
    : 'sin_definir';
  const goal = MOVE_GOALS.has(candidate.goal as MoveGoal)
    ? candidate.goal as MoveGoal
    : 'bienestar';
  const goals = selectedMoveGoals({ goal, goals: candidate.goals });
  const equipment: Partial<MoveEquipment> = candidate.equipment && typeof candidate.equipment === 'object'
    ? candidate.equipment as Partial<MoveEquipment>
    : {};

  return {
    focus,
    weeklyTargetSessions: typeof candidate.weeklyTargetSessions === 'number'
      && Number.isInteger(candidate.weeklyTargetSessions) && candidate.weeklyTargetSessions >= 0
      && candidate.weeklyTargetSessions <= 5 ? candidate.weeklyTargetSessions : 3,
    preferredSessionMinutes: candidate.preferredSessionMinutes === 45 || candidate.preferredSessionMinutes === 60
      ? candidate.preferredSessionMinutes : 30,
    targetMuscles: sanitizeTargetMuscles(candidate.targetMuscles),
    floorAllowed: Boolean(candidate.floorAllowed),
    chairAvailable: candidate.chairAvailable !== false,
    avoidAreas: Array.from(new Set(avoidAreas)),
    experience,
    goal,
    ...(goals.length > 1 ? { goals } : {}),
    weightKg: normalizedNumber(candidate.weightKg, 1, 500),
    heightCm: normalizedNumber(candidate.heightCm, 50, 260),
    equipment: {
      dumbbellsKg: normalizedNumber(equipment.dumbbellsKg, 0.25, 200),
      secondDumbbellKg: normalizedNumber(
        equipment.secondDumbbellKg === undefined ? equipment.dumbbellsKg : equipment.secondDumbbellKg, 0.25, 200,
      ),
      barbellSetup: equipment.barbellSetup === 'assembled' || equipment.barbellSetup === 'loose'
        ? equipment.barbellSetup : 'independent',
      kettlebellKg: normalizedNumber(equipment.kettlebellKg, 0.25, 200),
      resistanceBand: Boolean(equipment.resistanceBand),
      barbellKg: normalizedNumber(equipment.barbellKg, 1, 500),
      bench: Boolean(equipment.bench),
      pullupBar: Boolean(equipment.pullupBar),
      cableMachine: Boolean(equipment.cableMachine),
      gymMachines: Boolean(equipment.gymMachines),
      suspensionTrainer: Boolean(equipment.suspensionTrainer),
      medicineBallKg: normalizedNumber(equipment.medicineBallKg, 0.25, 100),
      jumpRope: Boolean(equipment.jumpRope),
      stepBox: Boolean(equipment.stepBox),
      foamRoller: Boolean(equipment.foamRoller),
      weightedVestKg: normalizedNumber(equipment.weightedVestKg, 0.25, 100),
      battleRope: Boolean(equipment.battleRope),
      parallelBars: Boolean(equipment.parallelBars),
    },
    lowImpactOnly: Boolean(candidate.lowImpactOnly),
    excludedExerciseIds: Array.isArray(candidate.excludedExerciseIds)
      ? Array.from(new Set(candidate.excludedExerciseIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)))
      : [],
    trainingStyle: candidate.trainingStyle === 'intervalos' || candidate.trainingStyle === 'series' || candidate.trainingStyle === 'amrap'
      ? candidate.trainingStyle
      : 'auto',
  };
}

/** Empty input clears an optional value; invalid non-empty input never does. */
export function parseMoveOptionalNumber(text: string, min: number, max: number): { ok: true; value: number | null } | { ok: false } {
  const clean = text.trim();
  if (!clean) return { ok: true, value: null };
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(clean)) return { ok: false };
  const value = Number(clean.replace(',', '.'));
  if (!Number.isFinite(value) || value < min || value > max) return { ok: false };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

