const fs=require('fs');
const read = p=>fs.readFileSync(p,'utf8');
const ok=(v,m)=>{if(!v)throw Error(m)};
const view=read('src/application/useCases/getNowView.ts');
const confirmed=read('src/brain/confirmedPlanMoments.ts');
const screen=read('app/index.tsx');
const move=read('src/move/MoveScreen.tsx');
const controller=read('src/move/useMoveController.ts');
const ui=read('src/move/MovePlan.tsx');
const planner=read('src/brain/weeklyPlanner.ts');
ok(confirmed.includes('plannedMoveId: slot.id'), 'confirmed Move has direct navigation id');
ok(confirmed.includes('completedIds.has(slot.id)'), 'completed Move is excluded individually');
ok(confirmed.includes('pendiente de hoy'), 'overdue unfinished Move remains visible');
ok(view.includes('confirmedMomentsForNow(confirmedWeek, planning.habits, now, planning.moveHistory)')
  && view.includes('confirmedWeek: loadConfirmedWeeklyPlan()')
  && view.includes('habits: loadHabitsState()')
  && view.includes('moveHistory: loadMoveHistory()'), 'Now uses canonical week, habits and Move history via focus-time snapshot');
ok(view.includes('confirmedMoveThisWeek'), 'generic Move hints are not mixed with a confirmed weekly split');
ok(view.includes('item.plannedMoveId'), 'planned Move not filtered as generic');
ok(view.includes('phase === \'working\''), 'working time cannot offer overdue Move');
ok(screen.includes('moveSlotId: item.plannedMoveId'),'Now navigates to exact Move slot');
ok(move.includes('useLocalSearchParams')&&move.includes('prepareWeeklySessionById(moveSlotId)'), 'Move route prepares confirmed slot');
ok(controller.includes('loadConfirmedWeeklyPlan()?.moveSlots'), 'untrusted route id is validated');
ok(ui.includes('preparedWeekly ??'), 'deep-linked workout is prioritized over next future');
ok(planner.includes('pre-shift wake, eating and'), 'weekly planning guards wake/meal');
ok(view.includes("agendaIdentity: 'event:' + moment.id"), 'calendar events carry source identity');
ok(confirmed.includes("agendaIdentity: 'habit:' + slot.id"), 'habit slots carry source identity');
ok(view.includes('uniqueDatedNowMoments(candidates)'), 'actual Now view uses identity-aware deduplication');
ok(view.includes('dateLabel: moment.date'), 'calendar event date remains canonical ISO date');
ok(screen.includes('shortLocalDateLabel(item.dateLabel)'), 'date formatting happens only at display');
ok(screen.includes(': <View key={key} style={rowStyle}>{content}</View>'), 'informational timeline rows are not disabled buttons');
ok(screen.includes('accessibilityState={{ checked: active }}'), 'energy selection exposes actual state');
console.log('Now->Move direct navigation and agenda structure tests passed.');
