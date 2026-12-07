import type { RestView } from '@/src/application/useCases/getRestView';
import type { FoodDayRecord, MoveSessionRecord } from '@/src/state/persistence';
import type { HabitsState } from '@/src/habits/core';
import { localDateKey, parseLocalDateKey } from '../domain/services/calendarDate';
import { resolveGardenCategory, GARDEN_HABIT_CATEGORIES, type GardenHabitCategory } from '../habits/categories';
import type { ConfirmedWeeklyPlan } from '@/src/brain/weeklyPlanPersistence';

export type GardenStatus = 'Plan orientativo' | 'Sin registros' | 'Sin datos' | 'Por configurar' | 'En curso' | 'Con registros';

export type GardenPillarSummary = {
  key: 'rest' | 'food' | 'move' | 'relationships' | 'wellbeing' | 'home' | 'responsibilities' | 'personal';
  icon: string;
  title: string;
  evidence: string;
  status: GardenStatus;
  route: '/rest' | '/food' | '/pillars' | '/habits' | null;
};

function mondayStart(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const day = start.getDay();
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day));
  return start;
}

function nextMonday(date: Date) {
  const end = mondayStart(date);
  end.setDate(end.getDate() + 7);
  return end;
}

export function moveSessionsThisWeek(records: MoveSessionRecord[], now = new Date()) {
  const start = mondayStart(now);
  const end = nextMonday(now);
  return records.filter((record) => {
    const finishedAt = new Date(record.finishedAt);
    return Number.isFinite(finishedAt.getTime()) && finishedAt >= start && finishedAt < end && finishedAt <= now && !record.endedEarly;
  }).length;
}

export function foodMomentsThisWeek(records: FoodDayRecord[], now = new Date()) {
  const start = mondayStart(now);
  const end = nextMonday(now);
  return records.reduce((total, day) => {
    const date = parseLocalDateKey(day.date);
    if (!date || date < start || date >= end || day.date > localDateKey(now)) return total;
    return total + day.entries.filter(entry => {
      const at = new Date(entry.at);
      return Number.isFinite(at.getTime()) && at <= now && localDateKey(at) === day.date;
    }).length;
  }, 0);
}

export function buildGardenPillars(input: {
  moveHistory: MoveSessionRecord[];
  foodHistory: FoodDayRecord[];
  restView: RestView;
  habitsState?: HabitsState;
  confirmedWeek?: ConfirmedWeeklyPlan | null;
  now?: Date;
}): GardenPillarSummary[] {
  const now = input.now ?? new Date();
  const moveCount = moveSessionsThisWeek(input.moveHistory, now);
  const foodCount = foodMomentsThisWeek(input.foodHistory, now);
  const hasRestPlan = input.restView.content.kind !== 'empty';
  const start = mondayStart(now);
  const end = nextMonday(now);
  const plannedMoveCount = input.confirmedWeek?.weekStart === [
    start.getFullYear(), String(start.getMonth()+1).padStart(2,'0'), String(start.getDate()).padStart(2,'0'),
  ].join('-') ? (input.confirmedWeek.moveSlots ?? []).length : 0;
  const interruptedCount = input.moveHistory.filter(record => {
    const finishedAt = new Date(record.finishedAt);
    return record.endedEarly && Number.isFinite(finishedAt.getTime()) && finishedAt >= start && finishedAt < end && finishedAt <= now;
  }).length;
  const categories = GARDEN_HABIT_CATEGORIES.map(({ key, icon, title }) => {
    const habits = (input.habitsState?.habits ?? []).filter(habit =>
      habit.active && resolveGardenCategory(habit) === key);
    const ids = new Set(habits.map(habit => habit.id));
    const completed = new Set((input.habitsState?.completions ?? []).filter(record => {
      if (!ids.has(record.habitId)) return false;
      const date = parseLocalDateKey(record.date);
      return Boolean(date && date >= start && date < end && record.date <= localDateKey(now));
    }).map(record => JSON.stringify([record.habitId, record.date]))).size;
    const target = habits.reduce((sum, habit) => sum + habit.targetPerWeek, 0);
    return {
      key: key as GardenHabitCategory, icon, title,
      evidence: habits.length === 0
        ? 'Sin hábitos asignados · Toca para configurar.'
        : `${habits.length} ${habits.length === 1 ? 'hábito' : 'hábitos'} · ${completed}/${target} ocasiones registradas esta semana.`,
      status: (habits.length === 0 ? 'Por configurar' : completed > 0 ? 'Con registros' : 'Sin registros') as GardenStatus,
      route: '/habits' as const,
    };
  });

  return [
    {
      key: 'rest',
      icon: '😴',
      title: 'Descanso',
      evidence: hasRestPlan ? 'Horario de descanso sugerido; no mide el sueño realizado.' : 'Aún sin horario de descanso calculado.',
      status: hasRestPlan ? 'Plan orientativo' : 'Sin datos',
      route: '/rest',
    },
    {
      key: 'move',
      icon: '🏃',
      title: 'Movimiento',
      evidence: `${moveCount} ${moveCount === 1 ? 'sesión completada' : 'sesiones completadas'} esta semana.`
        + (interruptedCount ? ` ${interruptedCount} ${interruptedCount === 1 ? 'interrumpida' : 'interrumpidas'}.` : '')
        + (plannedMoveCount ? ` ${plannedMoveCount} en el plan semanal.` : ''),
      status: moveCount > 0 || interruptedCount > 0 ? 'Con registros' : plannedMoveCount > 0 ? 'En curso' : 'Sin registros',
      route: '/pillars',
    },
    {
      key: 'food',
      icon: '🍽️',
      title: 'Alimentación',
      evidence: `${foodCount} ${foodCount === 1 ? 'momento registrado' : 'momentos registrados'} esta semana.`,
      status: foodCount > 0 ? 'Con registros' : 'Sin registros',
      route: '/food',
    },
    ...categories,
  ];
}
