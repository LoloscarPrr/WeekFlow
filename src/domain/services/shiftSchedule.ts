import type { DayState } from '../entities/DailyState';
import type { Shift, ShiftType, WeekSchedule, WeekShift } from '../entities/Shift';
import { toMinutes } from './time';

export type ShiftContext = {
  shift: Shift;
  day: number;
  startAt: string | null;
  endAt: string | null;
  overnightCarry: boolean;
  key: string;
};

export type UpcomingShift = {
  shift: Shift;
  day: number;
  startAt: string;
  endAt: string;
  key: string;
};

/** An entirely blank roster is not evidence of a free week. Existing working
 * rosters keep their meaning; an all-free roster needs explicit review.
 * Per-day unknown status is not represented by the legacy storage model.
 */
export function hasKnownWorkRoster(week: WeekSchedule): boolean {
  if (week.organizedAt && Number.isFinite(Date.parse(week.organizedAt))) return true;
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return week.shifts.some(shift => shift.type !== 'off' && clock.test(shift.start) && clock.test(shift.end) && shift.start !== shift.end);
}

/** The recorded instant must belong to this exact shift and must have occurred. */
export function validActualExitInstant(context: ShiftContext, exit: Date, now: Date): boolean {
  if (context.shift.type === 'off' || !context.startAt || !context.endAt) return false;
  const start = Date.parse(context.startAt);
  const end = Date.parse(context.endAt);
  return Number.isFinite(start) && Number.isFinite(end) && end > start
    && Number.isFinite(exit.getTime()) && exit.getTime() >= start && exit <= now;
}

export function recordedExitForShift(state: DayState, context: ShiftContext, now: Date): Date | null {
  if (!state.actualExit || !state.actualExitAt || state.actualExitShiftKey !== context.key) return null;
  const exit = new Date(state.actualExitAt);
  if (!validActualExitInstant(context, exit, now)) return null;
  const clock = String(exit.getHours()).padStart(2, '0') + ':' + String(exit.getMinutes()).padStart(2, '0');
  return clock === state.actualExit ? exit : null;
}

export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function classifyShift(start: string, end: string): ShiftType {
  if (!start || !end) return 'off';
  const startHour = Number(start.split(':')[0]);
  const endHour = Number(end.split(':')[0]);
  if (endHour < startHour || startHour >= 19) return 'night';
  if (startHour < 11) return 'morning';
  if (startHour >= 12 && startHour < 19) return 'afternoon';
  return 'custom';
}

export function shiftDurationMinutes(start: string, end: string) {
  if (!start || !end) return 0;
  let duration = toMinutes(end) - toMinutes(start);
  if (duration < 0) duration += 24 * 60;
  return duration;
}

export function isNightShift(shift: Shift) {
  if (shift.type === 'night') return true;
  if (shift.type === 'off' || !shift.start || !shift.end) return false;
  return toMinutes(shift.start) >= 18 * 60
    || toMinutes(shift.end) <= 8 * 60
    || toMinutes(shift.end) <= toMinutes(shift.start);
}

function mondayBasedDay(date: Date) {
  return (date.getDay() + 6) % 7;
}

function crossesMidnight(shift: Shift) {
  return shift.type !== 'off'
    && Boolean(shift.start)
    && Boolean(shift.end)
    && toMinutes(shift.end) <= toMinutes(shift.start);
}

function storedShiftForDate(week: WeekSchedule, date: Date): WeekShift {
  const day = mondayBasedDay(date);
  return week.shifts.find((item) => item.day === day) ?? {
    day,
    start: '',
    end: '',
    type: 'off',
  };
}

function dateAtTime(date: Date, value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  const result = new Date(date);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function shiftWindowForDate(week: WeekSchedule, date: Date) {
  const stored = storedShiftForDate(week, date);
  const shift: Shift = { start: stored.start, end: stored.end, type: stored.type };

  if (shift.type === 'off' || !shift.start || !shift.end) {
    return {
      shift,
      day: stored.day,
      startAt: null as Date | null,
      endAt: null as Date | null,
    };
  }

  const startAt = dateAtTime(date, shift.start);
  const endAt = dateAtTime(date, shift.end);
  if (crossesMidnight(shift)) endAt.setDate(endAt.getDate() + 1);
  return { shift, day: stored.day, startAt, endAt };
}

/** A dated roster entry without overnight carry, for explicit recovery matching. */
export function datedShiftContext(week: WeekSchedule, date: Date): ShiftContext {
  const window = shiftWindowForDate(week, date);
  return {
    shift: window.shift,
    day: window.day,
    startAt: window.startAt?.toISOString() ?? null,
    endAt: window.endAt?.toISOString() ?? null,
    overnightCarry: false,
    key: window.startAt ? `${localDateKey(window.startAt)}@${window.shift.start}` : `${localDateKey(date)}@off`,
  };
}

export function shiftContextForDate(week: WeekSchedule, date = new Date(), postShiftCarryMin = 0, previousWeek?: WeekSchedule | null): ShiftContext {
  const previousDate = new Date(date);
  previousDate.setDate(previousDate.getDate() - 1);
  // On Monday the previous Sunday can belong to a different dated roster.
  const previous = date.getDay() === 1 && previousWeek === null
    ? { startAt: null, endAt: null, day: 6, shift: { start: '', end: '', type: 'off' as const } }
    : shiftWindowForDate(date.getDay() === 1 && previousWeek ? previousWeek : week, previousDate);
  const previousCarryEnd = previous.endAt
    ? new Date(previous.endAt.getTime() + Math.max(0, postShiftCarryMin) * 60_000)
    : null;

  if (
    previous.startAt
    && previous.endAt
    && previousCarryEnd
    && crossesMidnight(previous.shift)
    && date >= previous.startAt
    && date < previousCarryEnd
  ) {
    return {
      shift: previous.shift,
      day: previous.day,
      startAt: previous.startAt.toISOString(),
      endAt: previous.endAt.toISOString(),
      overnightCarry: true,
      key: `${localDateKey(previous.startAt)}@${previous.shift.start}`,
    };
  }

  const current = shiftWindowForDate(week, date);
  return {
    shift: current.shift,
    day: current.day,
    startAt: current.startAt?.toISOString() ?? null,
    endAt: current.endAt?.toISOString() ?? null,
    overnightCarry: false,
    key: current.startAt
      ? `${localDateKey(current.startAt)}@${current.shift.start}`
      : `${localDateKey(date)}@off`,
  };
}

export function shiftForDate(week: WeekSchedule, date = new Date()): Shift {
  return shiftContextForDate(week, date).shift;
}

export function nextWorkingShift(week: WeekSchedule, fromDate = new Date(), nextWeek?: WeekSchedule): UpcomingShift | null {
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = new Date(fromDate);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    const isNextWeek = date.getTime() >= new Date(
      fromDate.getFullYear(), fromDate.getMonth(),
      fromDate.getDate() - (fromDate.getDay() + 6) % 7 + 7,
    ).getTime();
    const window = shiftWindowForDate(isNextWeek && nextWeek ? nextWeek : week, date);

    if (!window.startAt || !window.endAt || window.shift.type === 'off') continue;
    if (window.startAt.getTime() <= fromDate.getTime()) continue;

    return {
      shift: window.shift,
      day: window.day,
      startAt: window.startAt.toISOString(),
      endAt: window.endAt.toISOString(),
      key: `${localDateKey(window.startAt)}@${window.shift.start}`,
    };
  }

  return null;
}
