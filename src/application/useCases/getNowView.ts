import { confirmedMomentsForNow } from '@/src/brain/confirmedPlanMoments';
import { loadConfirmedWeeklyPlan, type ConfirmedWeeklyPlan } from '@/src/brain/weeklyPlanPersistence';
import { loadHabitsState } from '@/src/habits/persistence';
import type { HabitsState } from '@/src/habits/core';
import { loadMoveHistory, type MoveSessionRecord } from '@/src/state/persistence';
import { buildBrainPlan, replanAfterActualExit } from '@/src/brain/engine';
import { assessExitReplanImpact, type ExitReplanImpact } from '@/src/brain/exitImpact';
import type { DayState } from '@/src/domain/entities/DailyState';
import type { BrainMoment, BrainPlan, BrainSnapshot } from '@/src/domain/entities/Planning';
import type { Shift, WeekSchedule } from '@/src/domain/entities/Shift';
import { longLocalDateLabel, shortLocalDateLabel } from '@/src/domain/services/calendarDate';
import { importantMomentsForDate } from '@/src/domain/services/importantMoments';
import { IMPORTANT_MOMENT_ICON, timelineAfterFeaturedMoment, uniqueDatedNowMoments } from '@/src/domain/services/nowTimeline';
import { hasKnownWorkRoster, recordedExitForShift, localDateKey, shiftContextForDate, type ShiftContext } from '@/src/domain/services/shiftSchedule';

export type DayPhase = 'off' | 'before' | 'commuting' | 'working' | 'after';

export type WorkProgress = {
  percent: number;
  remaining: number;
};

export type NowLiveCard = {
  title: string;
  blue: string;
  copy: string;
  icon: string;
};

export type NowView = {
  shiftContext: ShiftContext;
  todayShift: Shift;
  snapshot: BrainSnapshot;
  basePlan: BrainPlan;
  plan: BrainPlan;
  hasActualExit: boolean;
  exitImpact: ExitReplanImpact | null;
  needsExitReview: boolean;
  phase: DayPhase;
  workProgress: WorkProgress | null;
  upcomingMoments: BrainMoment[];
  timelineMoments: BrainMoment[];
  jornadaLabel: string;
  rosterPending: boolean;
  live: NowLiveCard;
};

/** Read-only canonical data that does not change when only the clock advances. */
export type NowPlanningState = {
  confirmedWeek: ConfirmedWeeklyPlan | null;
  habits: HabitsState;
  moveHistory: MoveSessionRecord[];
};

export function loadNowPlanningState(): NowPlanningState {
  return {
    confirmedWeek: loadConfirmedWeeklyPlan(),
    habits: loadHabitsState(),
    moveHistory: loadMoveHistory(),
  };
}

export type GetNowViewInput = {
  dayState: DayState;
  weekState: WeekSchedule;
  previousWeekState?: WeekSchedule | null;
  moveDoneToday: boolean;
  now: Date;
  /** NowController passes a focus-time snapshot; other callers retain live canonical reads. */
  planningState?: NowPlanningState;
};

