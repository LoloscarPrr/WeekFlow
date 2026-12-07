import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getNowView } from '@/src/application/useCases/getNowView';
import { correctActualExitTime } from '@/src/application/useCases/registerActualExit';
import { assessExitReplanImpact } from '@/src/brain/exitImpact';
import { describeExitImpact } from '@/src/assistant/exitExplanation';
import { hasKnownWorkRoster } from '@/src/domain/services/shiftSchedule';
import { getRestView } from '@/src/application/useCases/getRestView';
import { buildAssistantRealState } from '@/src/assistant/context';
import { interpretAssistantText } from '@/src/assistant/interpret';
import { interpretAssistantQuestion, answerAssistantQuestion } from '@/src/assistant/questions';
import { interpretDayAdviceQuestion, answerDayAdvice } from '@/src/assistant/dayAdvice';
import { parseWeeklyPlanningIntent } from '@/src/assistant/weeklyIntent';
import { parseHabitConstraintIntent } from '@/src/assistant/habitConstraints';
import {
  previewHabitConstraint, confirmHabitConstraint, undoHabitConstraint,
  type HabitConstraintPreview, type HabitConstraintUndo,
} from '@/src/brain/habitConstraintPersistence';
import { proposeWeeklyPlan, type WeeklyProposal } from '@/src/brain/weeklyPlanner';
import { confirmWeeklyProposal, loadConfirmedWeeklyPlan, loadConfirmedWeeklyPlanForOffset, undoConfirmedWeeklyProposal, type ConfirmedWeeklyPlan } from '@/src/brain/weeklyPlanPersistence';
import { loadHabitsState } from '@/src/habits/persistence';
import { loadDailyEnergy } from '@/src/brain/energyHistory';
import { relativeExitFromShiftEnd } from '@/src/assistant/relativeExit';
import { recommendMoveIntensity } from '@/src/move/adaptation';
import { compatibleTargetedExercises } from '@/src/move/library';
import { describeTargetMuscles } from '@/src/move/muscles';
import {
  applyBrainAction,
  receiptHasEffectiveChange,
  undoBrainAction,
  type BrainActionProposal,
  type BrainActionReceipt,
} from '@/src/brain/actions';
import { syncLivePlanReminders } from '@/src/services/notifications';
import {
  loadDayState,
  loadFoodDay,
  saveFoodEntry,
  removeFoodEntry,
  loadMoveHistory,
  loadMovePreferences,
  loadActiveMoveSession,
  saveMovePreferences,
  saveAssistantEnergyMove,
  loadUserProfile,
  loadWeekState,
  moveSessionDoneToday,
  saveDayState,
  saveWeekState,
  loadWeekStateForOffset,
  loadPreviousWeekState,
  hasPreparedNextWeek,
} from '@/src/state/persistence';

function readAssistantContext(now = new Date()) {
  const profile = loadUserProfile();
  const dayState = loadDayState();
  const weekState = loadWeekState();
  const moveHistory = loadMoveHistory();
  const foodDay = loadFoodDay(now);

  const nowView = getNowView({
    previousWeekState: loadPreviousWeekState(),
    dayState,
    weekState,
    moveDoneToday: moveSessionDoneToday(now),
    now,
  });
  const restView = getRestView(dayState, weekState, now, loadWeekStateForOffset(1), loadPreviousWeekState());

  return {
    ...buildAssistantRealState({
      profile,
      dayState,
      moveHistory,
      foodDay,
      nowView,
      restView,
      now,
    }),
    needsExitReview: nowView.needsExitReview,
  };
}

