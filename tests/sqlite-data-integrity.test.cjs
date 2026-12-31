const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(path, requireModule) {
  const source = fs.readFileSync(path, 'utf8');
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText, { exports: mod.exports, module: mod, require: requireModule, Date });
  return mod.exports;
}
const migrations = load('src/data/migrations/databaseSchema.ts', () => { throw Error('unexpected import'); });
let rows = new Map();
let version = 0;
let failMigration = false;
let failWrite = false;
let failKey = null;
let opens = 0;
let migrationsExecuted = 0;
const db = {
  getFirstSync(sql, key) {
    if (sql === 'PRAGMA user_version;') return { user_version: version };
    assert.match(sql, /WHERE key = \?/);
    return rows.has(key) ? { value: rows.get(key) } : null;
  },
  getAllSync(sql) {
    assert.equal(sql, 'SELECT value FROM weekflow_state;');
    return [...rows.values()].map(value => ({ value }));
  },
  execSync(sql) {
    if (sql.startsWith('PRAGMA user_version =')) {
      if (failMigration) throw Error('simulated migration failure');
      version = Number(sql.match(/= (\d+)/)[1]);
    } else {
      assert.match(sql, /CREATE TABLE IF NOT EXISTS weekflow_state/);
      migrationsExecuted++;
    }
  },
  runSync(sql, key, value) {
    if ((failWrite && key === 'second') || key === failKey) throw Error('simulated write failure');
    if (sql.startsWith('DELETE')) rows.delete(key);
    else rows.set(key, value);
  },
  withTransactionSync(callback) {
    const previous = new Map(rows), oldVersion = version;
    try { callback(); } catch (error) { rows = previous; version = oldVersion; throw error; }
  },
};
const { SQLiteStateStore } = load('src/data/local/sqlite/SQLiteStateStore.ts', name => {
  if (name === 'expo-sqlite') return { openDatabaseSync: () => { opens++; return db; } };
  if (name.endsWith('databaseSchema')) return migrations;
  throw Error('unexpected import ' + name);
});
assert.equal(opens, 0, 'module import must not open SQLite before recovery UI');
const store = new SQLiteStateStore();
assert.equal(store.verifyIntegrity(), true);
assert.equal(version, 1);
assert.equal(store.read('absent'), null);
store.write('first', { keep: true });
store.write('second', [1,2]);
assert.equal(store.read('first').keep, true);
rows.set('second', '{invalid');
assert.equal(store.verifyIntegrity(), false);
assert.throws(() => store.read('second'), { name: 'LocalDataIntegrityError' });
assert.throws(() => store.write('second', []), { name: 'LocalDataIntegrityError' });
assert.throws(() => store.delete('second'), { name: 'LocalDataIntegrityError' });
assert.throws(() => store.writeBatch([{key:'first',value:0},{key:'second',value:[]}]), { name: 'LocalDataIntegrityError' });
assert.equal(rows.get('second'), '{invalid');
assert.equal(rows.get('first'), '{"keep":true}');
rows.set('second', '');
assert.equal(store.verifyIntegrity(), false);
assert.throws(() => store.write('second', []), { name: 'LocalDataIntegrityError' });
rows.set('second', '[1,2]');
assert.equal(store.verifyIntegrity(), true);
assert.throws(() => store.write('first', undefined), { name: 'LocalDataIntegrityError' });
failWrite = true;
assert.throws(() => store.writeBatch([{key:'first',value:3},{key:'second',value:4}]), /simulated write failure/);
assert.equal(rows.get('first'), '{"keep":true}');
assert.equal(rows.get('second'), '[1,2]');
failWrite = false;
store.delete('second');
assert.equal(store.read('second'), null);
version = 2;
const future = new SQLiteStateStore();
assert.equal(future.verifyIntegrity(), false);
assert.throws(() => future.write('first', 0), { name: 'LocalDataIntegrityError' });
assert.equal(rows.get('first'), '{"keep":true}');
version = 0;
failMigration = true;
const migrating = new SQLiteStateStore();
assert.equal(migrating.verifyIntegrity(), false);
assert.equal(version, 0);
failMigration = false;
assert.equal(migrating.verifyIntegrity(), true);
assert.equal(version, 1);
assert.ok(migrationsExecuted >= 2);
const root = fs.readFileSync('app/_layout.tsx', 'utf8');
assert.match(root, /useState\(\(\) => sqliteStateStore.verifyIntegrity\(\)\)/);
assert.match(root, /if \(!dataReady\) return/);
assert.match(root, /No desinstales la app ni borres su almacenamiento/);
assert.match(root, /setDataReady\(sqliteStateStore.verifyIntegrity\(\)\)/);
console.log('Local SQLite integrity and transaction regression tests passed (mock native database).');

