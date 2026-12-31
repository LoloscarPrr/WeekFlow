import { isLocalDateKey } from '../../domain/services/calendarDate';
import { isGardenHabitCategory } from '../../habits/categories';
import { MOVE_MUSCLE_GROUPS } from '../../move/muscles';
import { canonicalFoodKey } from '../../food/pantry';

export const WELLNESS_RESTORE_KEYS = [
  'habits-state','move-history','move-preferences','move-feedback-notes-v1',
  'food-history','food-pantry','food-preferences','food-shopping','food-prepared',
  'brain-daily-energy-v1',
] as const;
type Obj = Record<string, unknown>;
function obj(v: unknown): v is Obj { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function fields(v: Obj, required: readonly string[], optional: readonly string[] = []) {
  return required.every(k => Object.prototype.hasOwnProperty.call(v,k)) &&
    Object.keys(v).every(k => required.includes(k) || optional.includes(k));
}
function text(v: unknown, max = 300): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= max;
}
function one(v: unknown, options: readonly unknown[]) { return options.includes(v); }
function integer(v: unknown, min: number, max: number) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}
function decimal(v: unknown, min: number, max: number) {
  return v === null || (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max &&
    Math.round(v * 100) / 100 === v);
}
function iso(v: unknown): v is string {
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
}
function unique(v: unknown, check: (item: unknown) => boolean) {
  return Array.isArray(v) && v.every(check) && new Set(v).size === v.length;
}
function rows(v: unknown, check: (item: Obj) => boolean, identity: (item: Obj) => string) {
  if (!Array.isArray(v)) return false;
  const ids = new Set<string>();
  for (const item of v) {
    if (!obj(item) || !check(item)) return false;
    const id = identity(item);
    if (ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}
const energy = ['vigoroso','bien','cansado','agotado'];
const intensities = ['recuperacion','suave','moderada','alta'];
const styles = ['intervalos','series','amrap'];

function habits(v: unknown): boolean {
  if (!obj(v) || !fields(v,['habits','completions'])) return false;
  const ids = new Set<string>();
  if (!rows(v.habits,h => {
    if (!fields(h,['id','name','miniVersion','targetPerWeek','plannedFor','createdAt','updatedAt','active'],
      ['dayRule','skipDates','gardenCategory']) ||
      !text(h.id,120) || !text(h.name,80) ||
      !(h.miniVersion === null || text(h.miniVersion,120)) ||
      !integer(h.targetPerWeek,1,7) || !(h.plannedFor === null || isLocalDateKey(h.plannedFor)) ||
      !iso(h.createdAt) || !iso(h.updatedAt) || h.updatedAt < h.createdAt ||
      typeof h.active !== 'boolean' ||
      !(h.dayRule === undefined || one(h.dayRule,['any','off-days'])) ||
      !(h.skipDates === undefined || (Array.isArray(h.skipDates) && h.skipDates.length <= 30 && unique(h.skipDates,isLocalDateKey))) ||
      !(h.gardenCategory === undefined || h.gardenCategory === null || isGardenHabitCategory(h.gardenCategory))) return false;
    ids.add(h.id); return true;
  },h=>String(h.id))) return false;
  return rows(v.completions,c => fields(c,['habitId','date','mode','completedAt']) &&
    typeof c.habitId === 'string' && ids.has(c.habitId) && isLocalDateKey(c.date) &&
    one(c.mode,['full','mini']) && iso(c.completedAt),c=>JSON.stringify([c.habitId,c.date]));
}

function movePreferences(v: unknown): boolean {
  if (!obj(v) || !fields(v,['focus','weeklyTargetSessions','preferredSessionMinutes','targetMuscles',
    'floorAllowed','chairAvailable','avoidAreas','experience','goal','weightKg','heightCm','equipment',
    'lowImpactOnly','excludedExerciseIds','trainingStyle'],['goals'])) return false;
  const e = v.equipment;
  const toggles = ['resistanceBand','bench','pullupBar','cableMachine','gymMachines','suspensionTrainer',
    'jumpRope','stepBox','foamRoller','battleRope','parallelBars'];
  const loads = ['dumbbellsKg','kettlebellKg','barbellKg','medicineBallKg','weightedVestKg'];
  // A pre-0.5.50 record uses one weight per unit. Current saves always
  // include both new fields, even for an empty slot or an unfinished rig.
  if (!obj(e)) return false;
  const hasSetup = Object.prototype.hasOwnProperty.call(e,'barbellSetup');
  const hasSecond = Object.prototype.hasOwnProperty.call(e,'secondDumbbellKg');
  if (hasSetup !== hasSecond) return false;
  if (hasSetup && (!one(e.barbellSetup,['independent','loose','assembled']) ||
      !decimal(e.secondDumbbellKg,0.25,200))) return false;
  return one(v.focus,['equilibrado','activar','fuerza','movilidad']) &&
    integer(v.weeklyTargetSessions,0,5) && one(v.preferredSessionMinutes,[30,45,60]) &&
    unique(v.targetMuscles,x=>one(x,MOVE_MUSCLE_GROUPS)) &&
    unique(v.avoidAreas,x=>one(x,['shoulders','knees','wrists','lowerBack'])) &&
    ['floorAllowed','chairAvailable','lowImpactOnly'].every(k=>typeof v[k]==='boolean') &&
    one(v.experience,['sin_definir','principiante','intermedio','avanzado']) &&
    one(v.goal,['bienestar','fuerza','musculo','condicion','movilidad']) &&
    (v.goals === undefined || (Array.isArray(v.goals) && v.goals.length >= 1 && v.goals.length <= 5
      && v.goals[0] === v.goal && unique(v.goals,x=>one(x,['bienestar','fuerza','musculo','condicion','movilidad'])))) &&
    decimal(v.weightKg,1,500) && decimal(v.heightCm,50,260) &&
    fields(e,[...toggles,...loads],['barbellSetup','secondDumbbellKg']) && toggles.every(k=>typeof e[k]==='boolean') &&
    decimal(e.dumbbellsKg,0.25,200) && decimal(e.kettlebellKg,0.25,200) &&
    decimal(e.barbellKg,1,500) && decimal(e.medicineBallKg,0.25,100) && decimal(e.weightedVestKg,0.25,100) &&
    unique(v.excludedExerciseIds,x=>text(x,150)) && one(v.trainingStyle,['auto',...styles]);
}
function moveHistory(v: unknown): boolean {
  return rows(v,h => fields(h,['id','startedAt','finishedAt','plannedMinutes','completedSteps','totalSteps',
    'endedEarly','feedback'],['actualSeconds','feedbackSkipped','intensity','exerciseIds','trainingStyle','targetMuscles','scheduledMoveId']) &&
    text(h.id) && iso(h.startedAt) && iso(h.finishedAt) && h.finishedAt >= h.startedAt &&
    integer(h.plannedMinutes,1,1440) && integer(h.totalSteps,1,10000) &&
    typeof h.totalSteps==='number' && integer(h.completedSteps,0,h.totalSteps) &&
    typeof h.endedEarly==='boolean' && (h.feedback===null || text(h.feedback,200)) &&
    (h.actualSeconds===undefined || integer(h.actualSeconds,0,604800)) &&
    (h.feedbackSkipped===undefined || typeof h.feedbackSkipped==='boolean') &&
    (h.intensity===undefined || one(h.intensity,intensities)) &&
    (h.exerciseIds===undefined || (Array.isArray(h.exerciseIds) && h.exerciseIds.every(x=>text(x,150)))) &&
    (h.trainingStyle===undefined || one(h.trainingStyle,styles)) &&
    (h.targetMuscles===undefined || unique(h.targetMuscles,x=>one(x,MOVE_MUSCLE_GROUPS))) &&
    (h.scheduledMoveId===undefined || text(h.scheduledMoveId)),h=>String(h.id));
}
function foodKey(v: unknown): v is string {
  return text(v,150) && canonicalFoodKey(v) === v;
}
export function validWellnessRecord(key: string, v: unknown): boolean {
  switch (key) {
    case 'habits-state': return habits(v);
    case 'move-preferences': return movePreferences(v);
    case 'move-history': return moveHistory(v);
    case 'move-feedback-notes-v1': return rows(v,r=>fields(r,['sessionId','note','savedAt']) &&
      text(r.sessionId) && text(r.note,10000) && iso(r.savedAt),r=>String(r.sessionId));
    case 'food-history': return rows(v,d=>fields(d,['date','entries']) && isLocalDateKey(d.date) &&
      rows(d.entries,e=>fields(e,['id','at','title','kind','source']) && text(e.id) && iso(e.at) &&
      text(e.title,1000) && one(e.kind,['meal','snack','drink','other']) &&
      one(e.source,['suggestion','recipe','prepared','manual']),e=>String(e.id)),d=>String(d.date));
    case 'food-pantry': return rows(v,r=>fields(r,['key','label']) && foodKey(r.key) &&
      text(r.label,300),r=>String(r.key));
    case 'food-shopping': return rows(v,r=>fields(r,['key','label','checked','addedAt']) &&
      foodKey(r.key) && text(r.label,300) && typeof r.checked==='boolean' && iso(r.addedAt),r=>String(r.key));
    case 'food-preferences': return obj(v) && fields(v,['maxMinutes','budget','cookingEffort']) &&
      one(v.maxMinutes,[10,20,30]) && one(v.budget,['ajustar','normal','flexible']) && one(v.cookingEffort,['minimo','normal']);
    case 'food-prepared': return rows(v,r=>fields(r,['id','recipeId','title','icon','portionsRemaining','preparedAt']) &&
      text(r.id) && text(r.recipeId) && text(r.title,1000) && text(r.icon,40) &&
      integer(r.portionsRemaining,1,50) && iso(r.preparedAt),r=>String(r.id));
    case 'brain-daily-energy-v1': return obj(v) && Object.entries(v).every(([date,value])=>isLocalDateKey(date) && one(value,energy));
    default: return false;
  }
}

