const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, resolve) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: mod.exports, module: mod, require: resolve, Date });
  return mod.exports;
}
const backup = load('src/data/backup/localBackup.ts', () => { throw Error('unexpected dependency'); });
const text = backup.createLocalBackup([{key:'user-profile',value:{name:'Example',scheduleName:'Turno'}}],new Date('2026-11-28T12:00:00.000Z'));
const moduleApi = load('src/data/backup/exportBackup.ts', name => {
  if (name === 'react-native') return {Platform:{OS:'ios',Version:18}};
  if (name === 'expo-file-system/legacy') return {};
  if (name === './backupService') return {captureLocalBackup:()=>text};
  if (name === './localBackup') return backup;
  throw Error('unexpected dependency');
});
const {exportBackupWithPort,exportAndroidBackup} = moduleApi;
async function run() {
  const calls=[];
  let stored='';
  const port={
    async chooseDirectory(){calls.push('choose');return {granted:true,directoryUri:'folder'};},
    async createFile(folder,name,mime){assert.equal(folder,'folder');assert.match(name,/^WeekFlow-respaldo-/);assert.equal(mime,'application/json');calls.push('create');return 'new-file';},
    async write(uri,value){assert.equal(uri,'new-file');calls.push('write');stored=value;},
    async read(uri){assert.equal(uri,'new-file');calls.push('read');return stored;},
    async remove(uri){assert.equal(uri,'new-file');calls.push('remove');},
  };
  assert.equal((await exportAndroidBackup()).status,'unavailable');
  let r=await exportBackupWithPort(port,()=>text);
  assert.equal(r.status,'saved');assert.equal(r.recordCount,1);assert.equal(stored,text);
  assert.deepEqual(calls,['choose','create','write','read']);
  calls.length=0;
  r=await exportBackupWithPort({...port,chooseDirectory:async()=>({granted:false})},()=>text);
  assert.equal(r.status,'cancelled');assert.deepEqual(calls,[]);
  r=await exportBackupWithPort(port,()=>'{invalid');
  assert.equal(r.status,'failed');assert.deepEqual(calls,[]);
  r=await exportBackupWithPort({...port,read:async()=>''},()=>text);
  assert.equal(r.status,'failed');assert.equal(calls.at(-1),'remove');
  r=await exportBackupWithPort({...port,write:async()=>{throw Error('disk full');},remove:async()=>{throw Error('denied');}},()=>text);
  assert.equal(r.status,'partial');
  calls.length=0;
  r=await exportBackupWithPort(port,()=>text,async()=>{throw Error('encryption failed');});
  assert.equal(r.status,'failed');
  assert.deepEqual(calls,[]);
  r=await exportBackupWithPort(port,()=>text,async()=> 'encrypted-example');
  assert.equal(r.status,'saved');
  assert.equal(stored,'encrypted-example');
  const screen=fs.readFileSync('app/privacy.tsx','utf8');
  assert.match(screen,/exportAndroidBackup\(text => encryptLocalBackup\(text, secret\)\)/);
  assert.match(screen,/secureTextEntry/);
  assert.match(screen,/Revisa un archivo compatible para habilitar la restauración./);
  assert.match(screen,/backupLock.current/);
  assert.match(screen,/onPress=\{confirmBackup\}/);
  console.log('Local backup export cancellation, readback and failure cleanup tests passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
