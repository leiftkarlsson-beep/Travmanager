import {resendWebhookStatus} from "../worker/resend-webhook.mjs";
import {env} from "cloudflare:workers";
import {MAILBOX,addressOf,validInbound,validId,validEmail,scoped,safeMail,readResend,sendResend,type SendResult} from "./bangz-resend";
import {canEncrypt,sealMailKey,unsealMailKey,validResendKey} from "./mail-crypto";
import {brand,existingSendKey,existingReadKey,legacyFrom} from "./bangz-mail-config";
const db=()=>{if(!env.DB)throw Error("Databasen saknas");return env.DB};
const stamp=()=>Date.now();
const testRecipient=()=>validEmail(env.TM_MAIL_TEST_RECIPIENT)?env.TM_MAIL_TEST_RECIPIENT:"";
async function decrypt(kind:string){try{const r=await db().prepare("SELECT ciphertext,iv FROM bangz_mail_keys WHERE kind=?").bind(kind).first<{ciphertext:string;iv:string}>();return r&&canEncrypt(env.APP_PASSWORD_PEPPER)?await unsealMailKey(r.ciphertext,r.iv,env.APP_PASSWORD_PEPPER):undefined}catch{return undefined}}
export async function sendConfig(){const key=env.RESEND_SEND_API_KEY||await existingSendKey()||await decrypt("send");const from=env.RESEND_ADMIN_FROM||env.CONTACT_FROM_EMAIL||legacyFrom()||brand+" <"+MAILBOX+">";return {key,from:addressOf(from)===MAILBOX?from:brand+" <"+MAILBOX+">"}}
async function config(){const s=await sendConfig(),r=await db().prepare("SELECT inbound FROM bangz_mail_settings WHERE id=1").first<{inbound:string}>();let inbound=r?.inbound??env.RESEND_ADMIN_INBOUND??"";if(!validInbound(inbound))inbound="";return {...s,readKey:env.RESEND_MAILBOX_READ_KEY||await existingReadKey()||await decrypt("read")||(env.RESEND_SEND_API_KEY?env.RESEND_API_KEY:undefined),inbound:inbound.toLowerCase()}}
export async function bridgeStatus(){const c=await config(),last=await db().prepare("SELECT id,created,status,provider_id,http_status FROM bangz_mail_events WHERE kind='test' ORDER BY created DESC LIMIT 1").first();return {webhook:await resendWebhookStatus(env,"travmanager@inbound.bangz.se"),configured:!!c.key,receiveConfigured:!!c.readKey&&!!c.inbound,readKeyConfigured:!!c.readKey,from:c.from,inbound:c.inbound,recipient:testRecipient(),canSave:canEncrypt(env.APP_PASSWORD_PEPPER),lastTest:last??null}}
export async function bridgeTest(){const c=await config();if(!c.key||!testRecipient())return {delivery:"not_configured"};const id=crypto.randomUUID(),time=stamp();const inserted=await db().prepare("INSERT INTO bangz_mail_events(id,kind,recipient,created,status) SELECT ?,'test',?,?,'sending' WHERE NOT EXISTS(SELECT 1 FROM bangz_mail_events WHERE kind='test' AND created>?) AND (SELECT COUNT(*) FROM bangz_mail_events WHERE kind='test' AND created>?)<3").bind(id,testRecipient(),time,time-60000,time-3600000).run();if(!inserted.meta.changes)return {delivery:"rate_limit"};const result=await sendResend(c.key,c.from,{id:"test-"+id,to:testRecipient(),subject:brand+" – test av e-postintegration "+id.slice(0,8),text:"Detta är Bangz uttryckligen beställda test av "+brand+"s Resend-integrering. Inga kunduppgifter ingår. Referens: "+id,replyTo:MAILBOX});await finish(id,result);return {...result,id}}
async function finish(id:string,r:SendResult){await db().prepare("UPDATE bangz_mail_events SET status=?,provider_id=?,http_status=? WHERE id=? AND status='sending'").bind(r.delivery,r.providerId||null,r.httpStatus||null,id).run()}
function fail(error:string,status=400){return Response.json({error},{status,headers:{"Cache-Control":"no-store"}})}
function ok(data:unknown){return Response.json(data,{headers:{"Cache-Control":"no-store"}})}
export async function bridgeGet(req:Request){try{
 const c=await config(),url=new URL(req.url),id=url.searchParams.get("message"),cursor=url.searchParams.get("after");
 if(url.searchParams.get("check")==="1"){const last:any=(await bridgeStatus()).lastTest;if(!last?.provider_id||!c.readKey)return ok({providerEvent:null});const r=await readResend(c.readKey,"/emails/"+last.provider_id);return ok({providerEvent:typeof r.last_event==="string"?r.last_event:null})}
 if(url.searchParams.get("folder")==="inbox"||id){if(!c.readKey||!c.inbound)return fail("Ange separat läsnyckel och exakt vidarebefordringsadress.",412);
 if(id){if(!validId(id))return fail("Ogiltigt meddelande.");const row=await readResend(c.readKey,"/emails/receiving/"+id);return scoped(row,c.inbound)?ok({message:safeMail(row)}):fail("Meddelandet tillhör inte appens inkorg.",404)}
 if(cursor&&!validId(cursor))return fail("Ogiltig sidmarkör.");
 const r=await readResend(c.readKey,"/emails/receiving?limit=50"+(cursor?"&after="+cursor:"")),rows=Array.isArray(r.data)?r.data:[];
 return ok({messages:rows.filter((x:any)=>validId(x.id)&&scoped(x,c.inbound)).map(safeMail),next:r.has_more&&validId(rows.at(-1)?.id)?rows.at(-1).id:null})}
 return ok(await bridgeStatus())
 }catch{return fail("E-poststatus kunde inte hämtas. Kontrollera Resend-behörigheten.",502)}}
