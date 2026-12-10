const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const controller = read('src/presentation/now/useNowController.ts');
const view = read('src/application/useCases/getNowView.ts');
const moments = read('src/brain/confirmedPlanMoments.ts');
assert.ok(controller.includes('useState(loadNowPlanningState)'), 'initial canonical planning snapshot at mount');
const refresh = controller.slice(controller.indexOf('const refreshNow ='), controller.indexOf('useFocusedCalendarRefresh(refreshNow, setClockNow)'));
assert.ok(refresh.includes('setPlanningState(loadNowPlanningState())'), 'focus and pull-to-refresh reload canonical snapshot');
const calendarRefresh = read('src/presentation/layout/useFocusedCalendarRefresh.ts');
assert.ok(controller.includes('useFocusedCalendarRefresh(refreshNow, setClockNow)'), 'Now reloads complete snapshot on calendar change');
assert.ok(calendarRefresh.includes('useFocusEffect(') && calendarRefresh.includes('reload();'), 'screen-focus refresh retained');
assert.ok(calendarRefresh.includes('if (signature(now) !== observed) reload();') && calendarRefresh.includes('else tick?.(now);') && calendarRefresh.includes('30_000'), '30-second clock tick without reloading unchanged dates');
assert.ok(calendarRefresh.includes('getTimezoneOffset()') && calendarRefresh.includes("if (state === 'active') reload();"), 'resume and timezone-offset changes reload data');
assert.ok(calendarRefresh.includes('clearInterval(timer)') && calendarRefresh.includes('subscription.remove()'), 'blur stops timer and subscription');
for (const screen of ['src/presentation/rest/useRestController.ts','app/food.tsx','app/habits.tsx','app/garden.tsx']) {
  assert.ok(read(screen).includes('useFocusedCalendarRefresh('), screen + ' shares calendar lifecycle');
}
const food = read('app/food.tsx');
assert.ok(food.includes('setEditingEntry({ entry, date: foodDay.date })') && food.includes('updateFoodEntryTime(editingEntry.entry.id, time, editingEntry.date)'), 'food edit uses original date');
assert.ok(food.includes('removeEntry(entry.id, foodDay.date)') && food.includes('removeFoodEntry(id, date)'), 'food deletion keeps selected date');
assert.ok(food.includes('shiftContextForDate(weekState, clockNow, 240, previousWeek)'), 'Food uses actual previous Sunday roster');
assert.ok(read('app/habits.tsx').includes('dateFromKey(today.date)'), 'habit undo uses displayed completion date');
assert.ok(controller.includes('moveDoneFromHistoryOnDate(planningState.moveHistory, clockNow)'), 'Move done-today derives from cached history using current local date');
assert.ok(controller.includes('planningState,') && controller.includes('[clockNow, dayState, planningState, previousWeekState, weekState]'), 'time-based view recalculation uses snapshot');
assert.doesNotMatch(controller, /moveSessionDoneToday\(/, 'Now does not duplicate Move history SQLite read');
const getBody = view.slice(view.indexOf('export function getNowView('));
assert.ok(getBody.includes('planningState ?? loadNowPlanningState()'), 'existing no-snapshot callers retain live canonical reads');
assert.ok(getBody.includes('const confirmedWeek = planning.confirmedWeek'), 'plan comes from selected snapshot');
assert.ok(getBody.includes('confirmedMomentsForNow(confirmedWeek, planning.habits, now, planning.moveHistory)'), 'dynamic event selection uses provided habits and Move history');
for (const readMethod of ['loadConfirmedWeeklyPlan(', 'loadHabitsState(', 'loadMoveHistory(']) {
  assert.ok(!getBody.includes(readMethod), 'clock tick must not directly read SQLite: ' + readMethod);
}
const loader = view.slice(view.indexOf('export function loadNowPlanningState('), view.indexOf('export type GetNowViewInput = '));
for (const readMethod of ['confirmedWeek: loadConfirmedWeeklyPlan()', 'habits: loadHabitsState()', 'moveHistory: loadMoveHistory()']) {
  assert.ok(loader.includes(readMethod), 'canonical loader must use '+readMethod);
}
for (const marker of ['const regularContext = shiftContextForDate(', "const phase = hasActualExit ? 'after' : phaseForShift(", 'const workProgress = phase ===', 'const confirmedForNow = confirmedMomentsForNow(', 'at.getTime() >= now.getTime()', 'const inPostNightRecovery = Boolean(']) {
  assert.ok(getBody.includes(marker), 'time/overnight re-evaluation retained: '+marker);
}
assert.ok(moments.includes('if (localHabitDateKey(monday) !== plan.weekStart) return []'), 'expired weekly plans remain hidden by time');
console.log('Now planning snapshot, no-SQLite clock tick and overnight structure checks passed.');

assert.doesNotMatch(controller,/saveDayState\(dayState\)/,'refresh does not persist a read-only snapshot');
assert.ok(controller.includes('validActualExitInstant(latest.shiftContext, result.recordedAt, now)'), 'reject invalid corrected exit');
assert.ok(controller.includes('state.actualExitAt !== expectedAt') && controller.includes('latest.shiftContext.endAt !== expectedEnd'), 'stale editor cannot overwrite a newer departure or changed shift');
assert.ok(view.includes('recordedExitForShift(dayState, shiftContext, now)'), 'Now checks actual recorded instant');
assert.ok(view.includes('const endAt = recordedExit ??'), 'arrival uses actual exit instead of planned end');
assert.ok(read('src/application/useCases/getRestView.ts').includes('recordedExitForShift(dayState, candidate, now)'), 'Rest shares the same exit validation');
assert.ok(read('app/index.tsx').includes('correctActualExitTime(time, exitEditor.key, exitEditor.at, exitEditor.end)'), 'editor carries original shift identity');