const format = load('src/data/backup/localBackup.ts', () => { throw Error('unexpected import'); });
const calendar = load('src/domain/services/calendarDate.ts', () => { throw Error('unexpected import'); });
const defaults = load('src/domain/defaults.ts', () => { throw Error('unexpected import'); });
const clockApi = load('src/domain/services/time.ts', () => { throw Error('unexpected import'); });
const shiftScheduleApi = load('src/domain/services/shiftSchedule.ts', name => {
  if (name === './time') return clockApi;
  throw Error('unexpected import '+name);
});
const windowApi = load('src/domain/services/weekWindow.ts', name => {
  if (name === './shiftSchedule') return shiftScheduleApi;
  if (name === '../defaults') return defaults;
  if (name === './calendarDate') return calendar;
  throw Error('unexpected import '+name);
});
const categories = load('src/habits/categories.ts', () => { throw Error('unexpected import'); });
const muscles = load('src/move/muscles.ts', () => { throw Error('unexpected import'); });
const pantry = load('src/food/pantry.ts', () => { throw Error('unexpected import'); });
const adaptation = load('src/move/adaptation.ts', name => {
  if (name === './muscles') return muscles;
  throw Error('unexpected import '+name);
});
const wellness = load('src/data/backup/wellnessRestoreValidation.ts', name => {
  if (name.endsWith('/calendarDate')) return calendar;
  if (name.endsWith('/categories')) return categories;
  if (name.endsWith('/muscles')) return muscles;
  if (name.endsWith('/pantry')) return pantry;
  throw Error('unexpected import '+name);
});
const planning = load('src/data/backup/planningRestoreValidation.ts', name => {
  if (name.endsWith('/calendarDate')) return calendar;
  if (name.endsWith('/weekWindow')) return windowApi;
  if (name.endsWith('/muscles')) return muscles;
  throw Error('unexpected import '+name);
});
const { prepareCoreRestore, undoCoreRestore, RESTORE_CHECKPOINT_KEY, prepareCheckpointDiscard } =
  load('src/data/backup/coreRestore.ts', name => {
    if (name === './localBackup') return format;
    if (name === './wellnessRestoreValidation') return wellness;
    if (name === './planningRestoreValidation') return planning;
    if (name.endsWith('/calendarDate')) return calendar;
    if (name.endsWith('/weekWindow')) return windowApi;
    throw Error('unexpected import '+name);
  });
const now = new Date('2026-11-29T12:00:00.000Z');
const week = JSON.parse(JSON.stringify(defaults.defaultWeekState));
const window = {currentMonday:windowApi.mondayKey(now),next:null,previous:null};
const profile = {name:'Test new',scheduleName:'Turno'};
const source = [
  {key:'user-profile',value:profile},
  {key:'week-state',value:week},
  {key:'week-window-v1',value:window},
  {key:'food-history',value:[]},
];
const backup = format.createLocalBackup(source,now);
rows.clear();
store.write('user-profile',{name:'Test old',scheduleName:''});
store.write('food-history',[{date:'2026-11-28',entries:[]}]);
store.write('notification-preferences',{enabled:false});
store.write('brain-confirmed-weekly-plan-v1',null);
assert.equal(store.readRaw('brain-confirmed-weekly-plan-v1'),'null');
assert.equal(store.readRaw('week-state'),null);
let plan = prepareCoreRestore(backup,'profile-and-schedule',store,now);
assert.equal(plan.summary.existingGroups,1);
assert.equal(JSON.stringify(plan.summary.skippedKeys),'["food-history"]');
assert.equal(plan.apply(false,now),'cancelled');
assert.equal(store.read('user-profile').name,'Test old');
store.write('user-profile',{name:'Changed after preview',scheduleName:''});
assert.equal(plan.apply(true,now),'conflict');
assert.equal(store.readRaw(RESTORE_CHECKPOINT_KEY),null);
plan=prepareCoreRestore(backup,'profile-and-schedule',store,now);
failKey='week-window-v1';
assert.throws(()=>plan.apply(true,now),/simulated write failure/);
assert.equal(store.read('user-profile').name,'Changed after preview');
assert.equal(store.readRaw('week-state'),null);
assert.equal(store.readRaw(RESTORE_CHECKPOINT_KEY),null);
failKey=RESTORE_CHECKPOINT_KEY;
assert.throws(()=>plan.apply(true,now),/simulated write failure/);
assert.equal(store.readRaw('week-window-v1'),null);
failKey=null;
assert.equal(plan.apply(true,now),'applied');
assert.equal(store.read('user-profile').name,'Test new');
assert.equal(store.read('week-window-v1').currentMonday,window.currentMonday);
assert.equal(store.read('food-history')[0].date,'2026-11-28');
assert.equal(store.read('notification-preferences').enabled,false);
assert.throws(()=>prepareCoreRestore(backup,'profile',store,now),/pending undo/);
assert.equal(undoCoreRestore(store,false),'cancelled');
failKey='week-state';
assert.throws(()=>undoCoreRestore(store,true),/simulated write failure/);
assert.equal(store.read('user-profile').name,'Test new');
assert.ok(store.readRaw(RESTORE_CHECKPOINT_KEY));
failKey=null;
assert.equal(undoCoreRestore(store,true),'undone');
assert.equal(store.read('user-profile').name,'Changed after preview');
assert.equal(store.readRaw('week-state'),null);
assert.equal(store.readRaw('week-window-v1'),null);
assert.equal(store.readRaw(RESTORE_CHECKPOINT_KEY),null);
assert.equal(store.readRaw('brain-confirmed-weekly-plan-v1'),'null');
const invalid = JSON.parse(JSON.stringify(source));
invalid[1].value.shifts[1].day=0;
assert.throws(()=>prepareCoreRestore(format.createLocalBackup(invalid,now),'schedule',store,now),/not eligible/);
const wrongWeek=JSON.parse(JSON.stringify(source));
wrongWeek[2].value.currentMonday='2026-11-16';
assert.throws(()=>prepareCoreRestore(format.createLocalBackup(wrongWeek,now),'schedule',store,now),/not eligible/);
store.write('move-active-session',{id:'active'});
assert.throws(()=>prepareCoreRestore(backup,'schedule',store,now),/dependent state/);
store.delete('move-active-session');
plan=prepareCoreRestore(backup,'schedule',store,now);
assert.equal(plan.apply(true,new Date('2026-11-30T12:00:00.000Z')),'blocked');
plan=prepareCoreRestore(backup,'profile',store,now);
assert.equal(plan.apply(true,now),'applied');
store.write('user-profile',{name:'New edit',scheduleName:''});
assert.equal(undoCoreRestore(store,true),'conflict');
assert.equal(store.read('user-profile').name,'New edit');
assert.ok(store.readRaw(RESTORE_CHECKPOINT_KEY));
assert.throws(()=>store.compareAndSwapRawBatch([], [{key:'unexpected',raw:'1'}]),{name:'LocalDataIntegrityError'});
assert.match(fs.readFileSync('app/privacy.tsx','utf8'),/Revisa un archivo compatible para habilitar la restauración./);
console.log('Core restore and undo transaction tests passed (mock native database).');

