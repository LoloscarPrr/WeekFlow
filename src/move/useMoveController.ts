import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, AppState } from 'react-native';
import { availableConfirmedMoveSlots, matchesPreparedMoveSlot } from '@/src/move/confirmedPlanSelection';
import {
  discardMoveCheckpoint,
  finishMoveCheckpoint,
  loadActiveMoveSession,
  loadDayState,
  loadMoveHistory,
  loadMovePreferences,
  loadWeekState,
  localDateKey,
  saveMoveCheckpoint,
  saveMovePreferences,
  saveMoveSession,
  shiftForDate,
  type ActiveMoveSession,
  type MoveSessionRecord,
} from '@/src/state/persistence';
import {
  moveRecommendationCopy,
  recommendMoveIntensity,
  recommendMoveMinutes,
  sanitizeMovePreferences,
  type MoveAvoidArea,
  type MoveExperience,
  type MoveFocus,
  type MoveGoal,
  type MovePreferences,
  type MoveEquipmentLoadField,
  type MoveEquipmentToggleField,
  type MoveTrainingStyle,
} from '@/src/move/adaptation';
import { alternateExercise, compatibleTargetedExercises, exerciseById, previewForDuration, routineForDuration } from '@/src/move/library';
import { sanitizeTargetMuscles, type MoveMuscleGroup } from '@/src/move/muscles';
import { nextMoveClockDelayMs } from '@/src/move/clock';
import { loadConfirmedWeeklyPlan } from '@/src/brain/weeklyPlanPersistence';
import type { WeeklyMoveSlot } from '@/src/brain/weeklyPlanner';
import {
  createMoveRuntime,
  loadMoveRuntime,
  loadMoveFeedbackNote,
  phaseElapsedMs,
  pauseMoveForInterruption,
  validMoveRoutineSnapshot,
  saveMoveFeedbackNote,
  type MoveRuntime,
} from '@/src/move/runtime';

function readConfirmedMoveSlots(): WeeklyMoveSlot[] {
  return availableConfirmedMoveSlots(loadConfirmedWeeklyPlan()?.moveSlots ?? [], localDateKey(new Date()), loadMoveHistory());
}

export const MOVE_DURATIONS = [30, 45, 60] as const;
export const MOVE_FEEDBACK = ['Muy fácil', 'Bien', 'Difícil', 'Demasiado'];

function elapsedMs(session: ActiveMoveSession, nowMs: number) {
  const startedMs = Date.parse(session.startedAt);
  const currentPauseMs = session.paused && session.pausedAt ? Math.max(0, nowMs - Date.parse(session.pausedAt)) : 0;
  return Math.max(0, nowMs - startedMs - session.pausedTotalMs - currentPauseMs);
}

function feedbackPendingFor(record: MoveSessionRecord | null, date = new Date()) {
  if (!record || record.feedback !== null || record.feedbackSkipped) return false;
  return localDateKey(new Date(record.finishedAt)) === localDateKey(date);
}

