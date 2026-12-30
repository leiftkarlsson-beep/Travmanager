export const IDLE_MS = 30 * 60 * 1000;
export const SESSION_COOKIE = '__Host-travmanager_session_v1';
export const VALID_LEASE = 'user_id=? AND token_hash=? AND last_active_at>?';
export const idleCutoff = (now:number) => now-IDLE_MS;
export const expiresAt = (lastActive:number) => lastActive+IDLE_MS;
export const validToken = (token:string) => /^[a-f0-9]{64}$/.test(token);
export function createToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');}
export async function tokenHash(token:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');}