export async function bridgePost(req:Request){try{
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return fail("Ogiltig begäran.",403);
 const raw=await req.text();if(raw.length>16000)return fail("För lång begäran.");const b=JSON.parse(raw);
 if(b.action==="test"&&b.confirm===true)return ok(await bridgeTest());
 if(b.action==="settings"&&b.confirm===true&&(b.inbound===""||validInbound(b.inbound))){await db().prepare("INSERT INTO bangz_mail_settings(id,inbound,updated) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET inbound=excluded.inbound,updated=excluded.updated").bind(b.inbound.toLowerCase(),stamp()).run();return ok(await bridgeStatus())}
 if(b.action==="key"&&["send","read"].includes(b.kind)&&validResendKey(b.key)&&canEncrypt(env.APP_PASSWORD_PEPPER)&&b.confirm===true){
 const c=await config();if(b.kind==="send"&&(env.RESEND_SEND_API_KEY||await existingSendKey())||b.kind==="read"&&(env.RESEND_MAILBOX_READ_KEY||await existingReadKey()))return fail("Den befintliga nyckeln bevaras; hantera den i ursprunglig konfiguration.",409);
 const sealed=await sealMailKey(b.key,env.APP_PASSWORD_PEPPER);await db().prepare("INSERT INTO bangz_mail_keys(kind,ciphertext,iv) VALUES(?,?,?) ON CONFLICT(kind) DO UPDATE SET ciphertext=excluded.ciphertext,iv=excluded.iv").bind(b.kind,sealed.ciphertext,sealed.iv).run();return ok(await bridgeStatus())}
 if(b.action==="reply"&&b.confirm===true&&validId(b.id)&&validId(b.requestId)&&typeof b.text==="string"&&b.text.trim()&&b.text.length<=6000){
 const c=await config();if(!c.key||!c.readKey||!c.inbound)return fail("Anslut e-post först.",412);
 const r=await readResend(c.readKey,"/emails/receiving/"+b.id);if(!scoped(r,c.inbound))return fail("Meddelandet tillhör inte appen.",404);
 const m=safeMail(r);if(!validEmail(m.recipient)||b.recipient!==m.recipient)return fail("Kontrollera mottagaren.");
 const id="reply-"+b.requestId,time=stamp();const ins=await db().prepare("INSERT OR IGNORE INTO bangz_mail_events(id,kind,recipient,created,status) SELECT ?,'reply',?,?,'sending' WHERE (SELECT COUNT(*) FROM bangz_mail_events WHERE kind='reply' AND created>?)<30").bind(id,m.recipient,time,time-3600000).run();
 if(!ins.meta.changes)return fail("Redan registrerat svar eller utskicksgräns. Kontrollera tidigare status.",409);
 const result=await sendResend(c.key,c.from,{id,to:m.recipient,subject:/^re:/i.test(m.subject)?m.subject:"Re: "+m.subject,text:b.text.trim(),replyTo:MAILBOX});await finish(id,result);return ok(result)}
 return fail("Kontrollera uppgifterna.");
 }catch{return fail("Åtgärden kunde inte bekräftas. Kontrollera status före nytt försök.",502)}}
