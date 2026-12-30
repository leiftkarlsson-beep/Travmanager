// Adapted from Företagskollen worker/api.js: distinct send/read keys, scoped
// receiving, HTTPS, no raw provider errors, bounded requests and idempotency.
export const MAILBOX="info@bangz.se";
export const TEST_RECIPIENT="test@example.invalid";
export const validEmail=(s:unknown):s is string=>typeof s==="string"&&s.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(s)&&!/[\r\n]/.test(s);
export const addressOf=(s:unknown)=>{if(typeof s!=="string")return "";const v=(s.match(/<([^<>]+)>\s*$/)?.[1]||s).trim().toLowerCase();return validEmail(v)?v:""};
export const validInbound=(s:unknown):s is string=>typeof s==="string"&&s.length<=254&&/^[a-z0-9][a-z0-9._+%-]{0,63}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.(?:resend\.app|bangz\.se)$/i.test(s)&&!s.includes("..");
export const validId=(s:unknown):s is string=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
export const scoped=(row:any,inbound:string)=>!!inbound&&[...(Array.isArray(row.to)?row.to:[]),...(Array.isArray(row.received_for)?row.received_for:[])].some(x=>addressOf(x)===inbound);
export type SendResult={delivery:"accepted"|"failed"|"unconfirmed"|"not_configured";providerId?:string;httpStatus?:number};
export type MailMessage={id:string;to:string;subject:string;text:string;replyTo?:string;attachments?:{filename:string;content:string}[]};
export async function sendResend(key:string|undefined,from:string,msg:MailMessage):Promise<SendResult>{
 if(!key||!addressOf(from))return {delivery:"not_configured"};
 if(!validEmail(msg.to)||!msg.id||msg.id.length>256||/[\r\n]/.test(msg.subject))return {delivery:"failed"};
 try{const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":msg.id},body:JSON.stringify({from,to:[msg.to],subject:msg.subject,text:msg.text,reply_to:msg.replyTo||MAILBOX,...(msg.attachments?{attachments:msg.attachments}:{})}),redirect:"manual",signal:AbortSignal.timeout(10000)});
 if(!r.ok)return {delivery:"failed",httpStatus:r.status};
 const x:any=await r.json();return validId(x.id)?{delivery:"accepted",providerId:x.id,httpStatus:r.status}:{delivery:"unconfirmed",httpStatus:r.status};
 }catch{return {delivery:"unconfirmed"}}
}
export async function readResend(key:string|undefined,path:string){
 if(!key)throw Error("Resend-läsnyckel saknas.");
 if(!/^\/emails(?:\/receiving)?(?:\/[A-Za-z0-9_-]{1,100}|\?limit=50(?:&after=[A-Za-z0-9_-]{1,100})?)?$/.test(path))throw Error("Ogiltigt anrop.");
 const r=await fetch("https://api.resend.com"+path,{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Resend HTTP "+r.status);
 return await r.json() as any;
}
export function safeMail(row:any){
 const reply=Array.isArray(row.reply_to)?row.reply_to.map(addressOf).filter(Boolean):[],from=addressOf(row.from);
 return {id:row.id,subject:String(row.subject||"(Utan ämne)").replace(/[\r\n]/g," ").slice(0,200),from,recipient:reply.length===1?reply[0]:reply.length===0?from:"",created_at:row.created_at,text:typeof row.text==="string"?row.text.slice(0,50000):"",html_only:!row.text&&!!row.html};
}