export function useAssistantController() {
  const [context, setContext] = useState(() => readAssistantContext());
  const [pendingProposal, setPendingProposal] = useState<BrainActionProposal | null>(null);
  const [lastReceipt, setLastReceipt] = useState<BrainActionReceipt | null>(null);
  const [pendingWeekly, setPendingWeekly] = useState<WeeklyProposal | null>(null);
  const [pendingHabitConstraint, setPendingHabitConstraint] = useState<HabitConstraintPreview | null>(null);
  const [habitConstraintUndo, setHabitConstraintUndo] = useState<HabitConstraintUndo | null>(null);
  const [previousConfirmedWeekly, setPreviousConfirmedWeekly] = useState<ConfirmedWeeklyPlan | null>(null);
  const [weeklyUndo, setWeeklyUndo] = useState<{ applied: ConfirmedWeeklyPlan; previous: ConfirmedWeeklyPlan | null } | null>(null);
  const [assistantMessage, setAssistantMessage] = useState(
    'Puedes consultar tu día o pedirme una rutina por músculos, por ejemplo: quiero entrenar espalda y bíceps.',
  );

  const refresh = useCallback(() => {
    setContext(readAssistantContext());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const interpret = useCallback((input: string) => {
    // A newer user request discards an unconfirmed weekly preview.
    setPendingWeekly(null);
    setPendingHabitConstraint(null);
    const constraint = parseHabitConstraintIntent(input, loadHabitsState());
    if (constraint) {
      const preview = previewHabitConstraint(constraint);
      setPendingProposal(null);
      if (!preview) {
        setAssistantMessage('Esa regla ya está aplicada o no es válida para el calendario actual. No cambié nada.');
        return 'answered' as const;
      }
      setPendingHabitConstraint(preview);
      setAssistantMessage('Revisa y confirma este cambio en Hábitos. No se borrarán registros de cumplimiento, ni modificaré Move o tus turnos.');
      return 'answered' as const;
    }
    const weekly = parseWeeklyPlanningIntent(input);
    if (weekly) {
      const now = new Date();
      const habits = loadHabitsState();
      if (!habits.habits.some((habit) => habit.active) && loadMovePreferences().weeklyTargetSessions === 0) {
        setPendingProposal(null);
        setAssistantMessage('No tienes hábitos activos ni sesiones Move semanales configuradas. Define tu objetivo semanal en Move y vuelve a pedirme una planificación.');
        return 'answered' as const;
      }
      if (weekly.weekOffset === 1 && !hasPreparedNextWeek()) {
        setPendingProposal(null);
        setAssistantMessage('Primero prepara tu horario de la próxima semana en Semana para que podamos organizar tus entrenamientos y hábitos.');
        return 'answered' as const;
      }
      if (!hasKnownWorkRoster(loadWeekStateForOffset(weekly.weekOffset))) {
        setPendingProposal(null);
        setPendingWeekly(null);
        setAssistantMessage('Configura los turnos o confirma que toda la semana es libre desde Semana antes de planificar actividades.');
        return 'answered' as const;
      }
      const dayState = loadDayState();
      const proposal = proposeWeeklyPlan({
        week: loadWeekStateForOffset(weekly.weekOffset),
        previousWeek: weekly.weekOffset === 1 ? loadWeekState() : loadPreviousWeekState(),
        habits,
        settings: dayState.settings,
        energy: dayState.energy,
        energyByDate: loadDailyEnergy(),
        now,
        weekOffset: weekly.weekOffset,
        move: { preferences: loadMovePreferences(), history: loadMoveHistory() },
      });
      setPendingProposal(null);
      setPreviousConfirmedWeekly(loadConfirmedWeeklyPlanForOffset(weekly.weekOffset));
      setPendingWeekly(proposal);
      setAssistantMessage('Revisa los entrenamientos y hábitos propuestos antes de confirmar tu semana.');
      return 'answered' as const;
    }
    const question = interpretAssistantQuestion(input);
    if (question) {
      // Consultas de solo lectura: siempre refrescar las fuentes canónicas.
      const fresh = readAssistantContext();
      setContext(fresh);
      setPendingProposal(null);
      setAssistantMessage(answerAssistantQuestion(question, fresh));
      return 'answered' as const;
    }

    const guidance = interpretDayAdviceQuestion(input);
    if (guidance) {
      // Síntesis de solo lectura de Ahora, Rest y Move. Nunca crear propuestas
      // ni aceptar tiempos inventados ni cambiar el calendario desde una pregunta.
      const now = new Date();
      const dayState = loadDayState();
      const weekState = loadWeekState();
      const doneToday = moveSessionDoneToday(now);
      const nowView = getNowView({ previousWeekState: loadPreviousWeekState(), dayState, weekState, moveDoneToday: doneToday, now });
      if (nowView.rosterPending) {
        setContext(readAssistantContext(now));
        setPendingProposal(null);
        setAssistantMessage('Todavía no conocemos tu horario. Puedes registrar tus actividades, pero para recomendar momentos libres necesito que configures tus turnos en Semana.');
        return 'answered' as const;
      }
      const restView = getRestView(dayState, weekState, now, loadWeekStateForOffset(1), loadPreviousWeekState());
      const preferences = loadMovePreferences();
      const last = loadMoveHistory()[0];
      const answer = answerDayAdvice(guidance, {
        energy: dayState.energy,
        phase: nowView.phase,
        mode: nowView.plan.mode,
        jornadaLabel: nowView.jornadaLabel,
        needsExitReview: nowView.needsExitReview,
        moveDoneToday: doneToday,
        upcomingMoments: nowView.upcomingMoments,
        restTitle: restView.contextTitle,
        restMeta: restView.contextMeta,
        postNightRecovery: restView.contextTitle === 'Recuperación post-turno nocturno',
        preferences,
        previousFeedback: last?.feedback,
        previousEndedEarly: last?.endedEarly,
      });
      setContext(readAssistantContext(now));
      setPendingProposal(null);
      setAssistantMessage(answer);
      return 'answered' as const;
    }

    // Una pregunta desconocida nunca debe convertirse accidentalmente en
    // un registro de energía, comida o cambio de turno.
    if (/[¿?]/.test(input)) {
      setPendingProposal(null);
      setAssistantMessage('No pude identificar qué necesitas cambiar. Puedes preguntarme por tu día, entrenamiento o descanso, o pedirme que organice tu semana.');
      return 'answered' as const;
    }

    const now = new Date();
    const result = interpretAssistantText(input, now);
    if (result.status === 'energy-move-intent') {
      if (loadActiveMoveSession()) {
        setPendingProposal(null);
        setAssistantMessage('Ya tienes una sesión guiada activa. Termínala antes de cambiar tu energía y el enfoque de Move.');
        return false;
      }
      const dayState = loadDayState();
      const preferences = loadMovePreferences();
      const lastRecord = loadMoveHistory()[0];
      const intensity = recommendMoveIntensity(
        result.energy,
        preferences.experience,
        lastRecord?.feedback,
        Boolean(lastRecord?.endedEarly),
      );
      const candidate = { ...preferences, targetMuscles: result.targetMuscles };
      const compatible = result.targetMuscles.length
        ? compatibleTargetedExercises(candidate, intensity)
        : [];
      if (result.targetMuscles.length && !compatible.length) {
        setPendingProposal(null);
        setAssistantMessage('Con esa energía, equipo y restricciones no hay ejercicios compatibles. No cambié tu energía ni Move.');
        return false;
      }
      const dayKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      setPendingProposal({
        id: `assistant-energy-move-${now.getTime()}`,
        kind: 'set-energy-move',
        title: 'Ajustar energía y entrenamiento',
        explanation: `Energía de hoy: ${result.energy}. Move: ${describeTargetMuscles(result.targetMuscles)}. Intensidad adaptada: ${intensity}.` +
          (result.targetMuscles.length ? ` Encontré ${compatible.length} ejercicios compatibles.` : '') +
          ' No modificaré tus turnos ni compromisos; confirma ambos cambios juntos.',
        createdAt: now.toISOString(),
        requiresConfirmation: true,
        payload: {
          energy: result.energy,
          targetMuscles: result.targetMuscles,
          dayKey,
          expectedDayState: dayState,
          expectedMovePreferences: preferences,
        },
      });
      setAssistantMessage('');
      return true;
    }
    if (result.status === 'move-target-intent') {
      if (loadActiveMoveSession()) {
        setPendingProposal(null);
        setAssistantMessage('Ya tienes una sesión guiada en curso. Termínala antes de cambiar los músculos.');
        return false;
      }
      const preferences = loadMovePreferences();
      const history = loadMoveHistory();
      const lastRecord = history[0];
      const intensity = recommendMoveIntensity(
        loadDayState().energy,
        preferences.experience,
        lastRecord?.feedback,
        Boolean(lastRecord?.endedEarly),
      );
      const compatible = result.targetMuscles.length
        ? compatibleTargetedExercises({ ...preferences, targetMuscles: result.targetMuscles }, intensity)
        : [];
      if (result.targetMuscles.length && !compatible.length) {
        setPendingProposal(null);
        setAssistantMessage('No encontré ejercicios compatibles para esos músculos con tus restricciones y equipo actuales. Revisa tu perfil en Move.');
        return false;
      }
      setPendingProposal({
        id: `assistant-move-${now.getTime()}`,
        kind: 'set-move-target',
        title: 'Preparar Move por músculos',
        explanation: result.targetMuscles.length
          ? `Enfoque: ${describeTargetMuscles(result.targetMuscles)}. Hay ${compatible.length} ejercicios compatibles con tu perfil e intensidad de hoy. Tras confirmar, podrás revisar duración, series y la sesión en Move.`
          : 'Volver a cuerpo completo. Move conservará tu perfil y adaptará intensidad y ejercicios al contexto real.',
        createdAt: now.toISOString(),
        requiresConfirmation: true,
        payload: {
          targetMuscles: result.targetMuscles,
          expectedTargetMuscles: preferences.targetMuscles,
        },
      });
      setAssistantMessage('');
      return true;
    }
    if (result.status === 'actual-exit-intent' || result.status === 'actual-exit-relative-intent') {
      const dayState = loadDayState();
      const weekState = loadWeekState();
      const view = getNowView({
        previousWeekState: loadPreviousWeekState(),
        dayState,
        weekState,
        moveDoneToday: moveSessionDoneToday(now),
        now,
      });
      if (view.todayShift.type === 'off' || (view.phase !== 'working' && view.phase !== 'after')) {
        setPendingProposal(null);
        setAssistantMessage('No hay una jornada activa para registrar esa salida.');
        return false;
      }
      const isRelative = result.status === 'actual-exit-relative-intent';
      if (isRelative && (!view.shiftContext.endAt || !view.shiftContext.startAt)) {
        setPendingProposal(null);
        setAssistantMessage('No encontré una jornada completa para calcular esa salida.');
        return false;
      }
      const resolved = isRelative
        ? relativeExitFromShiftEnd(view.shiftContext.endAt!, result.deltaMinutes)
        : null;
      if (resolved) {
        const startAt = new Date(view.shiftContext.startAt!);
        if (resolved.exitAt < startAt || resolved.exitAt > now) {
          setPendingProposal(null);
          setAssistantMessage('Esa salida aún no ocurrió o queda antes del inicio del turno.');
          return false;
        }
      }
      const time = resolved?.time ?? (result.status === 'actual-exit-intent' ? result.time : '');
      if (!view.shiftContext.startAt || !view.shiftContext.endAt) {
        setPendingProposal(null);
        setAssistantMessage('No pude ubicar una jornada con inicio y fin claros.');
        return false;
      }
      const projected = correctActualExitTime({
        state: dayState,
        shiftKey: view.shiftContext.key,
        shiftEndAt: view.shiftContext.endAt,
        snapshot: view.snapshot,
        currentPlan: view.basePlan,
        time,
        referenceAt: now,
      });
      const startAt = new Date(view.shiftContext.startAt);
      if (projected.recordedAt < startAt || projected.recordedAt > now) {
        setPendingProposal(null);
        setAssistantMessage('Esa salida aún no ocurrió o es anterior al inicio del turno.');
        return false;
      }
      const preview = assessExitReplanImpact(view.snapshot, view.basePlan, time, {
        actualExitAt: projected.recordedAt,
        scheduledEndAt: new Date(view.shiftContext.endAt),
      });
      setPendingProposal({
        id: `assistant-exit-${now.getTime()}`,
        kind: 'record-actual-exit',
        title: 'Registrar salida real',
        explanation: describeExitImpact(time, preview, false),
        createdAt: now.toISOString(),
        requiresConfirmation: true,
        payload: {
          time,
          shiftKey: view.shiftContext.key,
          plannedEnd: view.todayShift.end,
        },
      });
      setAssistantMessage('');
      return true;
    }
    if (result.status === 'unsupported') {
      setPendingProposal(null);
      setAssistantMessage(result.message);
      return false;
    }
    setPendingProposal(result.proposal);
    setAssistantMessage('');
    return true;
  }, []);

  const cancelHabitConstraint = useCallback(() => {
    setPendingHabitConstraint(null);
    setAssistantMessage('Descarté el cambio de disponibilidad. No modifiqué tus hábitos.');
  }, []);

  const confirmHabitRule = useCallback(() => {
    if (!pendingHabitConstraint) return false;
    const result = confirmHabitConstraint(pendingHabitConstraint);
    setPendingHabitConstraint(null);
    setAssistantMessage(result.message);
    if (!result.ok) return false;
    setHabitConstraintUndo(result.undo ?? null);
    setWeeklyUndo(null);
    setLastReceipt(null);
    setContext(readAssistantContext());
    void syncLivePlanReminders().catch(error =>
      console.warn('Could not update habit reminders after availability rule', error));
    return true;
  }, [pendingHabitConstraint]);

  const undoHabitRule = useCallback(() => {
    if (!habitConstraintUndo) return false;
    const result = undoHabitConstraint(habitConstraintUndo);
    setHabitConstraintUndo(null);
    setAssistantMessage(result.message);
    if (result.ok) {
      setContext(readAssistantContext());
      void syncLivePlanReminders().catch(error =>
        console.warn('Could not update habit reminders after rule undo', error));
    }
    return result.ok;
  }, [habitConstraintUndo]);

  const cancelWeekly = useCallback(() => {
    setPendingWeekly(null);
    setPreviousConfirmedWeekly(null);
    setAssistantMessage('Descarté la propuesta semanal. No cambié ningún dato.');
  }, []);

  const confirmWeekly = useCallback(() => {
    if (!pendingWeekly) return false;
    const result = confirmWeeklyProposal(pendingWeekly, { expectedCurrent: previousConfirmedWeekly });
    if (!result.ok || !result.plan) {
      setPendingWeekly(null);
      setPreviousConfirmedWeekly(null);
      setAssistantMessage(result.reason || 'La planificación cambió. Recalcula la semana antes de confirmar.');
      return false;
    }
    setWeeklyUndo({ applied: result.plan, previous: previousConfirmedWeekly });
    setPendingWeekly(null);
    setPreviousConfirmedWeekly(null);
    setLastReceipt(null);
    setContext(readAssistantContext());
    setAssistantMessage('Plan semanal confirmado: ' + (result.plan.moveSlots?.length ?? 0)
      + ' sesiones Move y ' + result.plan.slots.length
      + ' actividades de Hábitos. No se modificaron los turnos ni las horas protegidas de descanso.');
    void syncLivePlanReminders().catch(error => {
      console.warn('Could not refresh WeekFlow reminders after weekly plan confirmation', error);
    });
    return true;
  }, [pendingWeekly, previousConfirmedWeekly]);

  const undoWeekly = useCallback(() => {
    if (!weeklyUndo) return false;
    const result = undoConfirmedWeeklyProposal(weeklyUndo.applied, weeklyUndo.previous);
    setWeeklyUndo(null);
    setAssistantMessage(result.ok
      ? 'Deshice la última confirmación semanal y restauré el plan anterior.'
      : result.reason || 'No se pudo deshacer; el plan cambió.');
    if (result.ok) {
      setContext(readAssistantContext());
      void syncLivePlanReminders().catch(error => {
        console.warn('Could not refresh WeekFlow reminders after weekly undo', error);
      });
    }
    return result.ok;
  }, [weeklyUndo]);

  const cancelProposal = useCallback(() => {
    setPendingProposal(null);
    setAssistantMessage('No cambié nada.');
  }, []);

  const confirmProposal = useCallback(() => {
    if (!pendingProposal) return false;
    if ((pendingProposal.kind === 'set-move-target' || pendingProposal.kind === 'set-energy-move') && loadActiveMoveSession()) {
      setPendingProposal(null);
      setAssistantMessage('Se inició una sesión Move antes de confirmar. No cambié el objetivo.');
      return false;
    }

    const now = new Date();
    const state = {
      dayState: loadDayState(),
      weekState: loadWeekState(),
      foodDay: loadFoodDay(now),
      movePreferences: loadMovePreferences(),
    };
    const actualExitContext = pendingProposal.kind === 'record-actual-exit'
      ? (() => {
        const view = getNowView({
          previousWeekState: loadPreviousWeekState(),
          dayState: state.dayState,
          weekState: state.weekState,
          moveDoneToday: moveSessionDoneToday(now),
          now,
        });
        return {
          shiftKey: view.shiftContext.key,
          shiftStartAt: view.shiftContext.startAt,
          shiftEndAt: view.shiftContext.endAt,
          snapshot: view.snapshot,
          currentPlan: view.basePlan,
          phase: view.phase,
        };
      })()
      : undefined;
    const result = applyBrainAction(state, pendingProposal, { confirmed: true, now, actualExitContext });

    if (result.status !== 'applied') {
      if (result.status === 'conflict') setPendingProposal(null);
      setAssistantMessage(result.message);
      setContext(readAssistantContext());
      return false;
    }

    if (pendingProposal.kind === 'set-energy-move') {
      saveAssistantEnergyMove(result.state.dayState, result.state.movePreferences!);
    } else if (pendingProposal.kind === 'set-move-target') {
      saveMovePreferences(result.state.movePreferences!);
    } else if (pendingProposal.kind === 'log-food-entry') {
      const record = result.state.foodDay?.entries.find((entry) => entry.id === pendingProposal.id);
      if (!record) throw new Error('Confirmed Food entry missing');
      saveFoodEntry(record, now);
    } else if (pendingProposal.kind === 'set-energy' || pendingProposal.kind === 'record-actual-exit') {
      saveDayState(result.state.dayState);
    } else {
      saveWeekState(result.state.weekState);
    }

    setPendingProposal(null);
    setLastReceipt(result.receipt && receiptHasEffectiveChange(result.receipt) ? result.receipt : null);
    const nextContext = readAssistantContext();
    const afterView = pendingProposal.kind === 'record-actual-exit'
      ? getNowView({
        previousWeekState: loadPreviousWeekState(),
        dayState: result.state.dayState,
        weekState: result.state.weekState,
        moveDoneToday: moveSessionDoneToday(now),
        now,
      })
      : null;
    setAssistantMessage(pendingProposal.kind === 'set-energy-move'
      ? 'Energía de hoy registrada: ' + pendingProposal.payload.energy + '. Move: ' + describeTargetMuscles(pendingProposal.payload.targetMuscles) + '. Abre Move para revisar y comenzar.'
      : pendingProposal.kind === 'set-move-target'
      ? 'Move preparado: ' + describeTargetMuscles(pendingProposal.payload.targetMuscles) + '. Abre Move para revisar y empezar la sesión.'
      : pendingProposal.kind === 'record-actual-exit'
      ? afterView?.exitImpact
        ? describeExitImpact(pendingProposal.payload.time, afterView.exitImpact, true)
        : 'Salida registrada. La planificación de Ahora está actualizada.'
      : pendingProposal.kind === 'log-food-entry'
        ? 'Registrado en Food: ' + pendingProposal.payload.title + '.'
        : result.message);
    setContext(nextContext);

    if (pendingProposal.kind !== 'log-food-entry' && pendingProposal.kind !== 'set-move-target') {
      void syncLivePlanReminders().catch((error) => {
        console.warn('Could not refresh WeekFlow reminders after Assistant action', error);
      });
    }
    return true;
  }, [pendingProposal]);

  const undoLastChange = useCallback(() => {
    if (!lastReceipt) return false;
    if ((lastReceipt.before.target === 'move-preferences' || lastReceipt.before.target === 'day-move') && loadActiveMoveSession()) {
      setAssistantMessage('No puedo deshacer el enfoque Move durante una sesión activa. Termínala antes.');
      return false;
    }

    const recordDate = new Date(lastReceipt.appliedAt);
    const state = {
      dayState: loadDayState(),
      weekState: loadWeekState(),
      foodDay: loadFoodDay(recordDate),
      movePreferences: loadMovePreferences(),
    };
    const result = undoBrainAction(state, lastReceipt);
    // A stale receipt must never remain actionable after a conflict or successful undo.
    setLastReceipt(null);
    setAssistantMessage(result.message);
    if (result.status !== 'reverted') {
      setContext(readAssistantContext());
      return false;
    }

    if (lastReceipt.before.target === 'day-move') {
      saveAssistantEnergyMove(result.state.dayState, result.state.movePreferences!);
    } else if (lastReceipt.before.target === 'move-preferences') {
      saveMovePreferences(result.state.movePreferences!);
    } else if (lastReceipt.before.target === 'food-day') {
      // This removes only the confirmed manual entry, never other Food entries.
      removeFoodEntry(lastReceipt.proposalId, recordDate);
    } else if (lastReceipt.before.target === 'day-state') {
      saveDayState(result.state.dayState);
    } else {
      saveWeekState(result.state.weekState);
    }

    setContext(readAssistantContext());
    if (lastReceipt.before.target !== 'food-day' && lastReceipt.before.target !== 'move-preferences') {
      void syncLivePlanReminders().catch((error) => {
        console.warn('Could not refresh WeekFlow reminders after Assistant undo', error);
      });
    }
    return true;
  }, [lastReceipt]);

  return {
    context,
    refresh,
    pendingProposal,
    lastReceipt,
    pendingWeekly,
    pendingHabitConstraint,
    habitConstraintUndo,
    cancelHabitConstraint,
    confirmHabitRule,
    undoHabitRule,
    weeklyUndo,
    cancelWeekly,
    confirmWeekly,
    undoWeekly,
    undoLastChange,
    assistantMessage,
    interpret,
    confirmProposal,
    cancelProposal,
  };
}
