import { getRestView } from '../src/application/useCases/getRestView';
import { defaultDayState, defaultWeekState } from '../src/domain/defaults';
import type { WeekSchedule } from '../src/domain/entities/Shift';
import {
  contextualNapSuggestion,
  type RestWindow,
} from '../src/domain/services/restPlanning';

function equal<T>(actual: T, expected: T, message: string) {
  if (!Object.is(actual, expected)) {
    throw new Error(`${message}: esperaba ${String(expected)}, recibí ${String(actual)}`);
  }
}

const week: WeekSchedule = {
  ...defaultWeekState,
  shifts: defaultWeekState.shifts.map((shift) => shift.day === 2
    ? { day: 2, start: '20:45', end: '07:30', type: 'night', breakMinutes: 30 }
    : { ...shift }),
};

const view = getRestView(
  defaultDayState,
  week,
  new Date(2026, 8, 10, 4, 10),
);

if (view.content.kind !== 'timeline') {
  throw new Error(`esperaba timeline nocturno, recibí ${view.content.kind}`);
}

equal(view.contextMeta, 'Salida prevista 07:30 · casa aprox. 08:45 · descanso orientativo 09:45', 'resumen de recuperación');
equal(view.content.rows[0].time, '07:30', 'salida');
equal(view.content.rows[1].time, '08:45', 'llegada a casa');
equal(view.content.rows[2].time, '09:15', 'bajar revoluciones');
equal(view.content.rows[3].time, '09:45', 'dormir / recuperar');

const futureRestWindow: RestWindow = {
  nextStart: new Date(2026, 8, 11, 14, 0),
  wakeAt: new Date(2026, 8, 11, 11, 0),
  sleepAt: new Date(2026, 8, 11, 3, 0),
  windDownAt: new Date(2026, 8, 11, 2, 15),
  shift: { start: '14:00', end: '22:00', type: 'afternoon', breakMinutes: 30 },
};

const tiredNap = contextualNapSuggestion(
  { ...defaultDayState, energy: 'cansado' },
  futureRestWindow,
  new Date(2026, 8, 10, 14, 0),
);
if (!tiredNap) throw new Error('energía cansada con margen debería permitir pausa opcional');
equal(tiredNap.durationMin, 20, 'cansado usa pausa corta');
equal(tiredNap.startAt.getHours(), 14, 'pausa parte dentro de un margen breve');
equal(tiredNap.startAt.getMinutes(), 15, 'pausa no empieza de inmediato');

const exhaustedNap = contextualNapSuggestion(
  { ...defaultDayState, energy: 'agotado' },
  futureRestWindow,
  new Date(2026, 8, 10, 14, 0),
);
if (!exhaustedNap) throw new Error('energía agotada con margen debería permitir pausa opcional');
equal(exhaustedNap.durationMin, 30, 'agotado usa pausa de 30 min');

const normalEnergyNap = contextualNapSuggestion(
  defaultDayState,
  futureRestWindow,
  new Date(2026, 8, 10, 14, 0),
);
equal(normalEnergyNap, null, 'energía normal no inventa siesta');

const nearMainSleep = contextualNapSuggestion(
  { ...defaultDayState, energy: 'agotado' },
  futureRestWindow,
  new Date(2026, 8, 11, 1, 30),
);
equal(nearMainSleep, null, 'no compite con sueño principal cercano');

const duringMainSleep = contextualNapSuggestion(
  { ...defaultDayState, energy: 'agotado' },
  futureRestWindow,
  new Date(2026, 8, 11, 5, 0),
);
equal(duringMainSleep, null, 'no reemplaza ventana principal de sueño con siesta corta');