rows.clear();
const stamp = now.toISOString();
const wellnessSource = [
  {key:'habits-state',value:{habits:[{id:'h1',name:'Read',miniVersion:null,targetPerWeek:3,plannedFor:null,createdAt:stamp,updatedAt:stamp,active:true,gardenCategory:'personal',dayRule:'any',skipDates:[]}],completions:[{habitId:'h1',date:'2026-11-29',mode:'full',completedAt:stamp}]}},
  {key:'move-history',value:[{id:'m1',startedAt:stamp,finishedAt:stamp,plannedMinutes:30,completedSteps:2,totalSteps:2,endedEarly:false,feedback:null}]},
  {key:'move-preferences',value:adaptation.DEFAULT_MOVE_PREFERENCES},
  {key:'move-feedback-notes-v1',value:[{sessionId:'m1',note:'Good',savedAt:stamp}]},
  {key:'food-history',value:[{date:'2026-11-29',entries:[{id:'f1',at:stamp,title:'Rice',kind:'meal',source:'manual'}]}]},
  {key:'food-pantry',value:[{key:'arroz',label:'Arroz'}]},
  {key:'food-preferences',value:pantry.DEFAULT_FOOD_PREFERENCES},
  {key:'food-shopping',value:[{key:'arroz',label:'Arroz',checked:false,addedAt:stamp}]},
  {key:'food-prepared',value:[{id:'p1',recipeId:'r1',title:'Rice',icon:'🍚',portionsRemaining:2,preparedAt:stamp}]},
  {key:'brain-daily-energy-v1',value:{'2026-11-29':'bien'}},
];
assert.equal(wellnessSource.length, wellness.WELLNESS_RESTORE_KEYS.length);
for (const row of wellnessSource) assert.equal(wellness.validWellnessRecord(row.key,row.value),true,row.key);
const bad = [
  v=>{v.completions[0].habitId='unknown';},
  v=>{v[0].completedSteps=3;},
  v=>{v.equipment.dumbbellsKg=-1;},
  v=>{v.push({...v[0]});},
  v=>{v[0].entries[0].kind='invalid';},
  v=>{v.push({...v[0]});},
  v=>{v.maxMinutes=99;},
  v=>{v[0].checked='false';},
  v=>{v[0].portionsRemaining=0;},
  v=>{v['2026-02-30']='bien';},
];
for (let i=0;i<wellnessSource.length;i++) {
  const row=JSON.parse(JSON.stringify(wellnessSource[i]));
  bad[i](row.value);
  assert.equal(wellness.validWellnessRecord(row.key,row.value),false,row.key);
  const badBackup=format.createLocalBackup([row],now);
  assert.throws(()=>prepareCoreRestore(badBackup,'wellness',store,now),/not eligible/);
}
store.write('food-pantry',[{key:'huevo',label:'Huevo'}]);
store.write('user-profile',{name:'Keep',scheduleName:''});
const wellnessBackup=format.createLocalBackup(wellnessSource,now);
plan=prepareCoreRestore(wellnessBackup,'wellness',store,now);
assert.equal(plan.summary.selectedKeys.length,10);
failKey='food-prepared';
assert.throws(()=>plan.apply(true,now),/simulated write failure/);
assert.equal(store.read('food-pantry')[0].key,'huevo');
assert.equal(store.readRaw('move-history'),null);
assert.equal(store.readRaw(RESTORE_CHECKPOINT_KEY),null);
failKey=null;
assert.equal(plan.apply(true,now),'applied');
assert.equal(store.read('food-pantry')[0].key,'arroz');
assert.equal(store.read('user-profile').name,'Keep');
assert.equal(undoCoreRestore(store,true),'undone');
assert.equal(store.read('food-pantry')[0].key,'huevo');
assert.equal(store.readRaw('habits-state'),null);
store.write('move-runtime-v1',{active:true});
assert.throws(()=>prepareCoreRestore(wellnessBackup,'wellness',store,now),/dependent state/);
store.delete('move-runtime-v1');
const partial=format.createLocalBackup([wellnessSource[0]],now);
plan=prepareCoreRestore(partial,'wellness',store,now);
assert.equal(plan.apply(true,now),'applied');
assert.equal(store.read('food-pantry')[0].key,'huevo');
assert.equal(undoCoreRestore(store,true),'undone');
console.log('Ten wellness backup validation and transaction scope tests passed (mock native database).');

rows.clear();
// Exercise the actual persisted shape. DEFAULT_MOVE_PREFERENCES alone is legacy.
const moveKey = 'move-preferences';
const legacyKit = { ...adaptation.DEFAULT_MOVE_PREFERENCES,
  equipment:{ ...adaptation.DEFAULT_MOVE_PREFERENCES.equipment, dumbbellsKg:7 } };