function dateAtHm(base: Date, value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  const result = new Date(base);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function hm(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function phaseForShift(
  startAtIso: string | null,
  endAtIso: string | null,
  off: boolean,
  commuteOutMin: number,
  bufferMin: number,
  now: Date,
): DayPhase {
  if (off || !startAtIso || !endAtIso) return 'off';

  const startAt = new Date(startAtIso);
  const endAt = new Date(endAtIso);
  if (now >= startAt && now < endAt) return 'working';
  if (now >= endAt) return 'after';

  const leaveAt = new Date(startAt.getTime() - (commuteOutMin + bufferMin) * 60_000);
  if (now >= leaveAt) return 'commuting';
  return 'before';
}

function shiftProgress(startAtIso: string | null, endAtIso: string | null, now: Date): WorkProgress | null {
  if (!startAtIso || !endAtIso) return null;
  const startAt = new Date(startAtIso);
  const endAt = new Date(endAtIso);
  const durationMs = endAt.getTime() - startAt.getTime();
  if (durationMs <= 0) return null;

  const elapsedMs = Math.max(0, Math.min(durationMs, now.getTime() - startAt.getTime()));
  const remainingMs = Math.max(0, durationMs - elapsedMs);
  return {
    percent: Math.round((elapsedMs / durationMs) * 100),
    remaining: Math.ceil(remainingMs / 60_000),
  };
}

function datedPlanMoments(moments: BrainMoment[], shiftStartAtIso: string | null, now: Date) {
  if (!shiftStartAtIso) {
    return moments.map((item) => ({ item, at: dateAtHm(now, item.time) }));
  }

  const shiftStartAt = new Date(shiftStartAtIso);
  const workIndex = moments.findIndex((item) => item.type === 'work');
  let previous: Date | null = null;

  return moments.map((item, index) => {
    let at = dateAtHm(shiftStartAt, item.time);

    if (workIndex >= 0 && index < workIndex && at > shiftStartAt) {
      at.setDate(at.getDate() - 1);
    }

    if (workIndex >= 0 && index === workIndex) {
      at = new Date(shiftStartAt);
    }

    if (previous && at < previous) {
      at.setDate(at.getDate() + 1);
    }

    previous = at;
    return { item, at };
  });
}

function liveCard(
  dayState: DayState,
  todayShift: Shift,
  plan: BrainPlan,
  phase: DayPhase,
  hasActualExit: boolean,
  needsExitReview: boolean,
  moveDoneToday: boolean,
  upcomingMoments: BrainMoment[],
): NowLiveCard {
  if (hasActualExit && needsExitReview) {
    return {
      title: 'Salida real registrada',
      blue: `${dayState.actualExit} · Falta confirmar un cambio`,
      copy: 'Regreso y recuperación ya siguen tu salida real. Dejé los bloques flexibles fuera hasta que decidas si quieres moverlos.',
      icon: '✓',
    };
  }

  if (hasActualExit) {
    return {
      title: plan.headline,
      blue: `${dayState.actualExit} · Salida real`,
      copy: plan.primary.detail,
      icon: '✓',
    };
  }

  if (phase === 'working') {
    return {
      title: 'Jornada en curso',
      blue: `${todayShift.start}–${todayShift.end} · Horario previsto`,
      copy: 'Según tu horario, estás dentro de tu jornada. Cuando termines, toca “Ya salí” para ajustar el regreso y revisar los cambios de tu planificación.',
      icon: '💼',
    };
  }

  if (phase === 'commuting') {
    return {
      title: 'Hora de ir al trabajo',
      blue: `${todayShift.start} · Entrada`,
      copy: 'Es hora de prepararte para llegar al trabajo con margen.',
      icon: '🚇',
    };
  }

  if (phase === 'after') {
    return {
      title: 'Fin de turno programado',
      blue: upcomingMoments[0] ? `${upcomingMoments[0].time} · ${upcomingMoments[0].title}` : `${todayShift.end} · Fin previsto`,
      copy: 'Según tu horario, tu jornada ya terminó. Si ya terminaste, registra tu hora real de salida.',
      icon: '🌙',
    };
  }

  const next = upcomingMoments[0];
  if (next) {
    const when = next.dateLabel ? `${shortLocalDateLabel(next.dateLabel)} · ${next.time}` : next.time;
    return {
      title: plan.headline,
      blue: `${when} · ${next.title}`,
      copy: next.detail,
      icon: next.icon,
    };
  }

  if (moveDoneToday) {
    return {
      title: 'Entrenamiento registrado',
      blue: 'Move · Registrado',
      copy: 'No tienes más actividades próximas en tu planificación.',
      icon: '✓',
    };
  }

  return {
    title: 'Día despejado',
    blue: 'Sin pendientes inmediatos',
    copy: 'No tienes actividades próximas que requieran tu atención.',
    icon: '🌿',
  };
}

export function getNowView({ dayState, weekState, previousWeekState, moveDoneToday, now, planningState }: GetNowViewInput): NowView {
  const planning = planningState ?? loadNowPlanningState();
  const postShiftCarryMin = dayState.settings.commuteBackMin + dayState.settings.recoveryMin + 30;
  // On a day off following an overnight shift, keep the prior shift as the
  // active planning context while its main sleep window is protected. Otherwise
  // the free-day template incorrectly schedules activity during post-shift sleep.
  // Never extend this carry over a workday's own scheduled shift.
  const regularContext = shiftContextForDate(weekState, now, postShiftCarryMin, previousWeekState);
  const extendedContext = regularContext.overnightCarry || regularContext.shift.type === 'off'
    ? shiftContextForDate(weekState, now, postShiftCarryMin + 8 * 60, previousWeekState)
    : regularContext;
  const shiftContext = extendedContext.overnightCarry && extendedContext.shift.type === 'night'
    ? extendedContext
    : regularContext;
  const todayShift = shiftContext.shift;
  const rosterPending = todayShift.type === 'off' && !hasKnownWorkRoster(weekState);
  const snapshot: BrainSnapshot = {
    ...dayState.settings,
    shift: todayShift,
    energy: dayState.energy,
  };
  const basePlan = buildBrainPlan(snapshot);
  const recordedExit = recordedExitForShift(dayState, shiftContext, now);
  const hasActualExit = Boolean(recordedExit);
  const exitImpact = hasActualExit && dayState.actualExit
    ? assessExitReplanImpact(snapshot, basePlan, dayState.actualExit, {
      actualExitAt: dayState.actualExitAt ? new Date(dayState.actualExitAt) : undefined,
      scheduledEndAt: shiftContext.endAt ? new Date(shiftContext.endAt) : undefined,
    })
    : null;
  const needsExitReview = Boolean(exitImpact?.requiresConfirmation && !dayState.actualExitReplanConfirmed);
  const plan = hasActualExit && dayState.actualExit
    ? replanAfterActualExit(snapshot, basePlan, dayState.actualExit, !needsExitReview)
    : basePlan;
  const phase = hasActualExit ? 'after' : phaseForShift(
    shiftContext.startAt,
    shiftContext.endAt,
    todayShift.type === 'off',
    dayState.settings.commuteOutMin,
    dayState.settings.bufferMin,
    now,
  );
  const workProgress = phase === 'working'
    ? shiftProgress(shiftContext.startAt, shiftContext.endAt, now)
    : null;

  const datedImportantMoments = importantMomentsForDate(weekState, now).map(({ moment, at }) => ({
    at,
    item: {
      time: moment.time,
      dateLabel: moment.date,
      icon: IMPORTANT_MOMENT_ICON,
      title: moment.title,
      agendaIdentity: 'event:' + moment.id,
      detail: `${longLocalDateLabel(moment.date)} · Momento importante que elegiste proteger esta semana.`,
      type: 'personal' as const,
      flexible: false,
    },
  }));

  const extraRealityMoments: { item: BrainMoment; at: Date }[] = [];
  const endAt = recordedExit ?? (shiftContext.endAt ? new Date(shiftContext.endAt) : null);
  const inPostNightRecovery = Boolean(
    shiftContext.overnightCarry
    && endAt
    && now >= endAt
    && todayShift.type === 'night',
  );

  if ((inPostNightRecovery || hasActualExit) && endAt) {
    const homeAt = new Date(endAt.getTime() + dayState.settings.commuteBackMin * 60_000);
    if (homeAt >= now) {
      extraRealityMoments.push({
        at: homeAt,
        item: {
          time: hm(homeAt),
          icon: '🚇',
          title: 'Llegar a casa',
          detail: `${dayState.settings.commuteBackMin} min estimados desde la salida.`,
          type: 'commute-back',
          flexible: false,
        },
      });
    }

    // Do not append the next workday's pre-shift routine while recovering.
    // A Monday wake-up must not appear in Saturday's immediate timeline.

  }

  const mainSleepWake = plan.mode === 'night-shift'
    ? datedPlanMoments(plan.moments, shiftContext.startAt, now).find(entry => entry.item.type === 'wake')?.at
    : undefined;
  const confirmedWeek = planning.confirmedWeek;
  const currentMonday = new Date(now);
  currentMonday.setHours(0, 0, 0, 0);
  currentMonday.setDate(currentMonday.getDate() - (currentMonday.getDay() + 6) % 7);
  const confirmedMoveThisWeek = confirmedWeek?.weekStart === localDateKey(currentMonday)
    && Boolean(confirmedWeek.moveSlots?.length);
  const confirmedForNow = confirmedMomentsForNow(confirmedWeek, planning.habits, now, planning.moveHistory)
    .filter(({ at }) => {
      if (mainSleepWake && at < mainSleepWake) return false;
      const context = shiftContextForDate(weekState, at, 0, previousWeekState);
      if (!context.startAt || !context.endAt) return true;
      const leaveAt = new Date(context.startAt).getTime()
        - (dayState.settings.commuteOutMin + dayState.settings.bufferMin) * 60000;
      return at.getTime() < leaveAt || at.getTime() >= new Date(context.endAt).getTime();
    });
  // Do not suggest an additional generic Move session when exercise is
  // already scheduled as a confirmed habit for the same day.
  const exerciseConfirmedToday = confirmedForNow.some(({ item, at }) =>
    item.type === 'personal' && localDateKey(at) === localDateKey(now)
    && /ejerc|entren|gimnas|actividad f[ií]sica/i.test(item.title));

  const candidates = [
    ...(rosterPending ? [] : datedPlanMoments(plan.moments, shiftContext.startAt, now)),
    ...extraRealityMoments,
    ...datedImportantMoments,
    ...confirmedForNow,
  ]
    .filter(({ item, at }) => {
      if (item.type === 'move') {
        // A confirmed Move is the source of truth. Only hide a TODAY slot
        // if a workout is already completed; future sessions remain visible.
        if (item.plannedMoveId) {
          if (item.dateLabel === localDateKey(now)
            && (moveDoneToday || phase === 'commuting' || phase === 'working'
              || phase === 'after' || inPostNightRecovery)) return false;
        } else if (moveDoneToday || exerciseConfirmedToday || confirmedMoveThisWeek) {
          // Brain's generic day-off hint must not compete with the weekly split.
          return false;
        }
      }
      if (needsExitReview && item.flexible && item.type !== 'recovery') return false;
      return at.getTime() >= now.getTime();
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const upcomingMoments = uniqueDatedNowMoments(candidates)
    .map(({ item }) => item)
    .slice(0, 12);

  const jornadaLabel = snapshot.shift.type === 'off'
    ? (rosterPending ? 'Sin horario confirmado' : 'Libre')
    : `${snapshot.shift.start}–${snapshot.shift.end}`;

  const timelineMoments = rosterPending ? upcomingMoments : timelineAfterFeaturedMoment(upcomingMoments, phase, hasActualExit);

  return {
    shiftContext,
    todayShift,
    snapshot,
    basePlan,
    plan,
    hasActualExit,
    exitImpact,
    needsExitReview,
    phase,
    workProgress,
    upcomingMoments,
    timelineMoments,
    jornadaLabel,
    rosterPending,
    live: rosterPending ? {
      title: 'Horario pendiente',
      blue: 'Semana · Sin horario confirmado',
      copy: 'Configura tus turnos o confirma una semana libre en Semana. Tus eventos registrados siguen visibles.',
      icon: '📅',
    } : liveCard(
      dayState,
      todayShift,
      plan,
      phase,
      hasActualExit,
      needsExitReview,
      moveDoneToday,
      upcomingMoments,
    ),
  };
}
