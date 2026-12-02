import type { BrainMoment } from '../entities/Planning';

export type LiveMomentPhase = 'off' | 'before' | 'commuting' | 'working' | 'after';

export const IMPORTANT_MOMENT_ICON = '📌';

export function timelineAfterFeaturedMoment(
  upcomingMoments: BrainMoment[],
  phase: LiveMomentPhase,
  hasActualExit: boolean,
) {
  const firstMomentIsFeatured = !hasActualExit
    && !['working', 'commuting', 'after'].includes(phase)
    && upcomingMoments.length > 0
    // The featured card alone isn't the user's agenda: keep scheduled Move
    // visible as an actionable row in «Lo que viene».
    && !upcomingMoments[0].plannedMoveId;

  return firstMomentIsFeatured
    ? upcomingMoments.slice(1)
    : upcomingMoments;
}

/** Dedupe representations, not unrelated appointments at the same time. */
export function uniqueDatedNowMoments(entries: readonly { item: BrainMoment; at: Date }[]) {
  const seen = new Set<string>();
  return entries.filter(({ item, at }) => {
    const source = item.plannedMoveId ? ['move', item.plannedMoveId]
      : item.agendaIdentity ? ['agenda', item.agendaIdentity]
      // The post-night carry and daily template can represent the same return home.
      : item.type === 'commute-back' ? ['generated', item.type]
      : ['generated', item.type, item.title, item.time];
    const key = JSON.stringify([at.getTime(), ...source]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
