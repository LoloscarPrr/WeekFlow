import type { DayState } from '../../domain/entities/DailyState';
import type { WeekSchedule } from '../../domain/entities/Shift';
import { emptyWeek } from '../../domain/services/weekWindow';
import {
  addDateMinutes,
  contextualNapSuggestion,
  restWindowForShift,
} from '../../domain/services/restPlanning';
import {
  hasKnownWorkRoster,
  isNightShift,
  nextWorkingShift,
  datedShiftContext,
  localDateKey,
  type ShiftContext,
} from '../../domain/services/shiftSchedule';

export type RestTimelineRow = {
  time: string;
  icon: string;
  title: string;
  copy: string;
};

export type RestPlanContent = {
  windDownAt: string;
  sleepAt: string;
  wakeAt: string;
  nextStart: string;
  timingNote?: string;
  nap: {
    startAt: string;
    endAt: string;
    durationMin: number;
  } | null;
};

export type RestContent =
  | { kind: 'timeline'; sectionTitle: string; rows: RestTimelineRow[] }
  | { kind: 'plan'; sectionTitle: string; plan: RestPlanContent }
  | { kind: 'empty'; sectionTitle: string };

export type RestView = {
  heroTitle: string;
  contextTitle: string;
  contextCopy: string;
  contextMeta: string;
  content: RestContent;
};

