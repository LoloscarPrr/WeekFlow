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
const format = load('src/data/backup/localBackup.ts', () => { throw Error('unexpected dependency'); });
const { reviewBackupWithPort, reviewAndroidBackup, BACKUP_MAX_BYTES } = load('src/data/backup/reviewBackup.ts', name => {
  if (name === './localBackup') return format;
  if (name === 'react-native') return { Platform: { OS: 'ios', Version: 18 } };
  if (name === 'expo-document-picker' || name === 'expo-file-system/legacy') return {};
  throw Error('unexpected dependency '+name);
});
const text = format.createLocalBackup([{key:'user-profile',value:{name:'Private example',scheduleName:'Shift'}}],new Date('2026-11-29T12:00:00.000Z'));
const size = Buffer.byteLength(text);
async function run() {
  const calls=[];
  const original='content://provider/original.json', scratch='file:///cache/isolated';
  const port = {
    async pick(){return {uri:original,size};},
    async info(uri){assert.ok([original,scratch+'/review.json'].includes(uri));return {exists:true,isDirectory:false,size};},
    async createScratch(){calls.push('scratch');return scratch;},
    async copy(from,to){assert.equal(from,original);assert.equal(to,scratch+'/review.json');calls.push('copy');},
    async read(uri){assert.equal(uri,scratch+'/review.json');calls.push('read');return text;},
    async removeScratch(uri){assert.equal(uri,scratch);calls.push('cleanup');},
  };
  assert.equal((await reviewAndroidBackup()).status,'unavailable');
  let result=await reviewBackupWithPort(port);
  assert.equal(result.status,'preview');
  assert.equal(result.preview.recordCount,1);
  assert.equal(result.preview.version,1);
  assert.ok(!JSON.stringify(result).includes('Private example'));
  assert.deepEqual(calls,['scratch','copy','read','cleanup']);
  calls.length=0;
  assert.equal((await reviewBackupWithPort({...port,pick:async()=>null})).status,'cancelled');
  assert.equal((await reviewBackupWithPort({...port,pick:async()=>({uri:'https://example.com/file',size})})).status,'invalid');
  assert.equal((await reviewBackupWithPort({...port,pick:async()=>({uri:original,size:BACKUP_MAX_BYTES+1})})).status,'too-large');
  assert.equal((await reviewBackupWithPort({...port,info:async()=>({exists:true,isDirectory:false,size:0})})).status,'too-large');
  assert.deepEqual(calls,[]);
  assert.equal((await reviewBackupWithPort({...port,info:async uri=>({exists:true,isDirectory:false,size:uri===original?size:size+1})})).status,'failed');
  assert.deepEqual(calls,['scratch','copy','cleanup']);
  calls.length=0;
  assert.equal((await reviewBackupWithPort({...port,read:async()=>'{invalid'})).status,'invalid');
  assert.equal(calls.at(-1),'cleanup');
  assert.equal((await reviewBackupWithPort({...port,copy:async()=>{throw Error('copy failed');}})).status,'failed');
  assert.equal(calls.at(-1),'cleanup');
  assert.equal((await reviewBackupWithPort({...port,removeScratch:async()=>{throw Error('denied');}})).status,'cleanup-failed');
  assert.equal((await reviewBackupWithPort({...port,read:async()=> 'x'.repeat(format.BACKUP_MAX_CHARS+1)})).status,'too-large');
  let inspected=null;
  result=await reviewBackupWithPort(port,value=>{assert.equal(calls.at(-1),'cleanup');inspected=value;});
  assert.equal(result.status,'preview');
  assert.equal(inspected,text);
  inspected=null;
  assert.equal((await reviewBackupWithPort({...port,removeScratch:async()=>{throw Error('denied');}},value=>{inspected=value;})).status,'cleanup-failed');
  assert.equal(inspected,null);
  let decoded=null;
  result=await reviewBackupWithPort(port,value=>{decoded=value;},{maxBytes:10000,maxChars:10000,decode:async value=>{assert.equal(value,text);return text;}});
  assert.equal(result.status,'preview');
  assert.equal(decoded,text);
  decoded=null;
  result=await reviewBackupWithPort(port,value=>{decoded=value;},{maxBytes:10000,maxChars:10000,decode:async()=>{throw Error('bad password');}});
  assert.equal(result.status,'invalid');
  assert.equal(decoded,null);
  const ui=fs.readFileSync('app/privacy.tsx','utf8');
  assert.match(ui,/Abrir respaldo cifrado/);
  assert.match(ui,/Abrir respaldo antiguo/);
  assert.match(ui,/decode: text => decryptLocalBackup\(text, secret\)/);
  assert.match(ui,/No se ha modificado tu información/);
  assert.match(ui,/Revisa un archivo compatible para habilitar la restauración./);
  assert.doesNotMatch(fs.readFileSync('src/data/backup/reviewBackup.ts','utf8'),/SQLiteStateStore|\.writeBatch\(|fetch\(/);
  console.log('Backup read-only inspection and cleanup tests passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
