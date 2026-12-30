import {env} from "cloudflare:workers";
import {cookies} from "next/headers";
import {getChatGPTUser} from "./chatgpt-auth";
import {SESSION_COOKIE,validToken,tokenHash,IDLE_MS} from "./session-policy";
export function isAdmin(email:string){return !!env.TM_ADMIN_EMAIL&&email.toLowerCase()===env.TM_ADMIN_EMAIL.toLowerCase()}
export async function getAppUser(){
 const identity=await getChatGPTUser();if(!identity||!env.DB)return null;
 const token=(await cookies()).get(SESSION_COOKIE)?.value||"";if(!validToken(token))return null;
 const u=await env.DB.prepare("SELECT a.id,a.email,a.name,a.company,s.active FROM tm_accounts a JOIN tm_sessions s ON s.user=a.id WHERE a.id=? AND s.token=? AND s.active>? AND a.status='Aktiv' AND a.email=?").bind(identity.userId,await tokenHash(token),Date.now()-IDLE_MS,identity.email.toLowerCase()).first<any>();
 return u?{userId:u.id,email:u.email,displayName:u.name,company:u.company,expiresAt:u.active+IDLE_MS,admin:isAdmin(u.email)}:null
}
export async function activeLicense(db:D1Database,user:string){
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Stockholm",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const free=await db.prepare("SELECT f.*,a.status account_status FROM tm_free_accounts f JOIN tm_accounts a ON a.id=f.user_id AND a.email=f.email WHERE f.user_id=?").bind(user).first<any>();
 if(free&&free.status!=="Betalkonto")return free.status==="Aktiv"&&free.account_status==="Aktiv"&&free.start_date<=today&&free.end_date>=today?{id:free.id,name:free.package_name,pack:free.pack,horse_limit:free.horse_limit,starts:free.start_date,expires:free.end_date,mode:"free",price:0,status:"free"}:null;
 return db.prepare("SELECT * FROM tm_orders WHERE user=? AND status='paid' AND starts<=? AND expires>? AND mode=? ORDER BY expires DESC LIMIT 1").bind(user,new Date().toISOString(),new Date().toISOString(),env.TM_TEST_MODE==="true"?"test":"live").first<any>()}
