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
    if (failWrite && key === 'second') throw Error('simulated write failure');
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
