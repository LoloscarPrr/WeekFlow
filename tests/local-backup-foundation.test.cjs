const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, resolve) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports: mod.exports, module: mod, require: resolve, Date });
  return mod.exports;
}
const format = load('src/data/backup/localBackup.ts', () => { throw Error('unexpected dependency'); });
const { createLocalBackup, parseLocalBackup, previewLocalBackup, BACKUP_KEYS } = format;
const now = new Date('2026-11-28T12:00:00.000Z');
const data = [{ key: 'user-profile', value: { name: 'Test', scheduleName: 'Turno' } },
  { key: 'food-history', value: [{ date: '2026-11-28', entries: [] }] }];
const serialized = createLocalBackup(data, now);
assert.equal(JSON.stringify(parseLocalBackup(serialized).entries), JSON.stringify(data));
assert.equal(previewLocalBackup(serialized).recordCount, 2);
assert.equal(previewLocalBackup(serialized).createdAt, now.toISOString());
assert.ok(!JSON.stringify(previewLocalBackup(serialized)).includes('Test'));
const envelope = JSON.parse(serialized);
const parse = changes => parseLocalBackup(JSON.stringify({ ...envelope, ...changes }));
assert.throws(() => parse({ version: 2 }), /Unsupported/);
assert.throws(() => parse({ format: 'other' }), /Unsupported/);
assert.throws(() => parse({ createdAt: '2026-02-30T00:00:00.000Z' }), /Unsupported/);
assert.throws(() => parse({ entries: [] }), /Unsupported/);
assert.throws(() => parse({ entries: [data[0], data[0]] }), /record invalid/);
assert.throws(() => parse({ entries: [{ key: 'notification-preferences', value: {} }] }), /record invalid/);
assert.throws(() => parse({ entries: [{ key: 'move-runtime-v1', value: {} }] }), /record invalid/);
assert.throws(() => parse({ entries: [{ key: 'food-history', value: {} }] }), /shape invalid/);
assert.throws(() => parse({ entries: [{ key: 'user-profile', value: { name: 42 } }] }), /shape invalid/);
assert.throws(() => parse({ extra: true }), /Unsupported/);
assert.throws(() => parseLocalBackup('{sensitive invalid input'), /Backup JSON invalid/);
assert.throws(() => parseLocalBackup(' '.repeat(format.BACKUP_MAX_CHARS + 1)), /size invalid/);
assert.throws(() => createLocalBackup([{ key: 'food-history', value: [{ amount: Infinity }] }], now), /non-JSON/);
const polluted = JSON.parse('{"name":"x","scheduleName":"x","__proto__":{"polluted":true}}');
assert.throws(() => createLocalBackup([{ key: 'user-profile', value: polluted }], now), /unsupported property/);
let nested = {};
for (let i = 0; i < 34; i++) nested = { nested };
assert.throws(() => createLocalBackup([{ key: 'move-preferences', value: nested }], now), /nesting/);
const service = load('src/data/backup/backupService.ts', name => {
  if (name === './localBackup') return format;
  if (name === '../local/sqlite/SQLiteStateStore') return { sqliteStateStore: null };
  throw Error('unexpected dependency');
});
const values = new Map(data.map(entry => [entry.key, entry.value]));
values.set('notification-preferences', { enabled: true });
values.set('move-runtime-v1', { active: true });
values.set('brain-confirmed-weekly-plan-v1', null);
const reads = [];
const reader = { read(key) { reads.push(key); return values.get(key) ?? null; } };
assert.equal(service.captureLocalBackup(reader, now), serialized);
assert.equal(JSON.stringify(reads), JSON.stringify(BACKUP_KEYS));
assert.throws(() => service.captureLocalBackup({ read() { throw Error('unreadable'); } }, now), /unreadable/);
assert.throws(() => service.captureLocalBackup({ read() { return null; } }, now), /Unsupported/);
assert.doesNotMatch(fs.readFileSync('src/data/backup/backupService.ts','utf8'), /\.writeBatch\(|\.write\(|\.delete\(|fetch\(/);
console.log('Versioned local backup foundation and export isolation tests passed.');
