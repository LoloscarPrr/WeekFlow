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
  saveMoveSession,
  shiftForDate,
  type ActiveMoveSession,
  type MoveSessionRecord,
} from '@/src/state/persistence';
import {
  moveRecommendationCopy,
  moveGoalForDay,
  toggleMoveGoal,
  recommendMoveIntensity,
  recommendMoveMinutes,
  type BarbellSetup,
  type MoveAvoidArea,
  type MoveExperience,
  type MoveFocus,
  type MoveGoal,
  type MovePreferences,
  type MoveEquipmentLoadField,
  type MoveEquipmentToggleField,
  type MoveTrainingStyle,
} from '@/src/move/adaptation';
import { alternateExercise, compatibleTargetedExercises, exerciseById, IDLE_MOVE_STEP, routineExercises, routineForDuration } from '@/src/move/library';
import { sanitizeTargetMuscles, type MoveMuscleGroup } from '@/src/move/muscles';
import { sqliteStateStore } from '@/src/data/local/sqlite/SQLiteStateStore';
import { applyMoveDraft, editMoveRoutine, nextMoveDraftEdit, type MoveDraft } from './quickEdit';
import { useMovePreferenceEdits } from './MovePreferenceEdits';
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
  const stamp = new Date(nowMs).toISOString();
  return { ...runtime, phase, phaseStartedAt: stamp, lastCheckpointAt: stamp, phasePausedAt: null, phasePausedTotalMs: 0 };
}

const MOVE_DRAFT_KEY = 'move-routine-draft-v1';
function readMoveDraft(): MoveDraft | null {
  try { return sqliteStateStore.read<MoveDraft>(MOVE_DRAFT_KEY); }
  catch { return null; }
}
const PROGRESS_INTERVAL_MS = 10_000;
type Observation = { id: string; at: number };