const modernKit = (patch={}) => adaptation.sanitizeMovePreferences({
  ...legacyKit, focus:'fuerza', experience:'avanzado', excludedExerciseIds:['standing-core-brace','reach'],
  equipment:{ dumbbellsKg:7, secondDumbbellKg:7, barbellSetup:'assembled', barbellKg:15, kettlebellKg:8, ...patch },
});
const moveArchive = value => format.createLocalBackup([{key:moveKey,value}],now);
for (const scope of ['wellness','combined']) {
  for (const value of [legacyKit, adaptation.sanitizeMovePreferences({}), modernKit(),
      modernKit({barbellSetup:'loose',secondDumbbellKg:6.25}),
      modernKit({barbellSetup:'independent',secondDumbbellKg:null}),modernKit({barbellKg:null}), {...modernKit(),goal:'fuerza',goals:['fuerza','condicion']}]) {
    rows.clear();
    store.write(moveKey,legacyKit);
    const before = store.readRaw(moveKey);
    const op = prepareCoreRestore(moveArchive(value),scope,store,now);
    assert.equal(op.apply(false,now),'cancelled');
    assert.equal(store.readRaw(moveKey),before);
    assert.equal(op.apply(true,now),'applied');
    assert.equal(store.readRaw(moveKey),JSON.stringify(value));
    assert.equal(undoCoreRestore(store,true),'undone');
    assert.equal(store.readRaw(moveKey),before);
  }
  for (const patch of [{secondDumbbellKg:-1},{secondDumbbellKg:0.1},{secondDumbbellKg:201},
      {secondDumbbellKg:5.555},{secondDumbbellKg:'7'},{barbellSetup:'both'},{barbellSetup:null},{extra:1}]) {
    const invalidKit=modernKit();
    Object.assign(invalidKit.equipment,patch);
    assert.throws(()=>prepareCoreRestore(moveArchive(invalidKit),scope,store,now),/not eligible/);
    assert.equal(store.readRaw(moveKey),JSON.stringify(legacyKit));
    assert.equal(store.readRaw(RESTORE_CHECKPOINT_KEY),null);
  }
  for (const goals of [[], ['condicion'], ['fuerza','fuerza'], ['fuerza','bad']]) {
    assert.throws(()=>prepareCoreRestore(moveArchive({...modernKit(),goal:'fuerza',goals}),scope,store,now),/not eligible/);
  }
  const incomplete = modernKit();
  delete incomplete.equipment.secondDumbbellKg;
  assert.throws(()=>prepareCoreRestore(moveArchive(incomplete),scope,store,now),/not eligible/);
  const stale = prepareCoreRestore(moveArchive(modernKit()),scope,store,now);
  store.write(moveKey,modernKit({barbellSetup:'loose'}));
  assert.equal(stale.apply(true,now),'conflict');
  assert.equal(store.read(moveKey).equipment.barbellSetup,'loose');
}
rows.clear();
console.log('Move legacy and current equipment restore, undo and rejection tests passed.');
const currentPlanKey='brain-confirmed-weekly-plan-v1';
const nextPlanKey='brain-confirmed-weekly-plan-next-v1';
const dayKey='day-live-state';
const currentDay={...defaults.defaultDayState,energy:'cansado'};
store.write(dayKey,currentDay);
const sourceDay={...defaults.defaultDayState,energy:'vigoroso',settings:{...defaults.defaultDayState.settings,commuteOutMin:20},
 actualExit:'18:30',actualExitAt:stamp,actualExitShiftKey:'old-shift',actualExitReplanConfirmed:true};
const planRecord=(weekStart)=>({weekStart,createdAt:stamp,confirmedAt:stamp,status:'confirmed',
 slots:[{id:'habit-slot',habitId:'h1',title:'Read',date:weekStart,start:'10:00',end:'10:15',durationMin:15,variant:'full',explanation:'Test'}],
 moveSlots:[{id:'move-slot',date:weekStart,start:'11:00',end:'11:30',durationMin:30,intensity:'suave',muscles:'Cuerpo completo',sampleExercises:['Test'],explanation:'Test',targetMuscles:[]}],
 moveSummary:{requested:1,completed:0,scheduled:1},shortfalls:[],warnings:[],workScheduleSignature:'source-signature'});
