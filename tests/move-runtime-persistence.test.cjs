const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the production module against the SQLiteStateStore contract without
// loading Android's native SQLite module in Node.
const source = fs.readFileSync(path.join(__dirname, '../src/move/runtime.ts'), 'utf8');
assert.match(source, /import\s*\{\s*sqliteStateStore\s*\}\s*from/);
assert.doesNotMatch(source, /openDatabaseSync|CREATE TABLE IF NOT EXISTS|from\s*['"]expo-sqlite['"]/);
const js = ts.transpileModule(source, {
  fileName: 'runtime.ts',
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const values = new Map();
const operations = [];
const sqliteStateStore = {
  read(key) {
    operations.push(['read', key]);
    const json = values.get(key);
    if (json === undefined) return null;
    try { return JSON.parse(json); } catch { return null; }
  },
  write(key, value) {
    operations.push(['write', key]);
    values.set(key, JSON.stringify(value));
  },
  delete(key) {
    operations.push(['delete', key]);
    values.delete(key);
  },
};
const mod = { exports: {} };
vm.runInNewContext(js, {
  exports: mod.exports,
  module: mod,
  require(specifier) {
    assert.equal(specifier, '@/src/data/local/sqlite/SQLiteStateStore');
    return { sqliteStateStore };
  },
  Date,
});
const runtime = mod.exports;
const RT = 'move-runtime-v1';
const NOTES = 'move-feedback-notes-v1';
const unrelated = 'move-active-session';
values.set(unrelated, JSON.stringify({ id: 'ongoing', startedAt: '2026-10-27T10:00:00.000Z' }));
const start = new Date('2026-10-27T10:00:00.000Z');

const made = runtime.createMoveRuntime('session-a', 'routine-01', start);
assert.equal(made.sessionId, 'session-a');
assert.equal(made.routineId, 'routine-01');
assert.equal(made.phase, 'exercise');
assert.equal(made.phaseStartedAt, start.toISOString());
assert.equal(made.phasePausedTotalMs, 0);
runtime.saveMoveRuntime(made);
assert.equal(values.has(RT), true, 'writes keep the existing key');
assert.deepEqual(JSON.parse(values.get(RT)), JSON.parse(JSON.stringify(made)));
assert.equal(runtime.loadMoveRuntime('session-a').routineId, 'routine-01');
assert.equal(runtime.loadMoveRuntime('session-b'), null, 'other session cannot reuse runtime');

// Existing records with missing optional fields must keep all defaults.
values.set(RT, JSON.stringify({ sessionId: 'legacy', phaseStartedAt: start.toISOString(), phase: 'rest' }));
const legacy = runtime.loadMoveRuntime('legacy');
assert.equal(legacy.routineId, '');
assert.equal(legacy.phase, 'rest');
assert.equal(legacy.phasePausedAt, null);
assert.equal(legacy.phasePausedTotalMs, 0);
assert.deepEqual(JSON.parse(JSON.stringify(legacy.exerciseOverrides)), {});
assert.equal(runtime.loadMoveRuntime('session-a'), null);
values.set(RT, '{invalid-json');
assert.equal(runtime.loadMoveRuntime(), null, 'invalid JSON is non-fatal');
values.set(RT, JSON.stringify({ noSession: true }));
assert.equal(runtime.loadMoveRuntime(), null, 'invalid runtime record is ignored');
runtime.saveMoveRuntime(made);

const paused = { ...made, phasePausedAt: '2026-10-27T10:01:00.000Z', phasePausedTotalMs: 10000 };
assert.equal(runtime.phaseElapsedMs(paused, Date.parse('2026-10-27T10:02:00.000Z')), 50000);
assert.equal(runtime.phaseElapsedMs(made, Date.parse('2026-10-27T10:02:00.000Z')), 120000);

runtime.saveMoveFeedbackNote('s1', '  Primer comentario  ');
let list = JSON.parse(values.get(NOTES));
assert.equal(list.length, 1);
assert.equal(list[0].note, 'Primer comentario');
assert.equal(list[0].sessionId, 's1');
assert.equal(runtime.loadMoveFeedbackNote('s1'), 'Primer comentario');
assert.equal(runtime.loadMoveFeedbackNote('missing'), '');
assert.ok(!Number.isNaN(Date.parse(list[0].savedAt)));
runtime.saveMoveFeedbackNote('s1', 'Comentario actualizado');
list = JSON.parse(values.get(NOTES));
assert.equal(list.length, 1);
assert.equal(list[0].note, 'Comentario actualizado');
assert.equal(runtime.loadMoveFeedbackNote('s1'), 'Comentario actualizado');
for (let i = 0; i < 35; i += 1) runtime.saveMoveFeedbackNote('new-' + i, 'nota ' + i);
list = JSON.parse(values.get(NOTES));
assert.equal(list.length, 30, 'feedback history is capped at 30');
assert.equal(list[0].sessionId, 'new-34', 'newest notes are first');
assert.equal(list.some(note => note.sessionId === 's1'), false, 'oldest notes are trimmed');
runtime.saveMoveFeedbackNote('new-34', '  ');
list = JSON.parse(values.get(NOTES));
assert.equal(list.length, 29, 'blank note removes that session note');
assert.equal(list.some(note => note.sessionId === 'new-34'), false);
assert.equal(runtime.loadMoveFeedbackNote('new-34'), '');
assert.equal(runtime.loadMoveFeedbackNote('new-33'), 'nota 33');

runtime.clearMoveRuntime();
assert.equal(values.has(RT), false);
assert.equal(runtime.loadMoveRuntime(), null);
assert.ok(values.has(NOTES), 'clearing runtime preserves feedback notes');
assert.ok(values.has(unrelated), 'clearing runtime preserves active session');
assert.deepEqual(JSON.parse(values.get(unrelated)), { id: 'ongoing', startedAt: start.toISOString() });
assert.ok(operations.every(([op, key]) =>
  ['read', 'write', 'delete'].includes(op) && [RT, NOTES].includes(key)),
  'runtime persistence must not touch unrelated state');

const storeSource = fs.readFileSync(path.join(__dirname, '../src/data/local/sqlite/SQLiteStateStore.ts'), 'utf8');
const migrations = fs.readFileSync(path.join(__dirname, '../src/data/migrations/databaseSchema.ts'), 'utf8');
assert.match(storeSource, /openDatabaseSync\(databaseName\)/);
assert.match(storeSource, /pendingDatabaseMigrations\(currentVersion\)/);
assert.match(migrations, /CREATE TABLE IF NOT EXISTS weekflow_state/);
assert.match(migrations, /currentDatabaseVersion = 1/);
console.log('Move canonical SQLite runtime persistence tests passed.');

const { routineForDuration } = require('../.test-build/src/move/library.js');
const { DEFAULT_MOVE_PREFERENCES } = require('../.test-build/src/move/adaptation.js');
const equipped = {...DEFAULT_MOVE_PREFERENCES, experience:'avanzado',floorAllowed:true,
  equipment:{...DEFAULT_MOVE_PREFERENCES.equipment,dumbbellsKg:10,kettlebellKg:16,resistanceBand:true}};
const generatedStyles = new Set();
for (const minutes of [30,45,60]) {
  for (const trainingStyle of ['auto','intervalos','series','amrap']) {
    for (const intensity of ['recuperacion','suave','moderada','alta']) {
      for (const profile of [DEFAULT_MOVE_PREFERENCES,equipped,{...equipped,focus:'fuerza',goal:'fuerza'},{...equipped,focus:'activar',goal:'condicion'},{...equipped,targetMuscles:['pecho','espalda']}]) {
        const routine = routineForDuration(minutes,{...profile,trainingStyle},intensity);
        generatedStyles.add(routine.style);
        assert.equal(runtime.validMoveRoutineSnapshot(routine,routine.id),true,'generated routine must be recoverable: '+routine.id);
        const checkpoint = runtime.createMoveRuntime('snapshot',routine.id,start,routine);
        runtime.saveMoveRuntime(checkpoint);
        assert.deepEqual(JSON.parse(JSON.stringify(runtime.loadMoveRuntime('snapshot').routineSnapshot)),JSON.parse(JSON.stringify(routine)), 'entire original routine survives round trip');
        assert.equal(runtime.validMoveRoutineSnapshot(routine,'wrong-id'),false);
        assert.equal(runtime.validMoveRoutineSnapshot({...routine,steps:[]},routine.id),false);
        assert.equal(runtime.validMoveRoutineSnapshot({...routine,steps:[{...routine.steps[0],durationSec:-1}]},routine.id),false);
      }
    }
  }
}
assert.equal(generatedStyles.size,3,'covers interval, series and AMRAP formats');
const original = routineForDuration(30,equipped,'alta');
runtime.saveMoveRuntime(runtime.createMoveRuntime('original',original.id,start,original));
const changed = routineForDuration(30,{...equipped,focus:'movilidad',trainingStyle:'intervalos'},'suave');
assert.notEqual(JSON.stringify(original),JSON.stringify(changed));
assert.deepEqual(JSON.parse(JSON.stringify(runtime.loadMoveRuntime('original').routineSnapshot)),JSON.parse(JSON.stringify(original)));
values.set(RT,JSON.stringify({...runtime.createMoveRuntime('original',original.id,start),routineSnapshot:{...original,steps:[]}}));
assert.equal(runtime.loadMoveRuntime('original').routineSnapshot,undefined,'corrupt snapshot cannot be used');
assert.equal(legacy.routineSnapshot,undefined,'legacy has no verified routine');
const controllerSource = fs.readFileSync(path.join(__dirname,'../src/move/useMoveController.ts'),'utf8');
assert.match(controllerSource,/createMoveRuntime\(id, selectedRoutine.id, new Date\(nowMs\), selectedRoutine\)/);
assert.match(controllerSource,/savedRoutine \?\? routineForDuration/);
assert.match(controllerSource,/activeSession && !savedRoutine/);
assert.match(controllerSource,/if \(recoveryBlocked\) return/);
assert.match(controllerSource,/if \(!activeSession \|\| recoveryBlocked\) return/);
const moveScreen = fs.readFileSync(path.join(__dirname,'../src/move/MoveScreen.tsx'),'utf8');
assert.match(moveScreen,/Cerrar sesión sin registrar/);
assert.ok(moveScreen.indexOf('move.recoveryBlocked') < moveScreen.indexOf('<MovePlayer'));
console.log('Move frozen routine round-trip and fail-closed recovery tests passed.');

const startMs = start.getTime();
const lifecycleSession = {id:'lifecycle',startedAt:start.toISOString(),plannedMinutes:30,step:0,totalSteps:original.steps.length,paused:false,pausedAt:null,pausedTotalMs:0,intensity:original.intensity,trainingStyle:original.style};
const lifecycleRuntime = runtime.createMoveRuntime(lifecycleSession.id,original.id,start,original);
const afterHours = startMs+3*3600000;
const cold = runtime.pauseMoveForInterruption(lifecycleSession,lifecycleRuntime,afterHours);
assert.ok(cold.session.paused,'cold restore never starts playback automatically');
assert.equal(cold.session.pausedAt,start.toISOString());
assert.equal(runtime.phaseElapsedMs(cold.runtime,afterHours),0,'unobserved time after force stop not counted');
assert.equal(cold.session.step,0);
assert.equal(cold.runtime.phase,'exercise');
assert.equal(cold.runtime.routineSnapshot,original);
const live = runtime.pauseMoveForInterruption(lifecycleSession,lifecycleRuntime,startMs+42000,startMs+41000);
assert.equal(runtime.phaseElapsedMs(live.runtime,afterHours),41000,'background keeps only observed foreground time');
assert.equal(live.session.pausedAt,live.runtime.phasePausedAt);
const twice = runtime.pauseMoveForInterruption(live.session,live.runtime,afterHours);
assert.equal(twice.session,live.session,'repeated suspension does not alter pause');
assert.equal(twice.runtime,live.runtime);
const resumeMs = startMs+600000;
const resumeSession = {...live.session,paused:false,pausedAt:null,pausedTotalMs:resumeMs-Date.parse(live.session.pausedAt)};
const resumeRuntime = {...live.runtime,phasePausedAt:null,phasePausedTotalMs:resumeMs-Date.parse(live.runtime.phasePausedAt),lastCheckpointAt:new Date(resumeMs).toISOString()};
const afterResumeCrash = runtime.pauseMoveForInterruption(resumeSession,resumeRuntime,afterHours);
assert.equal(runtime.phaseElapsedMs(afterResumeCrash.runtime,afterHours),41000,'resume checkpoint retains prior active time but not unobserved time');
const afterResumeLive = runtime.pauseMoveForInterruption(resumeSession,resumeRuntime,resumeMs+11000,resumeMs+10000);
assert.equal(runtime.phaseElapsedMs(afterResumeLive.runtime,afterHours),51000);
const restRuntime = {...lifecycleRuntime,phase:'rest',phaseStartedAt:new Date(startMs+90000).toISOString(),lastCheckpointAt:new Date(startMs+90000).toISOString(),exerciseOverrides:{'0':'squat'}};
const restSession = {...lifecycleSession,step:2};
const rest = runtime.pauseMoveForInterruption(restSession,restRuntime,afterHours);
assert.equal(rest.session.step,2,'no phase or exercise advancement on recovery');
assert.equal(rest.runtime.phase,'rest');
assert.equal(rest.runtime.exerciseOverrides,restRuntime.exerciseOverrides);
assert.equal(runtime.phaseElapsedMs(rest.runtime,afterHours),0);
assert.equal(runtime.pauseMoveForInterruption(lifecycleSession,{...lifecycleRuntime,sessionId:'wrong'},afterHours),null);
assert.equal(runtime.pauseMoveForInterruption(lifecycleSession,lifecycleRuntime,startMs-1000),null,'backwards wall clock fails closed');
assert.equal(runtime.pauseMoveForInterruption({...lifecycleSession,pausedTotalMs:-1},lifecycleRuntime,afterHours),null);
assert.equal(runtime.pauseMoveForInterruption({...lifecycleSession,paused:true},lifecycleRuntime,afterHours),null,'inconsistent pause timestamps fail closed');
const olderCheckpoint = {...lifecycleRuntime,lastCheckpointAt:undefined};
assert.equal(runtime.phaseElapsedMs(runtime.pauseMoveForInterruption(lifecycleSession,olderCheckpoint,afterHours).runtime,afterHours),0);
runtime.saveMoveRuntime(resumeRuntime);
assert.equal(runtime.loadMoveRuntime(lifecycleSession.id).lastCheckpointAt,resumeRuntime.lastCheckpointAt,'recovery anchor survives restart');
console.log('Move interruption recovery: cold restart, live suspension, resume, rest and invalid clock tests passed.');

const withProgress = { ...lifecycleRuntime, lastCheckpointAt: new Date(startMs + 10000).toISOString() };
const saved = runtime.pauseMoveForInterruption(lifecycleSession, withProgress, startMs + 130000);
assert.equal(runtime.phaseElapsedMs(saved.runtime, startMs + 130000), 10000);
assert.equal(Date.parse(saved.session.pausedAt) - startMs, 10000);
assert.equal(runtime.pauseMoveForInterruption(lifecycleSession, withProgress, startMs + 7000), null);
assert.equal(runtime.pauseMoveForInterruption(lifecycleSession, { ...withProgress, lastCheckpointAt: 'bad' }, afterHours), null);
assert.equal(runtime.pauseMoveForInterruption(saved.session, { ...saved.runtime, phasePausedAt: start.toISOString() }, afterHours), null);
