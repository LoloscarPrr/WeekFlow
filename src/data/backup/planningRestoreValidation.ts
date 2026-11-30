import { isLocalDateKey } from '../../domain/services/calendarDate';
import { addWeek, mondayKey } from '../../domain/services/weekWindow';
import { MOVE_MUSCLE_GROUPS } from '../../move/muscles';

export const PLANNING_RESTORE_KEYS = [
  'day-live-state','brain-confirmed-weekly-plan-v1','brain-confirmed-weekly-plan-next-v1',
] as const;
export const RESTORED_PLAN_REVIEW_SIGNATURE = 'restore-reconfirmation-required';
type Obj = Record<string, unknown>;
function obj(v: unknown): v is Obj { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function fields(v: Obj, required: readonly string[], optional: readonly string[] = []) {
  return required.every(k=>Object.prototype.hasOwnProperty.call(v,k)) &&
    Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
}
function text(v: unknown, max: number, empty = false): v is string {
  return typeof v==='string' && v.length<=max && (empty || v.trim().length>0);
}
function integer(v: unknown,min: number,max: number): v is number {
  return typeof v==='number' && Number.isSafeInteger(v) && v>=min && v<=max;
}
function iso(v: unknown): v is string {
  return typeof v==='string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString()===v;
}
const ENERGY = ['vigoroso','bien','cansado','agotado'];
const SETTINGS = ['commuteOutMin','commuteBackMin','prepMin','bufferMin','mealMin','recoveryMin'];
function clock(v: unknown): v is string {
  return typeof v==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}
function minute(v: string) { return Number(v.slice(0,2))*60+Number(v.slice(3)); }
function slot(v: Obj, week: string): boolean {
  return text(v.id,300) && isLocalDateKey(v.date) && v.date>=week && v.date<addWeek(week) &&
    clock(v.start) && clock(v.end) && integer(v.durationMin,1,1440) &&
    (minute(v.end)-minute(v.start)+1440)%1440===v.durationMin && text(v.explanation,2000,true);
}
function strings(v: unknown,max: number) {
  return Array.isArray(v) && v.every(item=>text(item,max,true));
}
function count(v: unknown) { return integer(v,0,10000); }
function daySettings(v: unknown, current: unknown): Obj | null {
  if (!obj(v) || !fields(v,['energy','settings','actualExit','actualExitAt','actualExitShiftKey','actualExitReplanConfirmed']) ||
      typeof v.energy!=='string' || !ENERGY.includes(v.energy) || !obj(v.settings) ||
      !fields(v.settings,SETTINGS) || !Object.values(v.settings).every(n=>integer(n,0,1440)) ||
      !(v.actualExit===null||clock(v.actualExit)) ||
      !(v.actualExitAt===null||iso(v.actualExitAt)) ||
      !(v.actualExitShiftKey===null||text(v.actualExitShiftKey,300)) ||
      typeof v.actualExitReplanConfirmed!=='boolean') return null;
  const currentEnergy = obj(current) && typeof current.energy==='string' && ENERGY.includes(current.energy)
    ? current.energy : 'bien';
  return {energy:currentEnergy,settings:v.settings,actualExit:null,actualExitAt:null,
    actualExitShiftKey:null,actualExitReplanConfirmed:false};
}
function plan(v: unknown, expectedWeek: string): Obj | null {
  if (!obj(v) || !fields(v,['weekStart','createdAt','slots','moveSlots','moveSummary','shortfalls','warnings','status','confirmedAt'],['workScheduleSignature']) ||
      v.weekStart!==expectedWeek || !iso(v.createdAt) || !iso(v.confirmedAt) ||
      v.confirmedAt<v.createdAt || v.status!=='confirmed' ||
      !(v.workScheduleSignature===undefined||text(v.workScheduleSignature,500000,true)) ||
      !Array.isArray(v.slots) || !Array.isArray(v.moveSlots) || !Array.isArray(v.shortfalls) ||
      !strings(v.warnings,2000)) return null;
  const ids = new Set<string>();
  for (const h of v.slots) {
    if (!obj(h)||!fields(h,['id','habitId','title','date','start','end','durationMin','variant','explanation']) ||
        !slot(h,expectedWeek)||!text(h.id,300)||ids.has(h.id)||!text(h.habitId,120)||!text(h.title,300)||
        (h.variant!=='full'&&h.variant!=='mini')) return null;
    ids.add(h.id);
  }
  for (const m of v.moveSlots) {
    if (!obj(m)||!fields(m,['id','date','start','end','durationMin','intensity','muscles','sampleExercises','explanation'],['targetMuscles']) ||
        !slot(m,expectedWeek)||!text(m.id,300)||ids.has(m.id)||
        typeof m.intensity!=='string'||!['recuperacion','suave','moderada','alta'].includes(m.intensity)||
        !text(m.muscles,300)||!strings(m.sampleExercises,300)||
        !(m.targetMuscles===undefined||(Array.isArray(m.targetMuscles)&&
          m.targetMuscles.every(x=>(MOVE_MUSCLE_GROUPS as readonly unknown[]).includes(x))&&
          new Set(m.targetMuscles).size===m.targetMuscles.length))) return null;
    ids.add(m.id);
  }
  if (v.moveSummary!==null && (!obj(v.moveSummary)||!fields(v.moveSummary,['requested','completed','scheduled'])||
      !count(v.moveSummary.requested)||!count(v.moveSummary.completed)||!count(v.moveSummary.scheduled))) return null;
  const habitIds = new Set<string>();
  for (const h of v.shortfalls) {
    if (!obj(h)||!fields(h,['habitId','title','requested','completed','scheduled'])||
        !text(h.habitId,120)||habitIds.has(h.habitId)||!text(h.title,300)||
        !count(h.requested)||!count(h.completed)||!count(h.scheduled)) return null;
    habitIds.add(h.habitId);
  }
  // Deliberate transformation, never trust a signature from an imported file.
  return {...v,workScheduleSignature:RESTORED_PLAN_REVIEW_SIGNATURE};
}

// These records are context-sensitive: only settings are portable, and
// imported plans are preserved as non-actionable review records.
export function preparePlanningRecord(key: string, value: unknown, current: unknown, now: Date): Obj | null {
  if (key==='day-live-state') return daySettings(value,current);
  const monday = mondayKey(now);
  if (key==='brain-confirmed-weekly-plan-v1') return plan(value,monday);
  if (key==='brain-confirmed-weekly-plan-next-v1') return plan(value,addWeek(monday));
  return null;
}