const planningSource=[
 {key:dayKey,value:sourceDay},
 {key:currentPlanKey,value:planRecord(windowApi.mondayKey(now))},
 {key:nextPlanKey,value:planRecord(windowApi.addWeek(windowApi.mondayKey(now)))},
];
const planningBackup=format.createLocalBackup(planningSource,now);
plan=prepareCoreRestore(planningBackup,'planning-review',store,now);
assert.equal(plan.summary.selectedKeys.length,3);
assert.equal(plan.summary.restoresOnlyDaySettings,true);
assert.equal(plan.summary.planningRequiresReview,true);
failKey=nextPlanKey;
assert.throws(()=>plan.apply(true,now),/simulated write failure/);
assert.equal(store.read(dayKey).settings.commuteOutMin,75);
assert.equal(store.readRaw(currentPlanKey),null);
failKey=null;
assert.equal(plan.apply(true,now),'applied');
assert.equal(store.read(dayKey).energy,'cansado');
assert.equal(store.read(dayKey).settings.commuteOutMin,20);
assert.equal(store.read(dayKey).actualExit,null);
assert.equal(store.read(dayKey).actualExitReplanConfirmed,false);
assert.equal(store.read(currentPlanKey).workScheduleSignature,planning.RESTORED_PLAN_REVIEW_SIGNATURE);
assert.equal(store.read(nextPlanKey).workScheduleSignature,planning.RESTORED_PLAN_REVIEW_SIGNATURE);
assert.equal(undoCoreRestore(store,true),'undone');
assert.equal(store.readRaw(currentPlanKey),null);
assert.equal(store.read(dayKey).settings.commuteOutMin,75);
const invalidPlan=JSON.parse(JSON.stringify(planningSource));
invalidPlan[1].value.moveSlots[0].durationMin=90;
assert.throws(()=>prepareCoreRestore(format.createLocalBackup(invalidPlan,now),'planning-review',store,now),/not eligible/);
const invalidDay=JSON.parse(JSON.stringify(planningSource));
invalidDay[0].value.settings.commuteOutMin=-1;
assert.throws(()=>prepareCoreRestore(format.createLocalBackup(invalidDay,now),'planning-review',store,now),/not eligible/);
store.write(dayKey,sourceDay);
assert.throws(()=>prepareCoreRestore(planningBackup,'planning-review',store,now),/dependent state/);
store.write(dayKey,currentDay);
store.write(currentPlanKey,planRecord(windowApi.mondayKey(now)));
assert.throws(()=>prepareCoreRestore(planningBackup,'planning-review',store,now),/dependent state/);
// Exercise production Brain loader: a review marker cannot become actionable,
// even when the imported plan is for this week and all other dependencies exist.
rows.clear();
const liveWeek=windowApi.mondayKey(new Date());
store.write(currentPlanKey,{...planRecord(liveWeek),workScheduleSignature:planning.RESTORED_PLAN_REVIEW_SIGNATURE});
const liveBrain=load('src/brain/weeklyPlanPersistence.ts',name=>{
 if(name.endsWith('/shiftSchedule'))return shiftScheduleApi;
 if(name.endsWith('/planningRestoreValidation'))return planning;
 if(name.endsWith('/SQLiteStateStore'))return {sqliteStateStore:store};
 if(name==='./energyHistory'||name.endsWith('/state/persistence')||name.endsWith('/habits/persistence')||name==='./weeklyPlanner')return {};
 throw Error('unexpected import '+name);
});
assert.equal(liveBrain.loadConfirmedWeeklyPlan(),null);
assert.equal(liveBrain.confirmedWeekNeedsReview(0),true);
assert.ok(store.readRaw(currentPlanKey));
console.log('Planning restore and non-actionable imported Brain plan tests passed (mock native database).');

rows.clear();
// A single backup with all sixteen groups, restored atomically.
const combinedSource = [...source.filter(r=>r.key!=='food-history').map(row=>row.key==='week-window-v1' ? {...row,value:{...row.value,next:{weekStart:windowApi.addWeek(window.currentMonday),week}}}:row), ...wellnessSource, ...planningSource];
assert.equal(new Set(combinedSource.map(r=>r.key)).size,16);
const combinedBackup = format.createLocalBackup(combinedSource,now);
store.write('user-profile',{name:'Before combined',scheduleName:''});
store.write('notification-preferences',{enabled:false});
plan=prepareCoreRestore(combinedBackup,'combined',store,now);
assert.equal(plan.summary.selectedKeys.length,16);
assert.equal(plan.summary.skippedKeys.length,0);
assert.equal(plan.summary.planningRequiresReview,true);
assert.equal(plan.summary.restoresOnlyDaySettings,true);
failKey=RESTORE_CHECKPOINT_KEY;
assert.throws(()=>plan.apply(true,now),/simulated write failure/);
assert.equal(store.readRaw('week-state'),null);
assert.equal(store.readRaw('food-history'),null);
assert.equal(store.read('user-profile').name,'Before combined');
assert.equal(store.readRaw(RESTORE_CHECKPOINT_KEY),null);
failKey=null;
assert.equal(plan.apply(true,now),'applied');
assert.equal(store.read('food-pantry')[0].key,'arroz');
assert.equal(store.read(currentPlanKey).workScheduleSignature,planning.RESTORED_PLAN_REVIEW_SIGNATURE);
assert.equal(store.read(dayKey).actualExit,null);
assert.equal(store.read(dayKey).energy,'bien');
assert.equal(store.read('notification-preferences').enabled,false);
assert.equal(undoCoreRestore(store,true),'undone');
assert.equal(store.read('user-profile').name,'Before combined');
assert.equal(store.readRaw('food-history'),null);
assert.equal(store.readRaw(currentPlanKey),null);
assert.throws(()=>prepareCoreRestore(format.createLocalBackup([source[1]],now),'combined',store,now),/not eligible/);
assert.throws(()=>prepareCoreRestore(format.createLocalBackup([planningSource[1]],now),'combined',store,now),/not eligible/);
const orphan=combinedSource.map(row=>row.key==='habits-state'?{...row,value:{habits:[],completions:[]}}:row);
assert.throws(()=>prepareCoreRestore(format.createLocalBackup(orphan,now),'combined',store,now),/not eligible/);
const withoutNext=JSON.parse(JSON.stringify(combinedSource)).map(row=>row.key==='week-window-v1'?{...row,value:{...row.value,next:null}}:row);
assert.throws(()=>prepareCoreRestore(format.createLocalBackup(withoutNext,now),'combined',store,now),/not eligible/);
const anchoredNext=combinedSource.map(row=>row.key==='week-window-v1'
 ? {...row,value:{...row.value,next:{weekStart:windowApi.addWeek(window.currentMonday),week}}}:row);
