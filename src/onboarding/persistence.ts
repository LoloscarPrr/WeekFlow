import { sqliteStateStore } from '@/src/data/local/sqlite/SQLiteStateStore';
import { USER_PROFILE_KEY } from '@/src/data/repositories/SQLiteUserProfileRepository';
import { loadHabitsState } from '@/src/habits/persistence';
import {
  cleanOnboardingName,
  completedOnboardingState,
  EMPTY_ONBOARDING_STATE,
  hasMeaningfulPriorUse,
  sanitizeOnboardingState,
  type OnboardingNextStep,
  type OnboardingState,
} from '@/src/onboarding/core';
import {
  loadFoodHistory,
  loadMoveHistory,
  loadUserProfile,
  loadWeekState,
} from '@/src/state/persistence';

const ONBOARDING_STATE_KEY = 'onboarding-state';

function priorUseSnapshot() {
  return {
    profile: loadUserProfile(),
    week: loadWeekState(),
    moveHistoryCount: loadMoveHistory().length,
    foodHistoryCount: loadFoodHistory().length,
    habitCount: loadHabitsState().habits.length,
  };
}

export function loadOnboardingState(): OnboardingState {
  const persisted = sanitizeOnboardingState(sqliteStateStore.read<unknown>(ONBOARDING_STATE_KEY));
  if (persisted) return persisted;

  if (hasMeaningfulPriorUse(priorUseSnapshot())) {
    const migrated = completedOnboardingState('legacy', null);
    sqliteStateStore.write(ONBOARDING_STATE_KEY, migrated);
    return migrated;
  }

  return EMPTY_ONBOARDING_STATE;
}

export function shouldShowOnboarding() {
  return !loadOnboardingState().completed;
}

/** Complete setup and preserve the existing profile in a single transaction.
 * An empty optional name leaves the profile unchanged.
 */
export function completeOnboarding(nextStep: OnboardingNextStep, value = '', now = new Date()) {
  const existing = sanitizeOnboardingState(sqliteStateStore.read<unknown>(ONBOARDING_STATE_KEY));
  if (existing?.completed) return existing;
  const completed = completedOnboardingState('fresh', nextStep, now);
  const name = cleanOnboardingName(value);
  const current = loadUserProfile();
  sqliteStateStore.writeBatch([
    ...(name && name !== current.name ? [{ key: USER_PROFILE_KEY, value: { ...current, name } }] : []),
    { key: ONBOARDING_STATE_KEY, value: completed },
  ]);
  return completed;
}
