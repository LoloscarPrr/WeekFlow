const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const crypto=require('node:crypto');
function load(path,resolve){
 const mod={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 // Native mocks and ESM crypto dependencies must share the same JS realm.
 // A separate VM creates foreign options objects and typed-array prototypes.
 const execute=vm.runInThisContext('(function(exports,module,require){'+code+'\n})',{filename:path});
 execute(mod.exports,mod,resolve);
 return mod.exports;
}
function sealed(bytes){
 return {ivSize:12,tagSize:16,combinedSize:bytes.length,
  raw:bytes,async combined(encoding){assert.equal(encoding,'base64');return bytes.toString('base64');}};
}
const native={
 AESEncryptionKey:{async import(bytes){assert.equal(bytes.length,32);return Buffer.from(bytes);}},
 AESSealedData:{fromCombined(value){return sealed(Buffer.from(value,'base64'));}},
 async getRandomBytesAsync(n){return crypto.randomBytes(n);},
 async aesEncryptAsync(bytes,key,options){
  const iv=crypto.randomBytes(12);
  assert.equal(options.tagLength,16);
  const cipher=crypto.createCipheriv('aes-256-gcm',key,iv,{authTagLength:16});
  cipher.setAAD(Buffer.from(options.additionalData));
  return sealed(Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]));
 },
 async aesDecryptAsync(data,key,options){
  assert.equal(options.output,'bytes');
  const raw=data.raw;
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,raw.subarray(0,12),{authTagLength:16});
  decipher.setAAD(Buffer.from(options.additionalData));
  decipher.setAuthTag(raw.subarray(-16));
  return new Uint8Array(Buffer.concat([decipher.update(raw.subarray(12,-16)),decipher.final()]));
 }
};
async function run(){
 const modules={
  '@noble/hashes/pbkdf2.js':await import('@noble/hashes/pbkdf2.js'),
  '@noble/hashes/sha2.js':await import('@noble/hashes/sha2.js'),
  '@noble/hashes/utils.js':await import('@noble/hashes/utils.js')
 };
 const format=load('src/data/backup/localBackup.ts',()=>{throw Error('unexpected import');});
 const enc=load('src/data/backup/encryptedBackup.ts',name=>{
  if(name==='expo-crypto')return native;
  if(name==='./localBackup')return format;
  if(modules[name])return modules[name];
  throw Error('unexpected import '+name);
 });
 const password='Frase segura de prueba 🔐';
 const plain=format.createLocalBackup([{key:'user-profile',value:{name:'Nombre privado áéíóú',scheduleName:'Turno'}}],new Date('2026-11-30T12:00:00.000Z'));
 const encrypted=await enc.encryptLocalBackup(plain,password);
 assert.ok(!encrypted.includes('Nombre privado'));
 assert.equal(await enc.decryptLocalBackup(encrypted,password),plain);
 const env=JSON.parse(encrypted);
 const other=JSON.parse(await enc.encryptLocalBackup(plain,password));
 assert.notEqual(other.salt,env.salt);
 assert.notEqual(other.combined,env.combined);
 assert.equal(env.iterations,600000);
 assert.equal(env.salt.length,32);
 // Independent Node decryption of produced envelope and AAD contract.
 const key=crypto.pbkdf2Sync(Buffer.from(password,'utf8'),Buffer.from(env.salt,'hex'),600000,32,'sha256');
 const raw=Buffer.from(env.combined,'base64');
 const decipher=crypto.createDecipheriv('aes-256-gcm',key,raw.subarray(0,12),{authTagLength:16});
 decipher.setAAD(Buffer.from(JSON.stringify([env.format,env.version,env.kdf,env.iterations,env.cipher,env.salt])));
 decipher.setAuthTag(raw.subarray(-16));
 assert.equal(Buffer.concat([decipher.update(raw.subarray(12,-16)),decipher.final()]).toString('utf8'),plain);
 key.fill(0);
 const reject=source=>assert.rejects(enc.decryptLocalBackup(source,password),/Encrypted backup could not be processed/);
 await assert.rejects(enc.decryptLocalBackup(encrypted,'Different passphrase'),/Encrypted backup could not be processed/);
 raw[12]^=1;
 await reject(JSON.stringify({...env,combined:raw.toString('base64')}));
 await reject(JSON.stringify({...env,salt:'00'.repeat(16)}));
 await reject(JSON.stringify({...env,iterations:900000000}));
 await reject(JSON.stringify({...env,version:2}));
 await reject(JSON.stringify({...env,cipher:'AES-128-GCM'}));
 await reject(JSON.stringify({...env,extra:true}));
 await reject(JSON.stringify({...env,combined:'AAAA'}));
 await reject(' '.repeat(enc.MAX_ENCRYPTED_BACKUP_CHARS+1));
 await reject(plain);
 await assert.rejects(enc.encryptLocalBackup(plain,'short'),/Encrypted backup could not be processed/);
 await assert.rejects(enc.encryptLocalBackup('not a backup',password),/Encrypted backup could not be processed/);
 console.log('Encrypted backup roundtrip, Unicode, Node interoperability, tamper and format rejection passed (Node-backed Expo mock).');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
