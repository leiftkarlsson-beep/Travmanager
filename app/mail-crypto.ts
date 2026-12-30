// Server-only helper. Purpose-separated AES-GCM key; never put the pepper or API key in client code.
const encoder=new TextEncoder();
const context=encoder.encode('TravManager:mail-settings:v1');
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
function unhex(value:string){if(!/^(?:[a-f0-9]{2})+$/.test(value))throw Error('Invalid encrypted value');return Uint8Array.from(value.match(/../g)!,v=>parseInt(v,16));}
export function validResendKey(key:unknown):key is string{return typeof key==='string'&&/^re_[A-Za-z0-9_-]{12,200}$/.test(key);}
export function canEncrypt(pepper:unknown):pepper is string{return typeof pepper==='string'&&/^[a-f0-9]{64}$/.test(pepper);}
async function encryptionKey(pepper:string){
 if(!canEncrypt(pepper))throw Error('Mail settings unavailable');
 const input=await crypto.subtle.importKey('raw',unhex(pepper),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:context,info:encoder.encode('resend-api-key')},input,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealMailKey(apiKey:string,pepper:string){
 if(!validResendKey(apiKey))throw Error('Invalid API key format');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context},await encryptionKey(pepper),encoder.encode(apiKey));
 return {iv:hex(iv),ciphertext:hex(new Uint8Array(ciphertext))};
}
export async function unsealMailKey(ciphertext:string,iv:string,pepper:string){
 if(iv.length!==24||ciphertext.length>500)throw Error('Invalid encrypted value');
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(iv),additionalData:context},await encryptionKey(pepper),unhex(ciphertext));
 const key=new TextDecoder().decode(bytes);if(!validResendKey(key))throw Error('Invalid key');return key;
}
