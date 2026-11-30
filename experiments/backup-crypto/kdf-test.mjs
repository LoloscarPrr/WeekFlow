import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
const password = new TextEncoder().encode('Test only: áéíóú 🔐');
const salt = Uint8Array.from({length:16},(_,i)=>i);
const started=performance.now();
const key=await pbkdf2Async(sha256,password,salt,{c:600000,dkLen:32,asyncTick:10});
assert.deepEqual(Buffer.from(key),pbkdf2Sync(password,salt,600000,32,'sha256'));
console.log('KDF matches independent Node implementation; runner ms:',Math.round(performance.now()-started));
const nonce=randomBytes(12);
const plain=Buffer.from('Synthetic WeekFlow example');
const cipher=createCipheriv('aes-256-gcm',key,nonce,{authTagLength:16});
const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
const tag=cipher.getAuthTag();
function decrypt(data,tag,key) {
 const decipher=createDecipheriv('aes-256-gcm',key,nonce,{authTagLength:16});
 decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(data),decipher.final()]);
}
assert.deepEqual(decrypt(encrypted,tag,key),plain);
const tampered=Buffer.from(encrypted);tampered[0]^=1;
assert.throws(()=>decrypt(tampered,tag,key));
const wrong=Buffer.from(key);wrong[0]^=1;
assert.throws(()=>decrypt(encrypted,tag,wrong));
key.fill(0);password.fill(0);wrong.fill(0);
console.log('Node reference authenticated cipher rejects modified data and wrong key (not a native Expo test).');
