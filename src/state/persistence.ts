import {
  loadDayState as loadDayStateUseCase,
  loadUserProfile as loadUserProfileUseCase,
  saveDayState as saveDayStateUseCase,
  saveUserProfile as saveUserProfileUseCase,
} from '@/src/application/useCases/coreState';
import { sqliteStateStore } from '@/src/data/local/sqlite/SQLiteStateStore';
import {
  hasPreparedNextWeek as preparedNextWeekWindow, loadCurrentWeek, loadPreviousWeek,
  loadWeekForDate, loadWeekForOffset, saveCurrentWeek, saveWeekForOffset,
} from '@/src/state/weekScheduleWindow';
import { DAY_STATE_KEY, sqliteDayStateRepository } from '@/src/data/repositories/SQLiteDayStateRepository';
import { sqliteUserProfileRepository } from '@/src/data/repositories/SQLiteUserProfileRepository';
import {
  defaultDayState,
  defaultUserProfile,
  defaultWeekState,
} from '@/src/domain/defaults';
import type { MoveRuntime } from '@/src/move/runtime';
import type { MoveMuscleGroup } from '@/src/move/muscles';
import { sanitizeTargetMuscles } from '@/src/move/muscles';
import type { DaySettings as DomainDaySettings, DayState } from '@/src/domain/entities/DailyState';
import type { Shift, WeekSchedule, WeekShift } from '@/src/domain/entities/Shift';
import type { UserProfile as DomainUserProfile } from '@/src/domain/entities/UserProfile';
import {
  correctFoodEntryTime,
  type FoodDayRecord,
  type FoodEntry,
} from '@/src/food/history';
import {
  DEFAULT_FOOD_PREFERENCES,
  sanitizeFoodPantry,
  sanitizeFoodPreferences,
  sanitizeFoodShopping,
  type FoodPantryItem,
  type FoodPreferences,
  type FoodShoppingItem,
} from '@/src/food/pantry';
import {
  sanitizeFoodPrepared,
  consumePreparedMeal,
  type FoodPreparedMeal,
} from '@/src/food/prep';
import {
  DEFAULT_MOVE_PREFERENCES,
  sanitizeMovePreferences,
  type MoveIntensity,
  type MovePreferences,
  type MoveResolvedTrainingStyle,
} from '@/src/move/adaptation';
import { sanitizeExcludedExerciseIds } from '@/src/move/exerciseCatalog';
import {
  localDateKey,
  nextWorkingShift as nextWorkingShiftDomain,
  shiftContextForDate as shiftContextForDateDomain,
  shiftForDate as shiftForDateDomain,
  type ShiftContext,
  type UpcomingShift,
} from '@/src/domain/services/shiftSchedule';

const MOVE_HISTORY_KEY = 'move-history';
const MOVE_ACTIVE_KEY = 'move-active-session';
const MOVE_RUNTIME_KEY = 'move-runtime-v1';
const MOVE_PREFERENCES_KEY = 'move-preferences';
const FOOD_HISTORY_KEY = 'food-history';
const FOOD_PANTRY_KEY = 'food-pantry';
const FOOD_PREFERENCES_KEY = 'food-preferences';
const FOOD_SHOPPING_KEY = 'food-shopping';
const FOOD_PREPARED_KEY = 'food-prepared';

// Compatibility aliases for existing screens. New code should import these
// concepts from src/domain rather than from this persistence facade.
export type DaySettings = DomainDaySettings;
export type PersistedDayState = DayState;
export type PersistedWeekShift = WeekShift;
export type PersistedWeekState = WeekSchedule;
export type UserProfile = DomainUserProfile;
export type { ShiftContext, UpcomingShift };

export { defaultDayState, defaultUserProfile, defaultWeekState, localDateKey };

export type MoveSessionRecord = {
  id: string;
  startedAt: string;
  finishedAt: string;
  plannedMinutes: number;
  actualSeconds?: number;
  completedSteps: number;
  totalSteps: number;
  endedEarly: boolean;
  feedback: string | null;
  feedbackSkipped?: boolean;
  intensity?: MoveIntensity;
  exerciseIds?: string[];
  trainingStyle?: MoveResolvedTrainingStyle;
  targetMuscles?: MoveMuscleGroup[];
  scheduledMoveId?: string;
};

export type ActiveMoveSession = {
  id: string;
  startedAt: string;
  plannedMinutes: number;
  step: number;
  totalSteps: number;
  paused: boolean;
  pausedAt: string | null;
  pausedTotalMs: number;
  intensity?: MoveIntensity;
  trainingStyle?: MoveResolvedTrainingStyle;
  targetMuscles?: MoveMuscleGroup[];
  scheduledMoveId?: string;
};