const all=format.createLocalBackup(anchoredNext,now);
plan=prepareCoreRestore(all,'combined',store,now);
assert.equal(plan.apply(false,now),'cancelled');
assert.equal(plan.apply(true,now),'applied');
const discard=prepareCheckpointDiscard(store);
assert.equal(discard.available,true);
assert.equal(discard.discard(false),'cancelled');
assert.ok(store.readRaw(RESTORE_CHECKPOINT_KEY));
store.write('user-profile',{name:'Accepted edit',scheduleName:''});
assert.equal(undoCoreRestore(store,true),'conflict');
assert.equal(discard.discard(true),'discarded');
assert.equal(store.read('user-profile').name,'Accepted edit');
assert.equal(undoCoreRestore(store,true),'blocked');
rows.clear();
const one=format.createLocalBackup([source[0]],now);
plan=prepareCoreRestore(one,'combined',store,now);
assert.equal(plan.apply(true,now),'applied');
const staleDiscard=prepareCheckpointDiscard(store);
assert.equal(undoCoreRestore(store,true),'undone');
plan=prepareCoreRestore(one,'combined',store,new Date(now.getTime()+1000));
assert.equal(plan.apply(true,now),'applied');
assert.equal(staleDiscard.discard(true),'conflict');
assert.equal(undoCoreRestore(store,true),'undone');
assert.equal(store.readRaw('user-profile'),null);
console.log('Combined backup restore, checkpoint discard and stale confirmation tests passed (mock native database).');

 // Exercise the production prepared-portion transaction against the mocked native DB.
