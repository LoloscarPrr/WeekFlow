const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../src/move/useMoveController.ts'), 'utf8');
assert.ok(source.includes('nextMoveClockDelayMs('), 'controller must use elapsed-second-aligned clock');
assert.ok(source.includes('const timer = setTimeout(() => {') && source.includes('const now = Date.now();') && source.includes('observedTick.current = now;') && source.includes('setClockMs(now);'), 'timer uses observed foreground wall clock');
assert.ok(source.includes('clearTimeout(timer)'), 'pending timeout is cancelled on pause/unmount/phase change');
assert.ok(source.includes('clockMs]'), 'clock update re-arms next one-second tick');
assert.doesNotMatch(source, /setInterval\(\(\) => setClockMs\(Date\.now\(\)\), 500\)/, '500ms polling must not return');
assert.match(source, /const minuteBucket = Math\.floor\(clockMs \/ 60_000\)/, 'shift derived by minute');
assert.match(source, /\[weekState, minuteBucket\]/, 'shift memoization must respect week changes');
assert.match(source, /\[lastRecord, localDay\]/, 'doneToday must update on calendar day change');
assert.match(source, /if \(!activeSession \|\| activeSession\.paused \|\| !runtime\) return/, 'no ticking while paused or inactive');
assert.match(source, /Date\.now\(\)/, 'stopwatch clock uses actual timestamps');
console.log('Move timer cadence integration structure checks passed.');

assert.match(source,/AppState\.addEventListener\('change'/);
assert.match(source,/subscription\.remove\(\)/);
assert.match(source,/if \(!foregroundReady \|\| !foregroundRef.current \|\| AppState.currentState !== 'active'\) return/);
assert.match(source,/pauseStoredSession\(observedTick.current\)/);
assert.match(source,/if \(!pauseStoredSession\(\)\) throw/);
assert.match(source,/const active = loadActiveMoveSession\(\)/);
assert.match(source,/paused.session === active \|\| saveMoveCheckpoint\(paused.session, paused.runtime\)/);
assert.match(source,/if \(recoveryBlocked \|\| !foregroundReady\) return/);
assert.ok(source.indexOf('foregroundRef.current = false;',source.indexOf('const suspend =')) < source.indexOf('pauseStoredSession(observedTick.current)'),'suspension closes gate before persisting');
assert.match(fs.readFileSync(path.join(__dirname,'../src/move/MoveScreen.tsx'),'utf8'),/Reintentar recuperación/);
console.log('Move foreground gate, lifecycle subscription and retry structure checks passed.');
