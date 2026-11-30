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
const windowApi = load('src/domain/services/weekWindow.ts', name => {
  if (name === '../defaults') return defaults;
  if (name === './calendarDate') return calendar;
  throw Error('unexpected import '+name);
});
const { prepareCoreRestore, undoCoreRestore, RESTORE_CHECKPOINT_KEY } =
  load('src/data/backup/coreRestore.ts', name => {
    if (name === './localBackup') return format;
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
assert.match(fs.readFileSync('app/privacy.tsx','utf8'),/Restaurar respaldo: aún no disponible/);
console.log('Core restore and undo transaction tests passed (mock native database).');
