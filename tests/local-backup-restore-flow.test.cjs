const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const mod={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/data/backup/restoreFlow.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText,{exports:mod.exports,module:mod,require(){throw Error('unexpected import');}});
const {executePreparedRestore,executePreparedUndo}=mod.exports;
async function run(){
 let calls=[],active=true;
 const plan={summary:{existingGroups:1},apply(){calls.push('apply');return 'applied';}};
 const ports={stillActive:()=>active,exportBefore:async()=>{calls.push('backup');return {status:'saved',recordCount:1};},
  onCommitted:()=>calls.push('committed'),reconcile:async()=>{calls.push('reminders');}};
 assert.equal((await executePreparedRestore(plan,false,ports)).status,'cancelled');
 assert.deepEqual(calls,[]);
 assert.equal((await executePreparedRestore(plan,true,{...ports,exportBefore:async()=>({status:'failed'})})).status,'backup-failed');
 assert.deepEqual(calls,[]);
 assert.equal((await executePreparedRestore(plan,true,{...ports,exportBefore:async()=>{active=false;return {status:'saved',recordCount:1};}})).status,'cancelled');
 assert.deepEqual(calls,[]);
 active=true;
 assert.equal((await executePreparedRestore(plan,true,ports)).status,'applied');
 assert.deepEqual(calls,['backup','apply','committed','reminders']);
 calls=[];
 assert.equal((await executePreparedRestore({...plan,apply:()=>{calls.push('apply');return 'conflict';}},true,ports)).status,'conflict');
 assert.deepEqual(calls,['backup','apply']);
 calls=[];
 const fresh={...plan,summary:{existingGroups:0}};
 const result=await executePreparedRestore(fresh,true,{...ports,reconcile:async()=>{throw Error('native failure');}});
 assert.equal(result.status,'applied');
 assert.equal(result.remindersPending,true);
 assert.deepEqual(calls,['apply','committed']);
 calls=[];
 assert.equal((await executePreparedUndo({undo:()=>{calls.push('undo');return 'undone';}},true,ports)).status,'undone');
 assert.deepEqual(calls,['undo','committed','reminders']);
 const ui=fs.readFileSync('app/privacy.tsx','utf8');
 assert.match(ui,/onPress=\{confirmRestore\}/);
 assert.match(ui,/prepareCoreRestore\(text, 'combined', sqliteStateStore\)/);
 assert.match(ui,/preparedRef.current === plan/);
 assert.match(ui,/exportBefore: \(\) => secret === undefined/);
 assert.match(ui,/requestPassword\('restore', plan\)/);
 assert.match(ui,/onPress=\{confirmUndo\}/);
 assert.match(ui,/onPress=\{confirmDiscard\}/);
 assert.match(ui,/reloadAppAsync\('WeekFlow restore committed'\)/);
 console.log('Prepared restore confirmation, external backup, conflict, and post-commit reconciliation tests passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