const foodPrepApi = load('src/food/prep.ts', name => {
  if (name === './recommendations') return {};
  throw Error('unexpected import ' + name);
});
const moveCatalog = load('src/move/exerciseCatalog.ts', name => { throw Error('unexpected import '+name); });
const foodPersistence = load('src/state/persistence.ts', name => {
  if (name.endsWith('/move/adaptation')) return adaptation;
  if (name.endsWith('/move/exerciseCatalog')) return moveCatalog;
  if (name.endsWith('/SQLiteStateStore')) return { sqliteStateStore: store };
  if (name.endsWith('/food/prep')) return foodPrepApi;
  if (name.endsWith('/food/pantry')) return pantry;
  if (name.endsWith('/defaults')) return defaults;
  if (name.endsWith('/shiftSchedule')) return { localDateKey: calendar.localDateKey };
  // Remaining imports are unused by this transaction.
  return {};
});
rows.clear();
const {editMovePreferences,loadMovePreferences} = foodPersistence;
const changeKg = (field,kg) => editMovePreferences(current => ({
  ...current, equipment:{ ...current.equipment, [field]:kg },
}));
assert.equal(changeKg('dumbbellsKg',7).status,'saved');
assert.equal(loadMovePreferences().equipment.secondDumbbellKg,null,'one input on a fresh profile does not create another weight');
assert.equal(changeKg('secondDumbbellKg',7).status,'saved');
assert.equal(changeKg('secondDumbbellKg',7).status,'unchanged');
editMovePreferences(current=>({...current,excludedExerciseIds:[...current.excludedExerciseIds,'reach']}));
editMovePreferences(current=>({...current,excludedExerciseIds:[...current.excludedExerciseIds,'shoulders']}));
changeKg('kettlebellKg',8);
assert.equal(loadMovePreferences().excludedExerciseIds.join(','),'reach,shoulders');
assert.equal(loadMovePreferences().equipment.dumbbellsKg,7);
assert.equal(loadMovePreferences().equipment.secondDumbbellKg,7);
assert.equal(loadMovePreferences().equipment.kettlebellKg,8);
assert.equal(wellness.validWellnessRecord(moveKey,loadMovePreferences()),true);
const goodProfile = store.readRaw(moveKey);
failKey=moveKey;
assert.throws(()=>changeKg('dumbbellsKg',4),/simulated write failure/);
failKey=null;
assert.equal(store.readRaw(moveKey),goodProfile,'rollback retains last confirmed preferences');
for (const changed of [false,true]) {
  store.write(moveKey,JSON.parse(goodProfile));
  const concurrent = editMovePreferences(current => {
    store.write(moveKey,modernKit({barbellSetup:'loose'}));
    return changed ? {...current,trainingStyle:'series'} : current;
  });
  assert.equal(concurrent.status,'conflict',changed ? 'changed value' : 'no-op after a concurrent edit');
  assert.equal(concurrent.preferences.equipment.barbellSetup,'loose');
  assert.equal(loadMovePreferences().equipment.barbellSetup,'loose');
  assert.equal(loadMovePreferences().excludedExerciseIds.join(','),'standing-core-brace,reach');
  assert.equal(store.readRaw(moveKey),JSON.stringify(modernKit({barbellSetup:'loose'})));
}
rows.clear();
console.log('Move preferences sequential edits, persistence, write rollback and conflict checks passed.');
const eatenAt = new Date(2026, 11, 3, 20, 0);
store.write('food-prepared', [foodPrepApi.createPreparedMeal({ id:'rice', title:'Arroz', icon:'🍚' }, 2, eatenAt, 'prep-test')]);
store.write('food-history', []);
const beforePortions = rows.get('food-prepared');
const beforeHistory = rows.get('food-history');
failKey = 'food-history';
assert.throws(() => foodPersistence.recordPreparedPortion('prep-test', eatenAt), /simulated write failure/);
assert.equal(rows.get('food-prepared'), beforePortions, 'failed history write rolls back stock');
assert.equal(rows.get('food-history'), beforeHistory, 'failed consumption preserves history');
failKey = null;
assert.equal(foodPersistence.recordPreparedPortion('prep-test', eatenAt).consumed, true);
assert.equal(store.read('food-prepared')[0].portionsRemaining, 1);
assert.equal(store.read('food-history')[0].entries.length, 1);
assert.equal(foodPersistence.recordPreparedPortion('prep-test', eatenAt).consumed, true);
assert.equal(store.read('food-prepared').length, 0);
assert.equal(store.read('food-history')[0].entries.length, 2);
assert.notEqual(store.read('food-history')[0].entries[0].id, store.read('food-history')[0].entries[1].id);
assert.equal(foodPersistence.recordPreparedPortion('prep-test', eatenAt).consumed, false);
assert.equal(store.read('food-history')[0].entries.length, 2, 'missing portion cannot create a meal');
const foodScreen = fs.readFileSync('app/food.tsx','utf8');
assert.equal((foodScreen.match(/router\.push\('\/food-library'\)/g) || []).length,1,'single library entry point');
const prepScreen = fs.readFileSync('app/food-prep.tsx','utf8');
assert.match(prepScreen,/recordPreparedPortion\(item.id\)/);
assert.doesNotMatch(prepScreen,/saveFoodEntry\(/);
assert.match(prepScreen,/¿Registrar una porción consumida\?/);
const guided = fs.readFileSync('src/food/FoodGuidedRecipe.tsx','utf8');
assert.match(guided,/if \(completed.current\) return/);
assert.match(guided,/¿Salir de la receta\?/);
console.log('Prepared food consumption atomicity and customer action regressions passed.');

const onboardingCore = load('src/onboarding/core.ts', () => { throw Error('unexpected import'); });
const onboardingPersistence = load('src/onboarding/persistence.ts', name => {
  if (name.endsWith('/SQLiteStateStore')) return { sqliteStateStore: store };
  if (name.endsWith('/SQLiteUserProfileRepository')) return { USER_PROFILE_KEY: 'user-profile' };
  if (name.endsWith('/habits/persistence')) return { loadHabitsState: () => ({ habits: [], completions: [] }) };
  if (name.endsWith('/onboarding/core')) return onboardingCore;
  if (name.endsWith('/state/persistence')) return {
    loadUserProfile: () => store.read('user-profile') ?? defaults.defaultUserProfile,
    loadWeekState: () => defaults.defaultWeekState,
    loadMoveHistory: () => [],
    loadFoodHistory: () => [],
  };
  throw Error('unexpected import ' + name);
});
rows.clear();
assert.equal(onboardingPersistence.shouldShowOnboarding(), true, 'fresh user sees onboarding');
store.write('user-profile', {name:'Original',scheduleName:'Mi turno'});
const profileBefore = rows.get('user-profile');
failKey = 'onboarding-state';
assert.throws(() => onboardingPersistence.completeOnboarding('week','Nuevo',now), /simulated write failure/);
assert.equal(rows.get('user-profile'),profileBefore,'failed onboarding rolls back profile');
assert.equal(store.read('onboarding-state'),null,'failed onboarding leaves no completion');
failKey = null;
const savedSetup = onboardingPersistence.completeOnboarding('week','  Nuevo  ',now);
assert.equal(savedSetup.completed,true);
assert.equal(store.read('user-profile').name,'Nuevo');
assert.equal(store.read('user-profile').scheduleName,'Mi turno');
assert.equal(store.read('onboarding-state').source,'fresh');
assert.equal(onboardingPersistence.shouldShowOnboarding(),false);
assert.equal(onboardingPersistence.completeOnboarding('later','Otro',now).nextStep,'week','duplicate completion preserves first choice');
assert.equal(store.read('user-profile').name,'Nuevo');
rows.clear();
onboardingPersistence.completeOnboarding('later',' ',now);
assert.equal(store.read('user-profile'),null,'optional name does not create a profile unnecessarily');
assert.equal(store.read('onboarding-state').nextStep,'later');
rows.clear();
store.write('user-profile',{name:'Existing',scheduleName:''});
assert.equal(onboardingPersistence.shouldShowOnboarding(),false,'existing user skips welcome');
assert.equal(store.read('onboarding-state').source,'legacy');
console.log('Onboarding atomic completion, repeat protection and legacy migration tests passed (mock native database).');

rows.clear();
const foodRemovalHistory = Array.from({length:14}, (_,i) => {
  const date = new Date(2026,11,14-i,12);
  return {date:calendar.localDateKey(date), entries:[{id:'meal-'+i,at:date.toISOString(),title:'Comida',kind:'meal',source:'manual'}]};
});
store.write('food-history',foodRemovalHistory);
const oldDate = new Date(2026,11,2,12);
foodPersistence.removeFoodEntry('meal-12',oldDate);
const afterFoodRemoval = store.read('food-history');
assert.equal(afterFoodRemoval.length,14,'old-day edit does not evict another day');
assert.equal(afterFoodRemoval[0].date,'2026-12-14','history remains reverse chronological');
assert.equal(afterFoodRemoval.find(day=>day.date==='2026-12-02').entries.length,0,'only original day changed');
const rawAfterRemoval = rows.get('food-history');
foodPersistence.removeFoodEntry('missing',new Date(2026,11,1));
assert.equal(rows.get('food-history'),rawAfterRemoval,'missing record removal does not rewrite history');
foodPersistence.removeFoodEntry('missing',new Date(2026,10,1));
assert.equal(rows.get('food-history'),rawAfterRemoval,'missing day removal cannot create empty history or evict data');
console.log('Food deletion preserves chronology and original date (mock native database).');

rows.clear();
const activeMove = {id:'active-move',startedAt:'2026-12-08T12:00:00.000Z',plannedMinutes:30,step:0,totalSteps:3,paused:false,pausedAt:null,pausedTotalMs:0};
const moveRuntime = {sessionId:activeMove.id,routineId:'routine-1',phase:'exercise',phaseStartedAt:activeMove.startedAt,phasePausedAt:null,phasePausedTotalMs:0,exerciseOverrides:{}};
failKey = 'move-runtime-v1';
assert.throws(()=>foodPersistence.saveMoveCheckpoint(activeMove,moveRuntime,true),/simulated write failure/);
assert.equal(store.read('move-active-session'),null,'failed start leaves no partial active session');
assert.equal(store.read('move-runtime-v1'),null,'failed start leaves no phase');
failKey = null;
assert.equal(foodPersistence.saveMoveCheckpoint(activeMove,moveRuntime,true),true);
assert.equal(foodPersistence.saveMoveCheckpoint(activeMove,moveRuntime,true),false,'duplicate start rejected');
const activeBefore = rows.get('move-active-session');
const runtimeBefore = rows.get('move-runtime-v1');
const pausedMove = {...activeMove,paused:true,pausedAt:'2026-12-08T12:01:00.000Z'};
const pausedRuntime = {...moveRuntime,phasePausedAt:pausedMove.pausedAt};
failKey = 'move-runtime-v1';
assert.throws(()=>foodPersistence.saveMoveCheckpoint(pausedMove,pausedRuntime),/simulated write failure/);
assert.equal(rows.get('move-active-session'),activeBefore,'failed pause rolls back active state');
assert.equal(rows.get('move-runtime-v1'),runtimeBefore,'failed pause preserves original phase');
failKey = null;
assert.equal(foodPersistence.saveMoveCheckpoint(pausedMove,pausedRuntime),true);
assert.equal(foodPersistence.loadActiveMoveSession().paused,true);
assert.equal(store.read('move-runtime-v1').phasePausedAt,pausedMove.pausedAt);
assert.equal(foodPersistence.saveMoveCheckpoint(pausedMove,{...pausedRuntime,sessionId:'wrong'}),false,'mismatched phase rejected');
const moveRecord = {id:activeMove.id,startedAt:activeMove.startedAt,finishedAt:'2026-12-08T12:02:00.000Z',plannedMinutes:30,actualSeconds:60,completedSteps:0,totalSteps:3,endedEarly:true,feedback:null};
const pausedBefore = rows.get('move-active-session');
const phaseBefore = rows.get('move-runtime-v1');
failKey = 'move-runtime-v1';
assert.throws(()=>foodPersistence.finishMoveCheckpoint(moveRecord),/simulated write failure/);
assert.equal(store.read('move-history'),null,'failed finalization rolls back history');
assert.equal(rows.get('move-active-session'),pausedBefore,'failed finalization preserves active session');
assert.equal(rows.get('move-runtime-v1'),phaseBefore,'failed finalization preserves timer');
failKey = null;
assert.equal(foodPersistence.finishMoveCheckpoint(moveRecord),true);
assert.equal(foodPersistence.loadActiveMoveSession(),null);
assert.equal(store.read('move-runtime-v1'),null);
assert.equal(store.read('move-history').length,1);
assert.equal(foodPersistence.finishMoveCheckpoint({...moveRecord,actualSeconds:200}),false,'duplicate finish cannot rewrite history');
assert.equal(store.read('move-history')[0].actualSeconds,60);
assert.equal(foodPersistence.saveMoveCheckpoint(pausedMove,pausedRuntime),false,'stale transition cannot resurrect finished session');
const moveController = fs.readFileSync('src/move/useMoveController.ts','utf8');
assert.doesNotMatch(moveController,/saveActiveMoveSession\(|clearActiveMoveSession\(|saveMoveRuntime\(|clearMoveRuntime\(/);
assert.match(moveController,/persistCheckpoint\(next, nextRuntime, true\)/);
assert.match(moveController,/finishMoveCheckpoint\(record\)/);
console.log('Move checkpoint atomicity and repeat protection passed (mock native database).');

assert.equal(foodPersistence.saveMoveCheckpoint({...activeMove,id:'legacy-session'},{...moveRuntime,sessionId:'legacy-session'},true),true);
const legacyHistory = rows.get('move-history');
const legacyActive = rows.get('move-active-session');
failKey = 'move-runtime-v1';
assert.throws(()=>foodPersistence.discardMoveCheckpoint('legacy-session'),/simulated write failure/);
assert.equal(rows.get('move-active-session'),legacyActive,'failed discard keeps session');
failKey = null;
assert.equal(foodPersistence.discardMoveCheckpoint('other-session'),false,'discard only exact active session');
assert.equal(foodPersistence.discardMoveCheckpoint('legacy-session'),true);
assert.equal(foodPersistence.loadActiveMoveSession(),null);
assert.equal(store.read('move-runtime-v1'),null);
assert.equal(rows.get('move-history'),legacyHistory,'discard never fabricates or deletes previous training records');

