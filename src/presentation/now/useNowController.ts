import { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { recordedExitForShift, validActualExitInstant } from '@/src/domain/services/shiftSchedule';
import { useFocusedCalendarRefresh } from '@/src/presentation/layout/useFocusedCalendarRefresh';
import { recordDailyEnergy } from '@/src/brain/energyHistory';
import { getNowView, loadNowPlanningState } from '@/src/application/useCases/getNowView';
import { moveDoneFromHistoryOnDate } from '@/src/domain/services/nowMoveCompletion';
import {
  correctActualExitTime as correctActualExitTimeUseCase,
  registerActualExit,
} from '@/src/application/useCases/registerActualExit';
import {
  confirmNowExitReplan,
  updateNowEnergy,
} from '@/src/application/useCases/updateNowState';
import type { Energy } from '@/src/domain/entities/DailyState';
import { syncLivePlanReminders } from '@/src/services/notifications';
import {
  loadDayState,
  loadWeekState,
  loadPreviousWeekState,
  saveDayState,
} from '@/src/state/persistence';

export function useNowController() {
  const [dayState, setDayState] = useState(() => loadDayState());
  const [weekState, setWeekState] = useState(() => loadWeekState());
  const [previousWeekState, setPreviousWeekState] = useState(() => loadPreviousWeekState());
  const [clockNow, setClockNow] = useState(() => new Date());
  const [planningState, setPlanningState] = useState(loadNowPlanningState);

  const refreshNow = useCallback(() => {
    const now = new Date();
    setDayState(loadDayState());
    setWeekState(loadWeekState());
    setPreviousWeekState(loadPreviousWeekState());
    setClockNow(now);
    setPlanningState(loadNowPlanningState());
  }, []);

  useFocusedCalendarRefresh(refreshNow, setClockNow);



  const view = useMemo(
    () => getNowView({
      dayState,
      weekState,
      previousWeekState,
      moveDoneToday: moveDoneFromHistoryOnDate(planningState.moveHistory, clockNow),
      now: clockNow,
      planningState,
    }),
    [clockNow, dayState, planningState, previousWeekState, weekState],
  );

  const persistDay = useCallback((next: typeof dayState) => {
    saveDayState(next);
    setDayState(next);
    void syncLivePlanReminders().catch(error => console.warn('Could not refresh reminders', error));
  }, []);

  const readLatestExitContext = useCallback(() => {
    const now = new Date();
    const state = loadDayState();
    const latest = getNowView({ dayState: state, weekState: loadWeekState(),
      previousWeekState: loadPreviousWeekState(), moveDoneToday: false, now });
    return { state, latest, now };
  }, []);

  const updateEnergy = useCallback((energy: Energy) => {
    recordDailyEnergy(energy);
    persistDay(updateNowEnergy(loadDayState(), energy));
  }, [persistDay]);

  const markActualExit = useCallback(() => {
    const { state, latest, now } = readLatestExitContext();
    if (latest.shiftContext.key !== view.shiftContext.key || latest.shiftContext.endAt !== view.shiftContext.endAt
      || latest.hasActualExit || !validActualExitInstant(latest.shiftContext, now, now)) {
      refreshNow();
      Alert.alert('Revisa tu jornada', 'El turno cambió o ya tiene una salida registrada.');
      return;
    }
    const result = registerActualExit({
      state, shiftKey: latest.shiftContext.key, shiftEndAt: latest.shiftContext.endAt,
      snapshot: latest.snapshot, currentPlan: latest.basePlan, now,
    });
    persistDay(result.state);
    setClockNow(now);
  }, [view.shiftContext.key, view.shiftContext.endAt, readLatestExitContext, refreshNow, persistDay]);

  const confirmExitReplan = useCallback(() => {
    const { state, latest, now } = readLatestExitContext();
    if (latest.shiftContext.key !== view.shiftContext.key || latest.shiftContext.endAt !== view.shiftContext.endAt
      || state.actualExitAt !== dayState.actualExitAt || !recordedExitForShift(state, latest.shiftContext, now)
      || !latest.needsExitReview) { refreshNow(); return; }
    persistDay(confirmNowExitReplan(state));
  }, [view.shiftContext.key, view.shiftContext.endAt, dayState.actualExitAt, readLatestExitContext, refreshNow, persistDay]);

  const correctActualExitTime = useCallback((time: string, expectedKey: string, expectedAt: string | null, expectedEnd: string | null) => {
    const { state, latest, now } = readLatestExitContext();
    if (latest.shiftContext.key !== expectedKey || latest.shiftContext.endAt !== expectedEnd
      || state.actualExitAt !== expectedAt || !recordedExitForShift(state, latest.shiftContext, now)) {
      refreshNow();
      Alert.alert('La jornada cambió', 'Cierra el editor y revisa la salida vigente.');
      return false;
    }
    const result = correctActualExitTimeUseCase({
      state, shiftKey: latest.shiftContext.key, shiftEndAt: latest.shiftContext.endAt,
      snapshot: latest.snapshot, currentPlan: latest.basePlan, time,
    });
    if (!validActualExitInstant(latest.shiftContext, result.recordedAt, now)) {
      Alert.alert('Hora no válida', 'La salida debe haber ocurrido después de la entrada y no puede estar en el futuro.');
      return false;
    }
    if (result.state.actualExit === state.actualExit) return true;
    persistDay(result.state);
    setClockNow(now);
    return true;
  }, [readLatestExitContext, refreshNow, persistDay]);

  return {
    dayState,
    refreshNow,
    updateEnergy,
    markActualExit,
    confirmExitReplan,
    correctActualExitTime,
    ...view,
  };
}
