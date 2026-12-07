const fs = require('fs');
const path = require('path');

function read(relativePath) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const controller = read('src/presentation/week/useWeekController.ts');
const weekScreen = read('app/week.tsx');
const updateWeek = read('src/application/useCases/updateWeekSchedule.ts');

assert(controller.includes('completeWeekRitual'), 'Week controller must reuse completeWeekRitual');
assert(controller.includes('const completeRitual = useCallback'), 'Week controller must expose a ritual completion action');
assert(controller.includes('new Date().toISOString()'), 'Ritual completion must persist a current ISO timestamp');
assert(controller.includes('saveWeekState(next)'), 'Ritual completion must persist the completed week');
assert(controller.includes('refreshScheduledReminders()'), 'Ritual completion must refresh live reminders');
assert(controller.includes('completeRitual,'), 'Controller return value must expose completeRitual');

assert(updateWeek.includes('organizedAt: null'), 'Manual week changes must still reopen the week');
assert(updateWeek.includes('export function completeWeekRitual'), 'Canonical ritual use case must remain available');

assert(weekScreen.includes("week.organizedAt ? 'HORARIO REVISADO' : 'REVISAR HORARIO'"), 'Week screen must render compact open/done ritual states');
assert(!weekScreen.includes('Listo. Tu semana ya está organizada.'), 'Week screen must not repeat the completion state in two titles');
assert(weekScreen.includes('Marcar horario revisado'), 'Open week must expose exactly one clear completion action');
assert(weekScreen.includes('if (completeRitual()) setCelebratingWeek(selectedMonday);'), 'Completion button must persist the ritual through the controller before requesting animation');
assert(!weekScreen.includes('styles.ritualSummary'), 'No duplicate summary inside the ritual card');
assert(weekScreen.includes('summary.workDays'), 'Week summary must retain actual work-day data');
assert(weekScreen.includes('summary.freeDays'), 'Week summary must retain actual free-day data');
assert(weekScreen.includes('summary.total'), 'Week summary must retain actual scheduled time');
assert(weekScreen.indexOf('<ImportantEventCard') < weekScreen.indexOf('REVISAR HORARIO'), 'Ritual closure must remain after the compact important-event control');
assert(!weekScreen.includes('Importar horario'), 'Legacy schedule import entry must stay hidden until Brain smart import returns');
assert(!weekScreen.includes("router.push('/import')"), 'Semana must not route users into the frozen legacy import flow');

assert(weekScreen.includes('Horario pendiente de preparar'), 'Unprepared next week is not presented as seven free days');
assert(weekScreen.includes("'Sin definir' : shiftSummaryLabel(shift)"), 'Unprepared day labels must not pretend to be confirmed free days');
assert(weekScreen.includes('¿Toda la semana libre?'), 'Explicit confirmation is required before marking the entire unprepared week free');
assert(weekScreen.includes('if (selectedWeek !== offset)'), 'Selected tab must not close editor or restart animation');
assert(controller.includes("value === shift[target.field]"), 'No-op time selection must not save');
assert(controller.includes("value === shift[target.field === 'start' ? 'end' : 'start']"), 'Identical start/end rejected before save');
assert(controller.includes('if (mondayKey(new Date()) !== visibleMonday) { refreshWeek(); return false; }'), 'Ritual rejects stale calendar week');
const planner = read('src/components/WeeklyPlannerPreview.tsx');
assert(planner.includes('disabled={!canPreview}'), 'Proposal unavailable before next roster is prepared');
assert(planner.includes('confirmed && !reviewRequired'), 'Stale confirmation cannot appear as active');
assert(planner.includes('Planificar actividades') && planner.includes('Confirmar actividades'), 'Activity proposal distinguished from roster review');
assert(weekScreen.includes('key={JSON.stringify([selectedMonday, week.shifts, currentWeek.shifts, currentWeek.importantMoments, week.organizedAt])}'), 'Changing the roster or important events invalidates the old proposal component');
const events = read('src/components/ImportantEventCard.tsx');
assert(events.includes("Alert.alert('¿Eliminar este evento?'"), 'Destructive event action requires confirmation');
assert(events.includes('setWhen(defaultImportantEventWhen())'), 'New event begins with a fresh date/time');
console.log('week ritual flow regression: PASS');

assert(weekScreen.includes('const rosterPending = !hasKnownWorkRoster(week)'), 'both current and next blank rosters are pending');
assert(planner.includes('hasKnownWorkRoster(loadWeekStateForOffset(selectedWeek))'), 'proposal checks roster readiness');
const nowView = read('src/application/useCases/getNowView.ts');
assert(nowView.includes('rosterPending ? [] : datedPlanMoments'), 'blank roster does not generate a day-off routine');
assert(nowView.includes('rosterPending ? upcomingMoments : timelineAfterFeaturedMoment'), 'explicit events remain visible when roster is pending');
const brainPersistence = read('src/brain/weeklyPlanPersistence.ts');
assert(brainPersistence.includes('!hasKnownWorkRoster(loadWeekStateForOffset(targetOffset))'), 'confirmation gate also protects non-UI callers');