// Read the latest committed step, even when a blur follows a tap before React renders.
function pauseStoredMove(observation: Observation | null) {
  const active = loadActiveMoveSession();
  if (!active) return;
  const saved = loadMoveRuntime(active.id);
  if (!saved?.routineSnapshot) return; // The existing incomplete-session screen handles this case.
  const observed = observation?.id === active.id ? observation.at : undefined;
  const paused = pauseMoveForInterruption(active, saved, Date.now(), observed);
  if (!paused || (paused.session !== active && !saveMoveCheckpoint(paused.session, paused.runtime))) {
    throw new Error('Cannot verify the Move pause');
  }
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
  useEffect(() => {
    if (!finished || !lastRecord?.id) return;
    const saved = loadMoveFeedbackNote(lastRecord.id);
    setSavedFeedbackNote(saved);
    setFeedbackNote(saved);
    setNoteSaved(false);
  }, [finished, lastRecord?.id]);
  const [draft, setDraft] = useState<MoveDraft | null>(readMoveDraft);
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
  const dailyGoal = moveGoalForDay(preferences, localDay);
  const effectivePreferences = useMemo(
    () => ({
      ...preferences,
      goal: dailyGoal,
      goals: undefined,
      targetMuscles: activeSession?.targetMuscles ?? preparedWeekly?.targetMuscles ?? preferences.targetMuscles,
    }),
    [preferences, dailyGoal, activeSession?.targetMuscles, preparedWeekly?.targetMuscles],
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
  const baseRoutine = useMemo(
    () => savedRoutine ?? routineForDuration(sessionDuration, routinePreferences, sessionIntensity, progressionContext),
    [savedRoutine, progressionContext, routinePreferences, sessionDuration, sessionIntensity],
  );
  const draftContext = useMemo(() => JSON.stringify([localDay, preferences, preparedWeekly?.id ?? null,
    sessionDuration, sessionIntensity, progressionContext, baseRoutine.id]),
    [localDay, preferences, preparedWeekly?.id, sessionDuration, sessionIntensity, progressionContext, baseRoutine.id]);
  const routine = useMemo(() => activeSession ? baseRoutine
    : applyMoveDraft(baseRoutine, routinePreferences, draftContext, draft),
    [activeSession, baseRoutine, routinePreferences, draftContext, draft]);
  const draftEdited = !activeSession && routine !== baseRoutine;
  const preview = useMemo(() => routineExercises(routine), [routine]);
  const doneToday = useMemo(
    () => Boolean(lastRecord && localDateKey(new Date(lastRecord.finishedAt)) === localDay),
    [lastRecord, localDay],
  );
  const currentStepIndex = Math.max(0, Math.min(savedRoutine ? activeSession?.step ?? 0 : 0, routine.steps.length - 1));
  const stepDefinition = routine.steps[currentStepIndex] ?? IDLE_MOVE_STEP;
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
    setDraft(readMoveDraft());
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

  // Each foreground visit gets a distinct token. A queued timeout or press from
  // before a rapid background/active pair must not run after recovery.
  const focused = useRef(false);
  const liveToken = useRef<symbol | null>(null);
  const [token, setToken] = useState<symbol | null>(null);
  const [clockError, setClockError] = useState(false);
  const observed = useRef<Observation | null>(null);
  const nextSave = useRef(0);
  const canControl = useCallback(() =>
    token !== null && token === liveToken.current && AppState.currentState === 'active', [token]);

  const stopClock = useCallback(() => {
    liveToken.current = null;
    setToken(null);
    try {
      pauseStoredMove(observed.current);
      observed.current = null;
    } catch {
      // Keep the observation for retry. Never advance from a failed write.
      setClockError(true);
    }
  }, []);

  const activateMove = useCallback(() => {
    if (!focused.current || liveToken.current || AppState.currentState !== 'active') return;
    try {
      pauseStoredMove(observed.current);
      observed.current = null;
      refreshMove();
      setClockError(false);
      liveToken.current = Symbol();
      setToken(liveToken.current);
    } catch {
      setClockError(true);
    }
  }, [refreshMove]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    const suspend = () => {
      if (!liveToken.current) return;
      const last = observed.current;
      const now = Date.now();
      // A delayed notification after JS was suspended cannot prove time spent away.
      if (last && now - last.at <= 1500) last.at = now;
      stopClock();
    };
    const state = AppState.addEventListener('change', value => {
      if (value === 'active') activateMove();
      else suspend();
    });
    // Android can lose window focus before it reports a background transition.
    const blur = AppState.addEventListener('blur', () => {
      if (observed.current) suspend();
    });
    const focus = AppState.addEventListener('focus', activateMove);
    activateMove();
    return () => {
      focused.current = false;
      state.remove();
      blur.remove();
      focus.remove();
      suspend();
    };
  }, [activateMove, stopClock]));

  useEffect(() => {
    if (!activeSession || activeSession.paused || !runtime) return;
    if (recoveryBlocked) return;
    if (!canControl()) return;
    const delayMs = nextMoveClockDelayMs(runtime.phaseStartedAt, runtime.phasePausedTotalMs, Date.now());
    const timer = setTimeout(() => {
      if (!canControl() || observed.current?.id !== activeSession.id) return;
      const now = Date.now();
      observed.current.at = now;
      if (now >= nextSave.current) {
        try {
          const checkpoint = { ...runtime, lastCheckpointAt: new Date(now).toISOString() };
          if (!saveMoveCheckpoint(activeSession, checkpoint)) throw new Error('Stale Move session');
          nextSave.current = now + PROGRESS_INTERVAL_MS;
        } catch {
          stopClock();
          setClockError(true);
          return;
        }
      }
      setClockMs(now);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [activeSession, runtime, recoveryBlocked, canControl, stopClock, clockMs]);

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

  const { updatePreferences, savedNotice } = useMovePreferenceEdits(setPreferences);

  // Only the first edit of a prepared workout starts from its weekly targets.
  // Further taps must read the last saved selection, even before the next render.
  const editedSlot = useRef<WeeklyMoveSlot | null>(null);
  function setTargetMuscles(next: MoveMuscleGroup[] | MoveMuscleGroup) {
    if (activeSession) return;
    const planned = preparedWeekly !== editedSlot.current ? preparedWeekly?.targetMuscles : undefined;
    const saved = updatePreferences(current => {
      const selected = planned ?? current.targetMuscles;
      const targets = Array.isArray(next) ? next
        : selected.includes(next) ? selected.filter(item => item !== next) : [...selected, next];
      return { ...current, targetMuscles: sanitizeTargetMuscles(targets) };
    });
    if (saved) {
      editedSlot.current = preparedWeekly;
      setPreparedWeekly(null);
    }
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
    editedSlot.current = null;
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
    updatePreferences(current => ({ ...current, weeklyTargetSessions: value }));
  }

  function setPreferredSessionMinutes(value: 30 | 45 | 60) {
    if (activeSession) return;
    updatePreferences(current => ({ ...current, preferredSessionMinutes: value }));
  }

  function setFocus(focus: MoveFocus) {
    updatePreferences(current => ({ ...current, focus }));
  }

  function setExperience(experience: MoveExperience) {
    updatePreferences(current => ({ ...current, experience }));
  }

  function setGoal(goal: MoveGoal) {
    if (!activeSession) updatePreferences(current => toggleMoveGoal(current, goal));
  }

  function setTrainingStyle(trainingStyle: MoveTrainingStyle) {
    updatePreferences(current => ({ ...current, trainingStyle }));
  }

  function setWeightKg(weightKg: number | null) {
    return updatePreferences(current => ({ ...current, weightKg }));
  }

  function setHeightCm(heightCm: number | null) {
    return updatePreferences(current => ({ ...current, heightCm }));
  }

  function setDumbbellsKg(dumbbellsKg: number | null) {
    return setEquipmentLoad('dumbbellsKg', dumbbellsKg);
  }

  function setKettlebellKg(kettlebellKg: number | null) {
    return setEquipmentLoad('kettlebellKg', kettlebellKg);
  }

  function setEquipmentLoad(field: MoveEquipmentLoadField, value: number | null) {
    if (activeSession) return false;
    return updatePreferences(current => ({
      ...current, equipment: { ...current.equipment, [field]: value },
    }));
  }

  function setBarbellSetup(barbellSetup: BarbellSetup) {
    if (activeSession) return;
    updatePreferences(current => ({ ...current, equipment: { ...current.equipment, barbellSetup } }));
  }

  function toggleEquipment(field: MoveEquipmentToggleField) {
    updatePreferences(current => ({
      ...current, equipment: { ...current.equipment, [field]: !current.equipment[field] },
    }));
  }

  function toggleLowImpactOnly() {
    updatePreferences(current => ({ ...current, lowImpactOnly: !current.lowImpactOnly }));
  }

  function toggleFloorAllowed() {
    updatePreferences(current => ({ ...current, floorAllowed: !current.floorAllowed }));
  }

  function toggleChairAvailable() {
    updatePreferences(current => ({ ...current, chairAvailable: !current.chairAvailable }));
  }

  function toggleAvoidArea(area: MoveAvoidArea) {
    updatePreferences(current => ({
      ...current,
      avoidAreas: current.avoidAreas.includes(area)
        ? current.avoidAreas.filter(item => item !== area) : [...current.avoidAreas, area],
    }));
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
      if (saveMoveCheckpoint(session, nextRuntime, starting)) {
        const at = Date.parse(nextRuntime.lastCheckpointAt ?? nextRuntime.phaseStartedAt);
        observed.current = session.paused ? null : { id: session.id, at };
        nextSave.current = at + PROGRESS_INTERVAL_MS;
        return true;
      }
      refreshMove();
      return false;
    } catch {
      Alert.alert('No se pudo guardar el entrenamiento', 'Se conserva el último estado guardado. Intenta nuevamente.');
      return false;
    }
  }

  function editPreview(id: string, remove = false) {
    if (!canControl() || activeSession || loadActiveMoveSession()) return;
    try {
      const raw = sqliteStateStore.readRaw(MOVE_DRAFT_KEY);
      const previous = raw === null ? null : JSON.parse(raw) as MoveDraft | null;
      const current = applyMoveDraft(baseRoutine, routinePreferences, draftContext, previous);
      const edit = remove ? { id, replacement: null } : nextMoveDraftEdit(current, routinePreferences, id);
      if (!edit || !editMoveRoutine(current, routinePreferences, edit)) {
        Alert.alert(remove ? 'No se puede quitar' : 'Sin otra variante',
          remove ? 'Conserva al menos dos ejercicios diferentes en la sesión.' : 'No hay otra variante compatible con tu equipo, nivel y restricciones.');
        return;
      }
      const edits = current !== baseRoutine && previous ? previous.edits : [];
      if (edits.length >= 500) { Alert.alert('Restablece la rutina para seguir editando'); return; }
      const next = { context: draftContext, edits: [...edits, edit] };
      const encoded = JSON.stringify(next);
      if (!sqliteStateStore.compareAndSwapRawBatch([{ key: MOVE_DRAFT_KEY, raw }], [{ key: MOVE_DRAFT_KEY, raw: encoded }])
        || sqliteStateStore.readRaw(MOVE_DRAFT_KEY) !== encoded) throw new Error();
      setDraft(next);
    } catch {
      Alert.alert('No se pudo guardar la rutina', 'Se conserva la última edición confirmada. Vuelve a abrir Move e intenta nuevamente.');
    }
  }

  function resetPreview() {
    if (!canControl() || activeSession || loadActiveMoveSession()) return;
    try {
      const raw = sqliteStateStore.readRaw(MOVE_DRAFT_KEY);
      if (!sqliteStateStore.compareAndSwapRawBatch([{ key: MOVE_DRAFT_KEY, raw }], [{ key: MOVE_DRAFT_KEY, raw: null }])
        || sqliteStateStore.readRaw(MOVE_DRAFT_KEY) !== null) throw new Error();
      setDraft(null);
    } catch {
      Alert.alert('No se pudo restablecer la rutina', 'Intenta nuevamente.');
    }
  }

  function startSession() {
    if (!canControl()) return;
    if (activeSession || loadActiveMoveSession()) return;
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
    // Start the exact preview, including persisted edits.
    const selectedRoutine = routine;
    if (selectedRoutine.unavailable) {
      Alert.alert('Faltan ejercicios', selectedRoutine.unavailable);
      return;
    }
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
    setDraft(null);
    try { sqliteStateStore.write(MOVE_DRAFT_KEY, null); } catch { /* The saved session remains authoritative. */ }
    setRuntime(nextRuntime);
    setFinished(false);
    setCelebratingSessionId(null);
    setFeedback(null);
    setFeedbackNote('');
    setNoteSaved(false);
    setExtraOpen(false);
    setClockMs(nowMs);
  }

  function finishSession(forceComplete = false) {
    if (!canControl()) return;
    if (!activeSession || recoveryBlocked) return;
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
    observed.current = null;
    setLastRecord(record);
    setActiveSession(null);
    setRuntime(null);
    setFinished(true);
    setCelebratingSessionId(record.endedEarly ? null : record.id);
    setDuration((previous) => Math.max(30, previous));
    setFeedback(null);
    setFeedbackNote('');
    setNoteSaved(false);
    setClockMs(nowMs);
  }

  function advanceToNextExercise() {
    if (!canControl()) return;
    if (!activeSession || activeSession.paused || !runtime || recoveryBlocked) return;
    if (currentStepIndex >= routine.steps.length - 1) { finishSession(true); return; }
    const nowMs = Date.now();
    const nextSession = { ...activeSession, step: currentStepIndex + 1 };
    const nextRuntime = resetPhase(runtime, 'exercise', nowMs);
    if (!persistCheckpoint(nextSession, nextRuntime)) return;
    setActiveSession(nextSession);
    setRuntime(nextRuntime);
    setClockMs(nowMs);
  }

  function completeCurrentExercise() {
    if (!canControl()) return;
    if (!activeSession || activeSession.paused || !runtime || recoveryBlocked || runtime.phase !== 'exercise') return;
    if (currentStepIndex >= routine.steps.length - 1) { finishSession(true); return; }
    if (stepDefinition.restAfterSec > 0) {
      const nowMs = Date.now();
      const nextRuntime = resetPhase(runtime, 'rest', nowMs);
      if (!persistCheckpoint(activeSession, nextRuntime)) return;
      setRuntime(nextRuntime);
      setClockMs(nowMs);
      return;
    }
    advanceToNextExercise();
  }

  useEffect(() => {
    if (!activeSession || !runtime || activeSession.paused || recoveryBlocked || phaseRemainingSeconds > 0) return;
    if (!canControl()) return;
    if (runtime.phase === 'exercise' && stepDefinition.mode === 'set') return;
    if (runtime.phase === 'rest') advanceToNextExercise(); else completeCurrentExercise();
  }, [activeSession, currentStepIndex, phaseRemainingSeconds, runtime, recoveryBlocked, canControl, stepDefinition.mode, stepDefinition.restAfterSec]);

  function togglePause() {
    if (!canControl()) return;
    if (!activeSession || !runtime || recoveryBlocked) return;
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
    setClockMs(nowMs);
  }

  function switchExercise() {
    if (!canControl()) return false;
    if (!runtime || !activeSession || activeSession.paused || recoveryBlocked || runtime.phase !== 'exercise' || stepDefinition.mode === 'amrap') return false;
    const nowMs = Date.now();
    const occupied = routine.steps.map((step, index) =>
      exerciseById(runtime.exerciseOverrides[String(index)], step.exercise).id);
    const alternative = alternateExercise(currentExercise, effectivePreferences, sessionIntensity, occupied, stepDefinition.mode === 'set');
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
    setClockMs(nowMs);
    return true;
  }

  function discardUnrecoverableSession() {
    if (!canControl()) return;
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
    clockReady: token !== null,
    clockError,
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
    dailyGoal,
    setTrainingStyle,
    setWeightKg,
    setHeightCm,
    setDumbbellsKg,
    setKettlebellKg,
    setEquipmentLoad,
    savedNotice,
    setBarbellSetup,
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
    draftEdited,
    editPreview,
    resetPreview,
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