export type { FoodDayRecord, FoodEntry } from '@/src/food/history';
export type { FoodPantryItem, FoodPreferences, FoodShoppingItem } from '@/src/food/pantry';
export type { FoodPreparedMeal } from '@/src/food/prep';

function isMoveIntensity(value: unknown): value is MoveIntensity {
  return value === 'recuperacion' || value === 'suave' || value === 'moderada' || value === 'alta';
}

function isResolvedTrainingStyle(value: unknown): value is MoveResolvedTrainingStyle {
  return value === 'intervalos' || value === 'series' || value === 'amrap';
}

export function loadDayState(): PersistedDayState {
  return loadDayStateUseCase(sqliteDayStateRepository);
}

export function saveDayState(state: PersistedDayState) {
  saveDayStateUseCase(sqliteDayStateRepository, state);
}

export function loadWeekState(): PersistedWeekState {
  return loadCurrentWeek();
}
export function saveWeekState(state: PersistedWeekState) {
  saveCurrentWeek(state);
}
export function loadWeekStateForOffset(offset: 0 | 1): PersistedWeekState {
  return loadWeekForOffset(offset);
}
export function saveWeekStateForOffset(offset: 0 | 1, state: PersistedWeekState) {
  saveWeekForOffset(offset, state);
}
export function loadWeekStateForDate(date: Date): PersistedWeekState {
  return loadWeekForDate(date);
}
export function loadPreviousWeekState(): PersistedWeekState | null {
  return loadPreviousWeek();
}
export function hasPreparedNextWeek(): boolean {
  return preparedNextWeekWindow();
}

export function loadUserProfile(): UserProfile {
  return loadUserProfileUseCase(sqliteUserProfileRepository);
}

export function saveUserProfile(profile: UserProfile) {
  saveUserProfileUseCase(sqliteUserProfileRepository, profile);
}

