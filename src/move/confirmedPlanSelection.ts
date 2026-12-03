import type { WeeklyMoveSlot } from '@/src/brain/weeklyPlanner';

/** Preserve the original confirmed-plan display order and today's completed flag. */
export function nextConfirmedMoveSlot(
  moveSlots: ReadonlyArray<WeeklyMoveSlot>,
  todayKey: string,
  doneToday: boolean,
): WeeklyMoveSlot | undefined {
  return moveSlots.find((slot) => slot.date > todayKey || (slot.date === todayKey && !doneToday));
}

/** A weekly workout can be prepared early, but expired or completed slots cannot be reused. */
export function availableConfirmedMoveSlots(
  slots: ReadonlyArray<WeeklyMoveSlot>,
  todayKey: string,
  history: ReadonlyArray<{ endedEarly: boolean; scheduledMoveId?: string }>,
): WeeklyMoveSlot[] {
  const completed = new Set(history.filter(record => !record.endedEarly && record.scheduledMoveId).map(record => record.scheduledMoveId));
  return slots.filter(slot => slot.date >= todayKey && !completed.has(slot.id));
}

/** Require a fresh preview if the content of the prepared slot has changed. */
export function matchesPreparedMoveSlot(left: WeeklyMoveSlot, right: WeeklyMoveSlot): boolean {
  return left.id === right.id && left.date === right.date && left.start === right.start
    && left.end === right.end && left.durationMin === right.durationMin && left.intensity === right.intensity
    && left.muscles === right.muscles && left.explanation === right.explanation
    && JSON.stringify(left.targetMuscles ?? null) === JSON.stringify(right.targetMuscles ?? null)
    && JSON.stringify(left.sampleExercises) === JSON.stringify(right.sampleExercises);
}
