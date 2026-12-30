import {env} from 'cloudflare:workers';
import {timingSafeEqual} from 'node:crypto';
export const PASSWORD_MIN=15;
export const PASSWORD_MAX=128;
// Workers production caps PBKDF2 iterations. HMAC pre-hashing with a separately
// held random server secret protects the database hashes against offline guessing.
export const PASSWORD_ITERATIONS=100_000;
export const normalizeEmail=(v:string)=>v.trim().toLowerCase();
export const acceptablePassword=(p:unknown,email:string):p is string=>typeof p==='string'&&p.length>=PASSWORD_MIN&&p.length<=PASSWORD_MAX&&p.toLowerCase()!==email;
const hex=(b:Uint8Array)=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
const bytes=(s:string)=>Uint8Array.from(s.match(/../g)||[],v=>parseInt(v,16));
async function derive(password:string,salt:string){
 const pepper=env.APP_PASSWORD_PEPPER;
 if(!pepper||!/^[a-f0-9]{64}$/.test(pepper))throw Error('Password configuration unavailable');
 const k=await crypto.subtle.importKey('raw',bytes(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const pre=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(password));
 const material=await crypto.subtle.importKey('raw',pre,'PBKDF2',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:PASSWORD_ITERATIONS},material,256));
}
export async function makePassword(password:string){
 const salt=hex(crypto.getRandomValues(new Uint8Array(16)));
 return {salt:'v2:'+salt,hash:hex(await derive(password,salt))};
}
export async function verifyPassword(password:string,salt:string,hash:string){
 if(!/^v2:[a-f0-9]{32}$/.test(salt)||!/^[a-f0-9]{64}$/.test(hash))return false;
 return timingSafeEqual(await derive(password,salt.slice(3)),bytes(hash));
}