const activeShiftWeek: WeekSchedule = {
  ...defaultWeekState,
  shifts: defaultWeekState.shifts.map((shift) => {
    if (shift.day === 2) return { day: 2, start: '13:00', end: '21:30', type: 'afternoon', breakMinutes: 30 };
    if (shift.day === 3) return { day: 3, start: '13:00', end: '21:30', type: 'afternoon', breakMinutes: 30 };
    return { ...shift, type: 'off', start: '00:00', end: '00:00' };
  }),
};
const activeShiftView = getRestView(
  { ...defaultDayState, energy: 'cansado' },
  activeShiftWeek,
  new Date(2026, 8, 30, 16, 5),
);
if (activeShiftView.content.kind !== 'plan') {
  throw new Error(`jornada activa diurna debería conservar plan futuro, recibí ${activeShiftView.content.kind}`);
}
equal(activeShiftView.contextTitle, 'Jornada en curso', 'Rest reconoce jornada activa');
equal(activeShiftView.content.plan.nap, null, 'Rest no propone pausa mientras el usuario sigue trabajando');

console.log('✓ Rest calcula salida, recuperación y pausas contextuales sin sugerir siestas dentro de una jornada activa');

function rowsAt(state: typeof defaultDayState, roster: WeekSchedule, at: Date, previous?: WeekSchedule | null) {
  const result = getRestView(state, roster, at, defaultWeekState, previous);
  if (result.content.kind !== 'timeline') throw Error('expected recovery timeline: ' + result.content.kind);
  return result.content.rows;
}
const after = new Date(2026, 8, 10, 10, 0);
const actual = new Date(2026, 8, 10, 8, 15);
const recorded = { ...defaultDayState, actualExit:'08:15', actualExitAt:actual.toISOString(), actualExitShiftKey:'2026-09-09@20:45' };
equal(rowsAt(recorded, week, after)[0].title, 'Salida registrada', 'correct dated shift uses real exit');
equal(rowsAt(recorded, week, after)[1].time, '09:30', 'return based on actual exit');
equal(rowsAt({...recorded, actualExitShiftKey:'2026-09-10@08:00'}, week, after)[0].title, 'Salida prevista', 'unrelated exit cannot be reused');
equal(rowsAt({...recorded, actualExitShiftKey:'2026-09-10@08:00'}, week, after)[0].time, '07:30', 'unrelated exit leaves schedule unchanged');
equal(rowsAt(recorded, week, new Date(2026, 8, 10, 8, 0))[0].title, 'Salida prevista', 'future exit is not real yet');
const early = {...recorded, actualExit:'06:00', actualExitAt:new Date(2026,8,10,6,0).toISOString()};
equal(rowsAt(early, week, new Date(2026,8,10,6,30))[0].title, 'Salida registrada', 'early recorded exit overrides ongoing schedule');
equal(rowsAt(defaultDayState, week, new Date(2026,8,9,23,0))[0].time, '10/09 · 07:30', 'overnight next-day label');
const previousSunday: WeekSchedule = {...defaultWeekState, shifts: defaultWeekState.shifts.map(shift => shift.day === 6 ? {day:6,start:'22:00',end:'06:00',type:'night'} : shift)};
equal(rowsAt(defaultDayState, defaultWeekState, new Date(2026,8,14,7,0), previousSunday)[0].time, '06:00', 'Monday uses dated previous Sunday roster');
equal(getRestView(defaultDayState, previousSunday, new Date(2026,8,14,3,0), defaultWeekState, null).contextTitle, 'Preparar un turno nocturno', 'missing previous roster never repeats this Sunday as yesterday');
const shortNight: WeekSchedule = {...defaultWeekState, shifts:defaultWeekState.shifts.map(shift=>shift.day === 2 ? {day:2,start:'20:00',end:'23:00',type:'night'} : shift)};
equal(rowsAt(defaultDayState, shortNight, new Date(2026,8,10,0,30))[0].time, '09/09 · 23:00', 'short night recovery found even if six-hour lookback precedes shift');
const noRepeat = getRestView(defaultDayState, week, new Date(2026,8,13,12,0));
equal(noRepeat.content.kind, 'empty', 'unknown next week does not repeat current roster');