function formatHm(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function formatDayTime(date: Date) {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} · ${formatHm(date)}`;
}

function formatRelativeTime(date: Date, now: Date) {
  return localDateKey(date) === localDateKey(now) ? formatHm(date) : formatDayTime(date);
}

export function getRestView(
  dayState: DayState, weekState: WeekSchedule, now = new Date(),
  nextWeek?: WeekSchedule, previousWeek?: WeekSchedule | null,
): RestView {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayRoster = now.getDay() === 1 ? previousWeek : weekState;
  const candidates = [
    ...(yesterdayRoster ? [datedShiftContext(yesterdayRoster, yesterday)] : []),
    datedShiftContext(weekState, now),
  ].filter(candidate => candidate.startAt && candidate.endAt && candidate.shift.type !== 'off');

  function recordedExit(candidate: ShiftContext): Date | null {
    if (!dayState.actualExit || !dayState.actualExitAt || dayState.actualExitShiftKey !== candidate.key || !candidate.startAt) return null;
    const exit = new Date(dayState.actualExitAt);
    return Number.isFinite(exit.getTime()) && exit >= new Date(candidate.startAt) && exit <= now
      && formatHm(exit) === dayState.actualExit ? exit : null;
  }
  const active = candidates.find(candidate => candidate.startAt && candidate.endAt
    && now >= new Date(candidate.startAt) && now < new Date(candidate.endAt) && !recordedExit(candidate));
  const activeEnd = active?.endAt ? new Date(active.endAt) : null;
  const shiftActive = Boolean(active);
  const activeNight = Boolean(active && isNightShift(active.shift));

  const recentNight = candidates.filter(candidate => isNightShift(candidate.shift)).map(candidate => {
    const real = recordedExit(candidate);
    return { exitAt: real ?? new Date(candidate.endAt!), recorded: Boolean(real) };
  }).filter(candidate => {
    const minutes = (now.getTime() - candidate.exitAt.getTime()) / 60_000;
    return minutes >= 0 && minutes <= 360;
  }).sort((a,b) => b.exitAt.getTime() - a.exitAt.getTime())[0] ?? null;

  const activeRecovery = activeNight && activeEnd
    ? (() => {
      const homeAt = addDateMinutes(activeEnd, dayState.settings.commuteBackMin);
      const recoveryAt = addDateMinutes(homeAt, dayState.settings.recoveryMin);
      const restAt = addDateMinutes(recoveryAt, 30);
      return { homeAt, recoveryAt, restAt };
    })()
    : null;

  const recoveryPlan = recentNight && !shiftActive
    ? (() => {
      const { exitAt, recorded } = recentNight;
      const homeAt = addDateMinutes(exitAt, dayState.settings.commuteBackMin);
      const decompressAt = addDateMinutes(homeAt, dayState.settings.recoveryMin);
      const sleepAt = addDateMinutes(decompressAt, 30);
      return { exitAt, homeAt, decompressAt, sleepAt, recorded };
    })()
    : null;

  const nextShift = nextWorkingShift(weekState, now, nextWeek ?? emptyWeek());
  const nextRest = nextShift
    ? restWindowForShift(dayState, nextShift.shift, new Date(nextShift.startAt))
    : null;
  const napSuggestion = nextRest && !shiftActive && !recoveryPlan
    ? contextualNapSuggestion(dayState, nextRest, now)
    : null;

  let heroTitle = 'Tu descanso se adapta a tu semana.';
  let contextTitle = 'Sin turno activo según tu horario';
  let contextCopy = 'No hay un turno activo en el horario consultado. Si registras otro turno, podremos estimar cuándo prepararte para descansar.';
  let contextMeta = 'Horarios de descanso orientativos.';
  if (!hasKnownWorkRoster(weekState)) {
    contextTitle = 'Horario pendiente';
    contextCopy = 'Todavía no conocemos tus turnos de esta semana. Configúralos en Semana para adaptar tus recomendaciones de descanso.';
  }

  if (activeNight && activeRecovery && activeEnd) {
    heroTitle = 'Después de la noche, recuperar va primero.';
    contextTitle = 'Horario nocturno en curso';
    contextCopy = 'Según tu horario, la jornada nocturna continúa. Después de la salida, considera el regreso y la recuperación.';
    contextMeta = `Salida prevista ${formatRelativeTime(activeEnd, now)} · casa aprox. ${formatRelativeTime(activeRecovery.homeAt, now)} · descanso orientativo ${formatRelativeTime(activeRecovery.restAt, now)}`;
  } else if (shiftActive && activeEnd) {
    contextTitle = 'Jornada en curso';
    contextCopy = 'Según tu horario, estás dentro de una jornada. Los horarios de descanso son estimaciones.';
    contextMeta = `Salida programada · ${formatDayTime(activeEnd)}`;
  } else if (recoveryPlan) {
    heroTitle = 'Recuperación después de la noche';
    contextTitle = 'Recuperación post-turno nocturno';
    contextCopy = 'La recuperación se calcula desde tu salida registrada o, si no la registraste, desde el fin previsto del turno.';
    contextMeta = `Casa aprox. ${formatRelativeTime(recoveryPlan.homeAt, now)} · descanso orientativo ${formatRelativeTime(recoveryPlan.sleepAt, now)}`;
  } else if (nextRest) {
    const night = isNightShift(nextRest.shift);
    contextTitle = night ? 'Preparar un turno nocturno' : 'Preparar la próxima jornada';
    contextCopy = night
      ? 'El descanso orientativo se calcula a partir de tu próxima entrada nocturna.'
      : 'El descanso orientativo se calcula a partir de tu próxima entrada.';
    contextMeta = `Próxima entrada · ${formatDayTime(nextRest.nextStart)}`;
  }

  if (activeRecovery && activeEnd) {
    return {
      heroTitle,
      contextTitle,
      contextCopy,
      contextMeta,
      content: {
        kind: 'timeline',
        sectionTitle: 'DESPUÉS DEL TURNO',
        rows: [
          { time: formatRelativeTime(activeEnd, now), icon: '🕒', title: 'Salida prevista', copy: 'Puedes registrar tu salida real en Ahora, con “Ya salí”.' },
          { time: formatRelativeTime(activeRecovery.homeAt, now), icon: '🚇', title: 'Llegar a casa', copy: `${dayState.settings.commuteBackMin} min de regreso estimado.` },
          { time: formatRelativeTime(activeRecovery.recoveryAt, now), icon: '🌿', title: 'Fin de recuperación inicial', copy: `${dayState.settings.recoveryMin} min estimados de recuperación después de llegar.` },
          { time: formatRelativeTime(activeRecovery.restAt, now), icon: '😴', title: 'Descanso orientativo', copy: 'No es un registro de sueño ni una hora obligatoria.' },
        ],
      },
    };
  }

  if (recoveryPlan) {
    return {
      heroTitle,
      contextTitle,
      contextCopy,
      contextMeta,
      content: {
        kind: 'timeline',
        sectionTitle: 'RECUPERACIÓN',
        rows: [
          { time: formatRelativeTime(recoveryPlan.exitAt, now), icon: recoveryPlan.recorded ? '✓' : '🕒', title: recoveryPlan.recorded ? 'Salida registrada' : 'Salida prevista', copy: recoveryPlan.recorded ? 'Hora que registraste para este turno.' : 'No hay una salida real registrada para este turno.' },
          { time: formatRelativeTime(recoveryPlan.homeAt, now), icon: '🚇', title: 'Regreso', copy: `${dayState.settings.commuteBackMin} min estimados.` },
          { time: formatRelativeTime(recoveryPlan.decompressAt, now), icon: '🌿', title: 'Fin de recuperación inicial', copy: 'Horario orientativo; no verifica tus actividades reales.' },
          { time: formatRelativeTime(recoveryPlan.sleepAt, now), icon: '😴', title: 'Ventana de descanso', copy: 'Orientativa: puedes ajustarla a cómo llegues realmente.' },
        ],
      },
    };
  }

  if (nextRest) {
    return {
      heroTitle,
      contextTitle,
      contextCopy,
      contextMeta,
      content: {
        kind: 'plan',
        sectionTitle: 'PRÓXIMO DESCANSO',
        plan: {
          windDownAt: formatDayTime(nextRest.windDownAt),
          sleepAt: formatRelativeTime(nextRest.sleepAt, now),
          wakeAt: formatRelativeTime(nextRest.wakeAt, now),
          nextStart: formatRelativeTime(nextRest.nextStart, now),
          timingNote: nextRest.wakeAt <= now ? 'La hora orientativa de despertar ya pasó. Revisa tu tiempo disponible antes de la entrada.'
            : activeEnd && nextRest.sleepAt < activeEnd ? 'La ventana ideal comienza antes del fin previsto de tu jornada. No representa tiempo libre real.'
            : nextRest.sleepAt <= now ? 'La ventana orientativa de sueño ya comenzó; no es un registro de sueño realizado.'
            : nextRest.windDownAt <= now ? 'La hora orientativa de preparación para dormir ya pasó.' : undefined,
          nap: napSuggestion ? {
            startAt: formatRelativeTime(napSuggestion.startAt, now),
            endAt: formatRelativeTime(napSuggestion.endAt, now),
            durationMin: napSuggestion.durationMin,
          } : null,
        },
      },
    };
  }

  return {
    heroTitle,
    contextTitle,
    contextCopy,
    contextMeta,
    content: { kind: 'empty', sectionTitle: 'PRÓXIMO DESCANSO' },
  };
}