export function loadMoveHistory(): MoveSessionRecord[] {
  const parsed = sqliteStateStore.read<MoveSessionRecord[]>(MOVE_HISTORY_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveMoveSession(record: MoveSessionRecord) {
  const history = loadMoveHistory().filter((item) => item.id !== record.id);
  sqliteStateStore.write(MOVE_HISTORY_KEY, [record, ...history].slice(0, 30));
}

function normalizeMovePreferences(value: unknown): MovePreferences {
  const sanitized = value ? sanitizeMovePreferences(value) : DEFAULT_MOVE_PREFERENCES;
  return {
    ...sanitized,
    excludedExerciseIds: sanitizeExcludedExerciseIds(sanitized.excludedExerciseIds),
  };
}

export function loadMovePreferences(): MovePreferences {
  return normalizeMovePreferences(sqliteStateStore.read<unknown>(MOVE_PREFERENCES_KEY));
}

export function saveMovePreferences(preferences: MovePreferences) {
  sqliteStateStore.write(MOVE_PREFERENCES_KEY, normalizeMovePreferences(preferences));
}

// Commit only the field(s) the user changed. An input blur and a chip tap can
// arrive before React renders the previous edit, or after another screen saved.
export function editMovePreferences(edit: (current: MovePreferences) => MovePreferences) {
  const key = MOVE_PREFERENCES_KEY;
  const raw = sqliteStateStore.readRaw(key);
  const current = normalizeMovePreferences(raw === null ? DEFAULT_MOVE_PREFERENCES : JSON.parse(raw));
  const next = normalizeMovePreferences(edit(current));
  const encoded = JSON.stringify(next);
  // Even a no-op can race another editor. Check the latest row without rewriting it.
  const unchanged = encoded === raw;
  const applied = unchanged || sqliteStateStore.compareAndSwapRawBatch([{ key, raw }], [{ key, raw: encoded }]);
  const saved = sqliteStateStore.readRaw(key);
  if (!applied || saved !== encoded) {
    return { status: 'conflict' as const, preferences: normalizeMovePreferences(saved === null ? null : JSON.parse(saved)) };
  }
  return unchanged
    ? { status: 'unchanged' as const, preferences: next }
    : { status: 'saved' as const, preferences: next };
}

// Brain: energía + objetivo Move se confirman o deshacen juntos; no hay
// estado duplicado, se guardan los mismos dos registros canónicos.
export function saveAssistantEnergyMove(dayState: PersistedDayState, preferences: MovePreferences) {
  sqliteStateStore.writeBatch([
    { key: DAY_STATE_KEY, value: dayState },
    { key: MOVE_PREFERENCES_KEY, value: normalizeMovePreferences(preferences) },
  ]);
}

export function loadActiveMoveSession(): ActiveMoveSession | null {
  const parsed = sqliteStateStore.read<Partial<ActiveMoveSession>>(MOVE_ACTIVE_KEY);
  if (!parsed?.id || !parsed.startedAt || typeof parsed.plannedMinutes !== 'number') return null;
  return {
    id: parsed.id,
    startedAt: parsed.startedAt,
    plannedMinutes: parsed.plannedMinutes,
    step: typeof parsed.step === 'number' ? parsed.step : 0,
    totalSteps: typeof parsed.totalSteps === 'number' ? parsed.totalSteps : 1,
    paused: Boolean(parsed.paused),
    pausedAt: typeof parsed.pausedAt === 'string' ? parsed.pausedAt : null,
    pausedTotalMs: typeof parsed.pausedTotalMs === 'number' ? parsed.pausedTotalMs : 0,
    intensity: isMoveIntensity(parsed.intensity) ? parsed.intensity : undefined,
    trainingStyle: isResolvedTrainingStyle(parsed.trainingStyle) ? parsed.trainingStyle : undefined,
    targetMuscles: Array.isArray(parsed.targetMuscles) ? sanitizeTargetMuscles(parsed.targetMuscles) : undefined,
    scheduledMoveId: typeof parsed.scheduledMoveId === 'string' ? parsed.scheduledMoveId : undefined,
  };
}

export function saveActiveMoveSession(session: ActiveMoveSession) {
  sqliteStateStore.write(MOVE_ACTIVE_KEY, session);
}

/** Persist the active session and its phase together, never a mixed checkpoint. */
export function saveMoveCheckpoint(session: ActiveMoveSession, runtime: MoveRuntime, starting = false): boolean {
  if (runtime.sessionId !== session.id) return false;
  const current = loadActiveMoveSession();
  if (starting ? Boolean(current) : current?.id !== session.id) return false;
  if (loadMoveHistory().some(record => record.id === session.id)) return false;
  sqliteStateStore.writeBatch([
    { key: MOVE_ACTIVE_KEY, value: session },
    { key: MOVE_RUNTIME_KEY, value: runtime },
  ]);
  return true;
}

/** Finalization must either record the workout and clear both checkpoints or do neither. */
export function finishMoveCheckpoint(record: MoveSessionRecord): boolean {
  if (loadActiveMoveSession()?.id !== record.id) return false;
  const history = loadMoveHistory();
  if (history.some(item => item.id === record.id)) return false;
  sqliteStateStore.writeBatch([
    { key: MOVE_HISTORY_KEY, value: [record, ...history].slice(0, 30) },
    { key: MOVE_ACTIVE_KEY, value: null },
    { key: MOVE_RUNTIME_KEY, value: null },
  ]);
  return true;
}

/** Explicitly abandon an unrecoverable legacy session without inventing a workout record. */
export function discardMoveCheckpoint(sessionId: string): boolean {
  if (loadActiveMoveSession()?.id !== sessionId) return false;
  sqliteStateStore.writeBatch([
    { key: MOVE_ACTIVE_KEY, value: null },
    { key: MOVE_RUNTIME_KEY, value: null },
  ]);
  return true;
}

export function clearActiveMoveSession() {
  sqliteStateStore.delete(MOVE_ACTIVE_KEY);
}

export function moveSessionDoneToday(date = new Date()) {
  const key = localDateKey(date);
  return loadMoveHistory().some((item) => localDateKey(new Date(item.finishedAt)) === key);
}

export function loadFoodPantry(): FoodPantryItem[] {
  return sanitizeFoodPantry(sqliteStateStore.read<unknown>(FOOD_PANTRY_KEY));
}

export function saveFoodPantry(items: FoodPantryItem[]) {
  const sanitized = sanitizeFoodPantry(items);
  sqliteStateStore.write(FOOD_PANTRY_KEY, sanitized);
  return sanitized;
}

export function loadFoodPreferences(): FoodPreferences {
  const parsed = sqliteStateStore.read<unknown>(FOOD_PREFERENCES_KEY);
  return parsed ? sanitizeFoodPreferences(parsed) : DEFAULT_FOOD_PREFERENCES;
}

export function saveFoodPreferences(preferences: FoodPreferences) {
  const sanitized = sanitizeFoodPreferences(preferences);
  sqliteStateStore.write(FOOD_PREFERENCES_KEY, sanitized);
  return sanitized;
}

export function loadFoodShopping(): FoodShoppingItem[] {
  return sanitizeFoodShopping(sqliteStateStore.read<unknown>(FOOD_SHOPPING_KEY));
}

export function saveFoodShopping(items: FoodShoppingItem[]) {
  const sanitized = sanitizeFoodShopping(items);
  sqliteStateStore.write(FOOD_SHOPPING_KEY, sanitized);
  return sanitized;
}

export function loadFoodPrepared(): FoodPreparedMeal[] {
  return sanitizeFoodPrepared(sqliteStateStore.read<unknown>(FOOD_PREPARED_KEY));
}

export function saveFoodPrepared(items: FoodPreparedMeal[]) {
  const sanitized = sanitizeFoodPrepared(items);
  sqliteStateStore.write(FOOD_PREPARED_KEY, sanitized);
  return sanitized;
}

/** Record consumption and decrement its stock together, using the current stored preparation. */
export function recordPreparedPortion(id: string, now = new Date()): { consumed: boolean; prepared: FoodPreparedMeal[] } {
  const current = loadFoodPrepared();
  const result = consumePreparedMeal(current, id);
  if (!result.consumed) return { consumed: false, prepared: current };
  const key = localDateKey(now);
  const history = loadFoodHistory();
  const day = history.find(item => item.date === key) ?? { date: key, entries: [] };
  const entry: FoodEntry = {
    id: `${now.getTime()}-prepared-${id}-${result.consumed.portionsRemaining}`,
    at: now.toISOString(),
    title: result.consumed.title,
    kind: 'meal',
    source: 'prepared',
  };
  const updated = { ...day, entries: [...day.entries, entry].sort((a,b) => a.at.localeCompare(b.at)) };
  const nextHistory = [updated, ...history.filter(item => item.date !== key)]
    .sort((a,b) => b.date.localeCompare(a.date)).slice(0,14);
  sqliteStateStore.writeBatch([
    { key: FOOD_PREPARED_KEY, value: result.items },
    { key: FOOD_HISTORY_KEY, value: nextHistory },
  ]);
  return { consumed: true, prepared: result.items };
}

export function loadFoodHistory(): FoodDayRecord[] {
  const parsed = sqliteStateStore.read<FoodDayRecord[]>(FOOD_HISTORY_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export function loadFoodDay(date = new Date()): FoodDayRecord {
  const key = localDateKey(date);
  const existing = loadFoodHistory().find((item) => item.date === key);
  return existing ?? { date: key, entries: [] };
}

export function saveFoodEntry(entry: FoodEntry, date = new Date()): FoodDayRecord {
  const key = localDateKey(date);
  const history = loadFoodHistory();
  const current = history.find((item) => item.date === key) ?? { date: key, entries: [] };
  const updated: FoodDayRecord = {
    ...current,
    entries: [...current.entries.filter((item) => item.id !== entry.id), entry]
      .sort((a, b) => a.at.localeCompare(b.at)),
  };
  const next = [updated, ...history.filter((item) => item.date !== key)]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 14);
  sqliteStateStore.write(FOOD_HISTORY_KEY, next);
  return updated;
}

export function updateFoodEntryTime(entryId: string, time: string, dateKey: string): FoodDayRecord {
  const history = loadFoodHistory();
  const current = history.find((item) => item.date === dateKey) ?? { date: dateKey, entries: [] };
  const entries = correctFoodEntryTime(current.entries, entryId, time, dateKey);
  if (!entries) return current;

  const updated: FoodDayRecord = {
    ...current,
    entries,
  };
  const next = [updated, ...history.filter((item) => item.date !== dateKey)]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 14);
  sqliteStateStore.write(FOOD_HISTORY_KEY, next);
  return updated;
}

export function removeFoodEntry(entryId: string, date = new Date()): FoodDayRecord {
  const key = localDateKey(date);
  const history = loadFoodHistory();
  const current = history.find((item) => item.date === key) ?? { date: key, entries: [] };
  if (!current.entries.some(item => item.id === entryId)) return current;
  const updated: FoodDayRecord = {
    ...current,
    entries: current.entries.filter((item) => item.id !== entryId),
  };
  sqliteStateStore.write(
    FOOD_HISTORY_KEY,
    [updated, ...history.filter((item) => item.date !== key)].sort((a,b) => b.date.localeCompare(a.date)).slice(0, 14),
  );
  return updated;
}

export function shiftContextForDate(week: PersistedWeekState, date = new Date()): ShiftContext {
  return shiftContextForDateDomain(week, date);
}

export function shiftForDate(week: PersistedWeekState, date = new Date()): Shift {
  return shiftForDateDomain(week, date);
}

export function nextWorkingShift(week: PersistedWeekState, fromDate = new Date()): UpcomingShift | null {
  return nextWorkingShiftDomain(week, fromDate);
}

export function clearActualExit() {
  const state = loadDayState();
  saveDayState({
    ...state,
    actualExit: null,
    actualExitAt: null,
    actualExitShiftKey: null,
    actualExitReplanConfirmed: false,
  });
}