export function formatMoveTime(totalSeconds: number) {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function moveRecordDuration(record: MoveSessionRecord) {
  if (typeof record.actualSeconds !== 'number') return `${record.plannedMinutes} min`;
  if (record.actualSeconds < 60) return '<1 min real';
  const minutes = Math.floor(record.actualSeconds / 60);
  const seconds = record.actualSeconds % 60;
  return seconds ? `${minutes} min ${seconds} s reales` : `${minutes} min reales`;
}

function resetPhase(runtime: MoveRuntime, phase: MoveRuntime['phase'], nowMs: number): MoveRuntime {
  return { ...runtime, phase, phaseStartedAt: new Date(nowMs).toISOString(), lastCheckpointAt: new Date(nowMs).toISOString(), phasePausedAt: null, phasePausedTotalMs: 0 };
}

export function useMoveController() {
  const initialActive = useMemo(() => loadActiveMoveSession(), []);
  const initialHistory = useMemo(() => loadMoveHistory(), []);
  const initialDay = useMemo(() => loadDayState(), []);
  const initialWeek = useMemo(() => loadWeekState(), []);
  const initialPreferences = useMemo(() => loadMovePreferences(), []);
  const initialRecord = initialHistory[0] ?? null;
  const initialRecommended = useMemo(() => {
    const shift = shiftForDate(initialWeek, new Date());
    return recommendMoveMinutes(initialDay.energy, initialRecord?.feedback, shift, Boolean(initialRecord?.endedEarly));
  }, [initialDay, initialRecord, initialWeek]);

  const [dayState, setDayState] = useState(initialDay);
  const [weekState, setWeekState] = useState(initialWeek);
  const [preferences, setPreferences] = useState<MovePreferences>(initialPreferences);
  const [duration, setDuration] = useState<number>(initialActive?.plannedMinutes ?? initialRecommended);
  const [activeSession, setActiveSession] = useState<ActiveMoveSession | null>(initialActive);
  const [runtime, setRuntime] = useState<MoveRuntime | null>(() => initialActive ? loadMoveRuntime(initialActive.id) : null);
  const [finished, setFinished] = useState(() => !initialActive && feedbackPendingFor(initialRecord));
  // Only a newly completed, real session can trigger completion motion.
  // Restoring an unanswered feedback request from SQLite never replays it.
  const [celebratingSessionId, setCelebratingSessionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(initialRecord?.feedback ?? null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [savedFeedbackNote, setSavedFeedbackNote] = useState('');
  const [lastRecord, setLastRecord] = useState<MoveSessionRecord | null>(initialRecord);
  const [clockMs, setClockMs] = useState(Date.now());
  const [foregroundReady, setForegroundReady] = useState(false);
  const foregroundRef = useRef(false);
  const observedTick = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!finished || !lastRecord?.id) return;
    const saved = loadMoveFeedbackNote(lastRecord.id);
    setSavedFeedbackNote(saved);
    setFeedbackNote(saved);
    setNoteSaved(false);
  }, [finished, lastRecord?.id]);
  const [extraOpen, setExtraOpen] = useState(false);
  const [preparedWeekly, setPreparedWeekly] = useState<WeeklyMoveSlot | null>(null);
  // A snapshot is refreshed on screen focus; never query SQLite while rendering MovePlan.
  const [confirmedMoveSlots, setConfirmedMoveSlots] = useState<WeeklyMoveSlot[]>(readConfirmedMoveSlots);

  // Shift context can change at midnight or at an overnight shift's end.
  // Recompute on minute boundaries, not every second of an active workout.
  const minuteBucket = Math.floor(clockMs / 60_000);
  const localDay = useMemo(() => localDateKey(new Date(minuteBucket * 60_000)), [minuteBucket]);
  const todayShift = useMemo(
    () => shiftForDate(weekState, new Date(minuteBucket * 60_000)),
    [weekState, minuteBucket],
  );
  const recommended = useMemo(
    () => recommendMoveMinutes(dayState.energy, lastRecord?.feedback, todayShift, Boolean(lastRecord?.endedEarly)),
    [dayState.energy, lastRecord?.endedEarly, lastRecord?.feedback, todayShift],
  );
  const adaptiveIntensity = useMemo(
    () => recommendMoveIntensity(dayState.energy, preferences.experience, lastRecord?.feedback, Boolean(lastRecord?.endedEarly)),
    [dayState.energy, lastRecord?.endedEarly, lastRecord?.feedback, preferences.experience],
  );
  const sessionIntensity = activeSession?.intensity ?? adaptiveIntensity;
  const effectivePreferences = useMemo(
    () => ({
      ...preferences,
      targetMuscles: activeSession?.targetMuscles ?? preparedWeekly?.targetMuscles ?? preferences.targetMuscles,
    }),
    [preferences, activeSession?.targetMuscles, preparedWeekly?.targetMuscles],
  );
  const progressionContext = useMemo(() => ({
    lastFeedback: lastRecord?.feedback,
    lastEndedEarly: Boolean(lastRecord?.endedEarly),
    previousExerciseIds: lastRecord?.exerciseIds ?? [],
  }), [lastRecord?.endedEarly, lastRecord?.exerciseIds, lastRecord?.feedback]);
  const recommendationCopy = useMemo(
    () => moveRecommendationCopy(dayState.energy, lastRecord?.feedback, todayShift, preferences, Boolean(lastRecord?.endedEarly)),
    [dayState.energy, lastRecord?.endedEarly, lastRecord?.feedback, preferences, todayShift],
  );
  const sessionDuration = activeSession?.plannedMinutes ?? duration;
  const routinePreferences = useMemo(
    () => activeSession?.trainingStyle
      ? { ...effectivePreferences, trainingStyle: activeSession.trainingStyle }
      : effectivePreferences,
    [activeSession?.trainingStyle, effectivePreferences],
  );
  const savedRoutine = activeSession && runtime?.sessionId === activeSession.id
    && runtime.routineSnapshot?.steps.length === activeSession.totalSteps
    && runtime.routineSnapshot.targetMinutes === activeSession.plannedMinutes
    && runtime.routineSnapshot.style === activeSession.trainingStyle
    && runtime.routineSnapshot.intensity === activeSession.intensity
    && Number.isInteger(activeSession.step) && activeSession.step >= 0 && activeSession.step < activeSession.totalSteps
    ? runtime.routineSnapshot : null;
  const recoveryBlocked = Boolean(activeSession && !savedRoutine);
  const routine = useMemo(
    () => savedRoutine ?? routineForDuration(sessionDuration, routinePreferences, sessionIntensity, progressionContext),
    [savedRoutine, progressionContext, routinePreferences, sessionDuration, sessionIntensity],
  );
  const preview = useMemo(
    () => previewForDuration(duration, effectivePreferences, adaptiveIntensity, progressionContext),
    [adaptiveIntensity, duration, effectivePreferences, progressionContext],
  );
  const doneToday = useMemo(
    () => Boolean(lastRecord && localDateKey(new Date(lastRecord.finishedAt)) === localDay),
    [lastRecord, localDay],
  );
  const currentStepIndex = Math.max(0, Math.min(savedRoutine ? activeSession?.step ?? 0 : 0, routine.steps.length - 1));
  const stepDefinition = routine.steps[currentStepIndex];
  const currentExercise = exerciseById(runtime?.exerciseOverrides[String(currentStepIndex)], stepDefinition.exercise);

  const refreshMove = useCallback(() => {
    const nextDay = loadDayState();
    const nextWeek = loadWeekState();
    const history = loadMoveHistory();
    const active = loadActiveMoveSession();
    const record = history[0] ?? null;
    setDayState(nextDay);
    setWeekState(nextWeek);
    setPreferences(loadMovePreferences());
    const currentSlots = readConfirmedMoveSlots();
    setConfirmedMoveSlots(currentSlots);
    // Returning from Brain may have replaced the selected workout: never keep its stale target.
    setPreparedWeekly((selected) => selected
      ? currentSlots.find((slot) => matchesPreparedMoveSlot(slot, selected)) ?? null
      : null);
    setLastRecord(record);
    setActiveSession(active);
    setCelebratingSessionId(null);
    if (active) setPreparedWeekly(null);
    setRuntime(active ? loadMoveRuntime(active.id) : null);
    if (active) {
      setDuration(active.plannedMinutes);
      setFinished(false);
    } else {
      setDuration((previous) => Math.max(30, previous));
      setFinished(feedbackPendingFor(record));
      setFeedback(record?.feedback ?? null);
    }
    setClockMs(Date.now());
  }, []);

  // Canonical reads prevent stale React closures from pausing the wrong step.
  const pauseStoredSession = useCallback((observedMs?: number) => {
    const active = loadActiveMoveSession();
    if (!active) return true;
    const saved = loadMoveRuntime(active.id);
    if (!saved?.routineSnapshot) return true; // recovery screen handles legacy data
    const paused = pauseMoveForInterruption(active, saved, Date.now(), observedMs);
    if (!paused) return false;
    return paused.session === active || saveMoveCheckpoint(paused.session, paused.runtime);
  }, []);

  const activateMove = useCallback(() => {
    foregroundRef.current = false;
    setForegroundReady(false);
    if (AppState.currentState !== 'active') return;
    try {
      if (!pauseStoredSession()) throw new Error('Invalid or changed session checkpoint');
      refreshMove();
      observedTick.current = undefined;
      foregroundRef.current = true;
      setForegroundReady(true);
    } catch {
      Alert.alert('No se pudo recuperar el temporizador', 'La sesión no avanzará. Vuelve a intentar recuperar el estado.');
    }
  }, [pauseStoredSession, refreshMove]);

  useFocusEffect(useCallback(() => {
    activateMove();
    const suspend = () => {
      const wasReady = foregroundRef.current;
      foregroundRef.current = false;
      setForegroundReady(false);
      if (!wasReady) return;
      try {
        if (!pauseStoredSession(observedTick.current)) throw new Error('Could not pause session');
      } catch (error) {
        console.warn('Move suspension checkpoint failed', error);
      }
      observedTick.current = undefined;
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        if (!foregroundRef.current) activateMove();
      } else suspend();
    });
    return () => {
      subscription.remove();
      suspend();
    };
  }, [activateMove, pauseStoredSession]));



  useEffect(() => {
    if (!activeSession || activeSession.paused || !runtime) return;
    if (recoveryBlocked || !foregroundReady) return;
    const delayMs = nextMoveClockDelayMs(
      runtime.phaseStartedAt,
      runtime.phasePausedTotalMs,
      Date.now(),
    );
    const timer = setTimeout(() => {
      if (!foregroundRef.current || AppState.currentState !== 'active') return;
      const now = Date.now();
      observedTick.current = now;
      setClockMs(now);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [activeSession, runtime, recoveryBlocked, foregroundReady, clockMs]);

  const phaseTotalSeconds = runtime?.phase === 'rest' ? stepDefinition.restAfterSec : stepDefinition.durationSec;
  const phaseElapsedSeconds = runtime ? Math.floor(phaseElapsedMs(runtime, clockMs) / 1000) : 0;
  const phaseRemainingSeconds = Math.max(0, phaseTotalSeconds - phaseElapsedSeconds);
  const phasePercent = phaseTotalSeconds > 0 ? Math.min(100, Math.round((phaseElapsedSeconds / phaseTotalSeconds) * 100)) : 100;
  const sessionElapsedSeconds = activeSession ? Math.floor(elapsedMs(activeSession, clockMs) / 1000) : 0;
  const overallPercent = routine.style === 'series'
    ? Math.min(100, Math.round(((currentStepIndex + (runtime?.phase === 'rest' ? 0.5 : 0)) / Math.max(1, routine.steps.length)) * 100))
    : routine.totalSeconds > 0
      ? Math.min(100, Math.round((sessionElapsedSeconds / routine.totalSeconds) * 100))
      : 0;

  function updatePreferences(next: MovePreferences) {
    const sanitized = sanitizeMovePreferences(next);
    saveMovePreferences(sanitized);
    setPreferences(sanitized);
  }

  function setTargetMuscles(next: MoveMuscleGroup[]) {
    // Cambiar el objetivo durante una sesión alteraría los pasos del reproductor.
    if (activeSession) return;
    setPreparedWeekly(null);
    updatePreferences({ ...preferences, targetMuscles: sanitizeTargetMuscles(next) });
  }

  function prepareWeeklySession(slot: WeeklyMoveSlot) {
    if (activeSession) return false;
    // Always verify against current canonical state at tap time, never the cached card.
    const currentSlots = readConfirmedMoveSlots();
    setConfirmedMoveSlots(currentSlots);
    const saved = currentSlots.find(item => matchesPreparedMoveSlot(item, slot));
    if (!saved || ![30, 45, 60].includes(saved.durationMin)) {
      setPreparedWeekly(null);
      return false;
    }
    // Legacy plans may not carry typed targets; retain existing preference.
    setPreparedWeekly(saved);
    setDuration(saved.durationMin);
    setExtraOpen(true);
    return true;
  }

  function prepareWeeklySessionById(id: string) {
    if (activeSession || !id) return false;
    const slot = (loadConfirmedWeeklyPlan()?.moveSlots ?? []).find(item => item.id === id);
    return slot ? prepareWeeklySession(slot) : false;
  }

  function setWeeklyTargetSessions(value: number) {
    if (activeSession || !Number.isInteger(value) || value < 0 || value > 5) return;
    updatePreferences({ ...preferences, weeklyTargetSessions: value });
  }

  function setPreferredSessionMinutes(value: 30 | 45 | 60) {
    if (activeSession) return;
    updatePreferences({ ...preferences, preferredSessionMinutes: value });
  }

  function setFocus(focus: MoveFocus) {
    updatePreferences({ ...preferences, focus });
  }

  function setExperience(experience: MoveExperience) {
    updatePreferences({ ...preferences, experience });
  }

  function setGoal(goal: MoveGoal) {
    updatePreferences({ ...preferences, goal });
  }

  function setTrainingStyle(trainingStyle: MoveTrainingStyle) {
    updatePreferences({ ...preferences, trainingStyle });
  }

  function setWeightKg(weightKg: number | null) {
    updatePreferences({ ...preferences, weightKg });
  }

  function setHeightCm(heightCm: number | null) {
    updatePreferences({ ...preferences, heightCm });
  }

  function setDumbbellsKg(dumbbellsKg: number | null) {
    updatePreferences({ ...preferences, equipment: { ...preferences.equipment, dumbbellsKg } });
  }

  function setKettlebellKg(kettlebellKg: number | null) {
    updatePreferences({ ...preferences, equipment: { ...preferences.equipment, kettlebellKg } });
  }

  function setEquipmentLoad(field: MoveEquipmentLoadField, value: number | null) {
    updatePreferences({ ...preferences, equipment: { ...preferences.equipment, [field]: value } });
  }

  function toggleEquipment(field: MoveEquipmentToggleField) {
    updatePreferences({
      ...preferences,
      equipment: { ...preferences.equipment, [field]: !preferences.equipment[field] },
    });
  }

  function toggleLowImpactOnly() {
    updatePreferences({ ...preferences, lowImpactOnly: !preferences.lowImpactOnly });
  }

  function toggleFloorAllowed() {
    updatePreferences({ ...preferences, floorAllowed: !preferences.floorAllowed });
  }

  function toggleChairAvailable() {
    updatePreferences({ ...preferences, chairAvailable: !preferences.chairAvailable });
  }

  function toggleAvoidArea(area: MoveAvoidArea) {
    const active = preferences.avoidAreas.includes(area);
    updatePreferences({
      ...preferences,
      avoidAreas: active ? preferences.avoidAreas.filter((item) => item !== area) : [...preferences.avoidAreas, area],
    });
  }

  function changeDuration(value: number) {
    if (activeSession) return;
    if (preparedWeekly && value !== preparedWeekly.durationMin) setPreparedWeekly(null);
    setDuration(value);
  }

  function useRecommendation() {
    changeDuration(recommended);
  }

  function persistCheckpoint(session: ActiveMoveSession, nextRuntime: MoveRuntime, starting = false) {
    try {
      if (saveMoveCheckpoint(session, nextRuntime, starting)) return true;
      refreshMove();
      return false;
    } catch {
      Alert.alert('No se pudo guardar el entrenamiento', 'Se conserva el último estado guardado. Intenta nuevamente.');
      return false;
    }
  }

  function startSession() {
    if (activeSession || loadActiveMoveSession()) return;
    if (!foregroundRef.current || AppState.currentState !== 'active') return;
    if (preparedWeekly) {
      const currentSlots = readConfirmedMoveSlots();
      setConfirmedMoveSlots(currentSlots);
      if (!currentSlots.some(slot => matchesPreparedMoveSlot(slot, preparedWeekly)) || duration !== preparedWeekly.durationMin) {
        setPreparedWeekly(null);
        Alert.alert('El entrenamiento cambió', 'Revisa tu plan semanal y vuelve a elegir la sesión antes de comenzar.');
        return;
      }
    }
    if (effectivePreferences.targetMuscles.length
      && !compatibleTargetedExercises(effectivePreferences, adaptiveIntensity).length) return;
    const nowMs = Date.now();
    const id = `${nowMs}`;
    const plannedMinutes = Math.max(30, duration);
    const selectedRoutine = routineForDuration(plannedMinutes, effectivePreferences, adaptiveIntensity, progressionContext);
    if (!validMoveRoutineSnapshot(selectedRoutine, selectedRoutine.id)) {
      Alert.alert('No se pudo preparar la sesión', 'Revisa tus preferencias antes de iniciar otro entrenamiento.');
      return;
    }
    const next: ActiveMoveSession = {
      id,
      startedAt: new Date(nowMs).toISOString(),
      plannedMinutes,
      step: 0,
      totalSteps: selectedRoutine.steps.length,
      paused: false,
      pausedAt: null,
      pausedTotalMs: 0,
      intensity: adaptiveIntensity,
      trainingStyle: selectedRoutine.style,
      targetMuscles: [...effectivePreferences.targetMuscles],
      scheduledMoveId: preparedWeekly?.id, 
    };
    const nextRuntime = createMoveRuntime(id, selectedRoutine.id, new Date(nowMs), selectedRoutine);
    if (!persistCheckpoint(next, nextRuntime, true)) return;
    setActiveSession(next);
    setPreparedWeekly(null);
    setRuntime(nextRuntime);
    setFinished(false);
    setCelebratingSessionId(null);
    setFeedback(null);
    setFeedbackNote('');
    setNoteSaved(false);
    setExtraOpen(false);
    observedTick.current = nowMs;
    setClockMs(nowMs);
  }

  function finishSession(forceComplete = false) {
    if (!activeSession || recoveryBlocked) return;
    if (!foregroundRef.current || AppState.currentState !== 'active') return;
    const nowMs = Date.now();
    const actualSeconds = Math.max(0, Math.round(elapsedMs(activeSession, nowMs) / 1000));
    const completedSteps = forceComplete ? routine.steps.length : runtime?.phase === 'rest' ? currentStepIndex + 1 : currentStepIndex;
    const exerciseIds = Array.from(new Set(
      routine.steps
        .slice(0, completedSteps)
        .flatMap((step, index) => step.mode === 'amrap'
          ? (step.circuit ?? []).map((item) => item.exercise.id)
          : [exerciseById(runtime?.exerciseOverrides[String(index)], step.exercise).id]),
    ));
    const record: MoveSessionRecord = {
      id: activeSession.id,
      startedAt: activeSession.startedAt,
      finishedAt: new Date(nowMs).toISOString(),
      plannedMinutes: activeSession.plannedMinutes,
      actualSeconds,
      completedSteps,
      totalSteps: routine.steps.length,
      endedEarly: completedSteps < routine.steps.length,
      feedback: null,
      feedbackSkipped: false,
      intensity: activeSession.intensity ?? adaptiveIntensity,
      exerciseIds,
      trainingStyle: activeSession.trainingStyle ?? routine.style,
      targetMuscles: activeSession.targetMuscles,
      scheduledMoveId: activeSession.scheduledMoveId,
    };
    try {
      if (!finishMoveCheckpoint(record)) { refreshMove(); return; }
    } catch {
      Alert.alert('No se pudo guardar la sesión', 'Tu entrenamiento sigue activo. Intenta finalizarlo nuevamente.');
      return;
    }
    setLastRecord(record);
    setActiveSession(null);
    setRuntime(null);
    setFinished(true);
    setCelebratingSessionId(record.endedEarly ? null : record.id);
    setDuration((previous) => Math.max(30, previous));
    setFeedback(null);
    setFeedbackNote('');
    setNoteSaved(false);
    observedTick.current = nowMs;
    setClockMs(nowMs);
  }

  function advanceToNextExercise() {
    if (!activeSession || activeSession.paused || !runtime || recoveryBlocked) return;
    if (!foregroundRef.current || AppState.currentState !== 'active') return;
    if (currentStepIndex >= routine.steps.length - 1) { finishSession(true); return; }
    const nowMs = Date.now();
    const nextSession = { ...activeSession, step: currentStepIndex + 1 };
    const nextRuntime = resetPhase(runtime, 'exercise', nowMs);
    if (!persistCheckpoint(nextSession, nextRuntime)) return;
    setActiveSession(nextSession);
    setRuntime(nextRuntime);
    observedTick.current = nowMs;
    setClockMs(nowMs);
  }

  function completeCurrentExercise() {
    if (!activeSession || activeSession.paused || !runtime || recoveryBlocked || runtime.phase !== 'exercise') return;
    if (!foregroundRef.current || AppState.currentState !== 'active') return;
    if (currentStepIndex >= routine.steps.length - 1) { finishSession(true); return; }
    if (stepDefinition.restAfterSec > 0) {
      const nowMs = Date.now();
      const nextRuntime = resetPhase(runtime, 'rest', nowMs);
      if (!persistCheckpoint(activeSession, nextRuntime)) return;
      setRuntime(nextRuntime);
      observedTick.current = nowMs;
    setClockMs(nowMs);
      return;
    }
    advanceToNextExercise();
  }

  useEffect(() => {
    if (!activeSession || !runtime || activeSession.paused || recoveryBlocked || phaseRemainingSeconds > 0) return;
    if (!foregroundReady || !foregroundRef.current || AppState.currentState !== 'active') return;
    if (runtime.phase === 'exercise' && stepDefinition.mode === 'set') return;
    if (runtime.phase === 'rest') advanceToNextExercise(); else completeCurrentExercise();
  }, [activeSession, currentStepIndex, phaseRemainingSeconds, runtime, recoveryBlocked, foregroundReady, stepDefinition.mode, stepDefinition.restAfterSec]);

  function togglePause() {
    if (!activeSession || !runtime || recoveryBlocked) return;
    if (!foregroundRef.current || AppState.currentState !== 'active') return;
    const nowMs = Date.now();
    let nextSession: ActiveMoveSession;
    let nextRuntime: MoveRuntime;
    if (activeSession.paused) {
      const pausedAtMs = activeSession.pausedAt ? Date.parse(activeSession.pausedAt) : nowMs;
      const phasePausedAtMs = runtime.phasePausedAt ? Date.parse(runtime.phasePausedAt) : nowMs;
      nextSession = { ...activeSession, paused: false, pausedAt: null, pausedTotalMs: activeSession.pausedTotalMs + Math.max(0, nowMs - pausedAtMs) };
      nextRuntime = { ...runtime, lastCheckpointAt: new Date(nowMs).toISOString(), phasePausedAt: null, phasePausedTotalMs: runtime.phasePausedTotalMs + Math.max(0, nowMs - phasePausedAtMs) };
    } else {
      const stamp = new Date(nowMs).toISOString();
      nextSession = { ...activeSession, paused: true, pausedAt: stamp };
      nextRuntime = { ...runtime, lastCheckpointAt: stamp, phasePausedAt: stamp };
    }
    if (!persistCheckpoint(nextSession, nextRuntime)) return;
    setActiveSession(nextSession);
    setRuntime(nextRuntime);
    observedTick.current = nowMs;
    setClockMs(nowMs);
  }

  function switchExercise() {
    if (!runtime || !activeSession || activeSession.paused || recoveryBlocked || runtime.phase !== 'exercise' || stepDefinition.mode === 'amrap') return false;
    const nowMs = Date.now();
    if (!foregroundRef.current || AppState.currentState !== 'active') return false;
    const alternative = alternateExercise(currentExercise, effectivePreferences, sessionIntensity);
    // A fallback may be the current exercise. Never reset the timer for a no-op.
    if (alternative.id === currentExercise.id || exerciseById(alternative.id, currentExercise).id !== alternative.id) return false;
    const exerciseOverrides = { ...runtime.exerciseOverrides };
    if (stepDefinition.mode === 'set') {
      for (let index = currentStepIndex; index < routine.steps.length; index += 1) {
        const candidate = routine.steps[index];
        if (candidate.mode === 'set' && candidate.exercise.id === stepDefinition.exercise.id) {
          exerciseOverrides[String(index)] = alternative.id;
        }
      }
    } else {
      exerciseOverrides[String(currentStepIndex)] = alternative.id;
    }
    const nextRuntime = resetPhase({ ...runtime, exerciseOverrides }, 'exercise', nowMs);
    if (!persistCheckpoint(activeSession, nextRuntime)) return false;
    setRuntime(nextRuntime);
    observedTick.current = nowMs;
    setClockMs(nowMs);
    return true;
  }

  function discardUnrecoverableSession() {
    if (!activeSession || !recoveryBlocked) return;
    try {
      if (discardMoveCheckpoint(activeSession.id)) refreshMove();
      else Alert.alert('La sesión cambió', 'Vuelve a abrir Move y revisa el entrenamiento activo.');
    } catch {
      Alert.alert('No se pudo cerrar', 'Se conservó la sesión guardada. Intenta nuevamente.');
    }
  }

  function applyFeedback(value: string) {
    if (!lastRecord || !MOVE_FEEDBACK.includes(value)) return;
    setFeedback(value);
    if (lastRecord.feedback === value) return;
    const updated = { ...lastRecord, feedback: value, feedbackSkipped: false };
    saveMoveSession(updated);
    setLastRecord(updated);
  }

  function skipFeedback() {
    if (lastRecord) {
      const updated = { ...lastRecord, feedback: null, feedbackSkipped: true };
      saveMoveSession(updated);
      setLastRecord(updated);
    }
    resetFinished();
  }

  function saveNote() {
    if (!lastRecord) return;
    const clean = feedbackNote.trim();
    if (clean === savedFeedbackNote) return;
    saveMoveFeedbackNote(lastRecord.id, clean);
    setSavedFeedbackNote(clean);
    setFeedbackNote(clean);
    setNoteSaved(true);
  }

  function resetFinished() {
    setCelebratingSessionId(null);
    setFinished(false);
    setFeedback(null);
    setFeedbackNote('');
    setNoteSaved(false);
    setExtraOpen(false);
  }

  return {
    activeSession,
    runtime,
    recoveryBlocked,
    foregroundReady,
    activateMove,
    discardUnrecoverableSession,
    duration,
    setDuration: changeDuration,
    finished,
    celebratingSessionId,
    clearCompletionAnimation: () => setCelebratingSessionId(null),
    feedback,
    feedbackNote,
    setFeedbackNote,
    noteSaved,
    savedFeedbackNote,
    setNoteSaved,
    lastRecord,
    extraOpen,
    setExtraOpen,
    preferences,
    effectivePreferences,
    preparedWeekly,
    confirmedMoveSlots,
    prepareWeeklySession,
    prepareWeeklySessionById,
    setFocus,
    setTargetMuscles,
    setWeeklyTargetSessions,
    setPreferredSessionMinutes,
    setExperience,
    setGoal,
    setTrainingStyle,
    setWeightKg,
    setHeightCm,
    setDumbbellsKg,
    setKettlebellKg,
    setEquipmentLoad,
    toggleEquipment,
    toggleLowImpactOnly,
    toggleFloorAllowed,
    toggleChairAvailable,
    toggleAvoidArea,
    recommended,
    adaptiveIntensity,
    sessionIntensity,
    recommendationCopy,
    useRecommendation,
    todayShift,
    sessionDuration,
    routine,
    preview,
    doneToday,
    currentStepIndex,
    stepDefinition,
    currentExercise,
    phaseRemainingSeconds,
    phasePercent,
    sessionElapsedSeconds,
    overallPercent,
    startSession,
    finishSession,
    advanceToNextExercise,
    completeCurrentExercise,
    togglePause,
    switchExercise,
    applyFeedback,
    skipFeedback,
    saveNote,
    resetFinished,
  };
}

export type MoveController = ReturnType<typeof useMoveController>;
