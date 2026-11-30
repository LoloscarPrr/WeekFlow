import { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync, getRandomBytesAsync } from 'expo-crypto';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { BACKUP_MAX_CHARS, parseLocalBackup } from './localBackup';

export const ENCRYPTED_BACKUP_FORMAT = 'weekflow-encrypted-backup';
export const ENCRYPTED_BACKUP_VERSION = 1;
export const BACKUP_KDF_ITERATIONS = 600_000;
const KDF = 'PBKDF2-HMAC-SHA256';
const CIPHER = 'AES-256-GCM';
const MAX_PLAINTEXT_BYTES = BACKUP_MAX_CHARS * 3;
const MAX_COMBINED_BYTES = MAX_PLAINTEXT_BYTES + 28;
export const MAX_ENCRYPTED_BACKUP_CHARS = Math.ceil(MAX_COMBINED_BYTES / 3) * 4 + 512;
type Envelope = { format: typeof ENCRYPTED_BACKUP_FORMAT; version: 1; kdf: typeof KDF;
  iterations: typeof BACKUP_KDF_ITERATIONS; cipher: typeof CIPHER; salt: string; combined: string };

function failure(): never { throw new Error('Encrypted backup could not be processed'); }
function passwordBytes(password: string) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) failure();
  return new TextEncoder().encode(password);
}
function aad(salt: string) {
  return new TextEncoder().encode(JSON.stringify([ENCRYPTED_BACKUP_FORMAT,ENCRYPTED_BACKUP_VERSION,KDF,BACKUP_KDF_ITERATIONS,CIPHER,salt]));
}
function combinedLength(value: string) {
  if (typeof value!=='string' || value.length < 40 || value.length > Math.ceil(MAX_COMBINED_BYTES/3)*4 ||
      value.length%4!==0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) failure();
  const length=value.length/4*3-(value.endsWith('==')?2:value.endsWith('=')?1:0);
  if(length<=28 || length>MAX_COMBINED_BYTES) failure();
  return length;
}
function parseEnvelope(source: string): Envelope {
  if(typeof source!=='string'||!source.length||source.length>MAX_ENCRYPTED_BACKUP_CHARS) failure();
  const raw: unknown=JSON.parse(source);
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) failure();
  const v=raw as Record<string,unknown>;
  if(Object.keys(v).length!==7 || v.format!==ENCRYPTED_BACKUP_FORMAT || v.version!==ENCRYPTED_BACKUP_VERSION ||
     v.kdf!==KDF || v.iterations!==BACKUP_KDF_ITERATIONS || v.cipher!==CIPHER ||
     typeof v.salt!=='string'||!/^[0-9a-f]{32}$/.test(v.salt)||typeof v.combined!=='string') failure();
  combinedLength(v.combined);
  return v as Envelope;
}
async function withKey<T>(password: string, salt: Uint8Array, operation:(key:AESEncryptionKey)=>Promise<T>):Promise<T> {
  const pass=passwordBytes(password);
  let derived: Uint8Array|undefined;
  try {
    derived=await pbkdf2Async(sha256,pass,salt,{c:BACKUP_KDF_ITERATIONS,dkLen:32,asyncTick:10});
    const key=await AESEncryptionKey.import(derived);
    return await operation(key);
  } finally { pass.fill(0); derived?.fill(0); }
}

// No disk I/O, network, password persistence or plaintext fallback.
export async function encryptLocalBackup(plaintext: string,password:string):Promise<string> {
  let bytes:Uint8Array|undefined;
  try {
    parseLocalBackup(plaintext);
    bytes=new TextEncoder().encode(plaintext);
    if(bytes.length>MAX_PLAINTEXT_BYTES) failure();
    const salt=await getRandomBytesAsync(16);
    if(salt.length!==16) failure();
    const saltHex=bytesToHex(salt);
    const combined=await withKey(password,salt,async key=>{
      const sealed=await aesEncryptAsync(bytes!,key,{additionalData:aad(saltHex),tagLength:16});
      if(sealed.ivSize!==12||sealed.tagSize!==16||sealed.combinedSize!==bytes!.length+28) failure();
      return await sealed.combined('base64');
    });
    if(typeof combined!=='string'||combinedLength(combined)!==bytes.length+28) failure();
    const envelope:Envelope={format:ENCRYPTED_BACKUP_FORMAT,version:ENCRYPTED_BACKUP_VERSION,kdf:KDF,
      iterations:BACKUP_KDF_ITERATIONS,cipher:CIPHER,salt:saltHex,combined};
    return JSON.stringify(envelope);
  } catch { return failure(); }
  finally { bytes?.fill(0); }
}

export async function decryptLocalBackup(source:string,password:string):Promise<string> {
  let bytes:Uint8Array|undefined;
  try {
    const envelope=parseEnvelope(source);
    const length=combinedLength(envelope.combined);
    const sealed=AESSealedData.fromCombined(envelope.combined);
    if(sealed.ivSize!==12||sealed.tagSize!==16||sealed.combinedSize!==length) failure();
    const decoded=await withKey(password,hexToBytes(envelope.salt),key=>
      aesDecryptAsync(sealed,key,{additionalData:aad(envelope.salt),output:'bytes'}));
    if(typeof decoded==='string') failure();
    bytes=decoded;
    if(bytes.length!==length-28||bytes.length>MAX_PLAINTEXT_BYTES) failure();
    const plaintext=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    parseLocalBackup(plaintext);
    return plaintext;
  } catch { return failure(); }
  finally { bytes?.fill(0); }
}
