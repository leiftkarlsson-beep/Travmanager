/** Resend/Svix signed webhook; shared by Bangz applications. Never store payloads. */
const enc=new TextEncoder(), maxBytes=256*1024, tolerance=300;
const headers={"Cache-Control":"no-store","Content-Type":"application/json; charset=utf-8"};
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers});
const decode=v=>{try{return Uint8Array.from(atob(v),c=>c.charCodeAt(0))}catch{return null}};
function signingKey(secret){
 if(typeof secret!=="string"||!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret))return null;
 const k=decode(secret.slice(6));return k&&k.length>=32?k:null;
}
function address(v){if(typeof v!=="string")return "";const s=v.trim().toLowerCase();return (s.match(/<([^<>]+)>$/)?.[1]||s).trim()}
function targetAddress(env,fallback){return address(env.RESEND_WEBHOOK_INBOUND||fallback)}
async function boundedBody(req){
 const n=req.headers.get("content-length");if(n!==null&&(!/^\d+$/.test(n)||Number(n)>maxBytes))throw 413;
 if(!req.body)throw 400;
 const reader=req.body.getReader(), chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw 413}chunks.push(value)}}
 finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length}return bytes;
}
async function verify(req,body,key,now){
 const id=req.headers.get("svix-id")||"",timestamp=req.headers.get("svix-timestamp")||"",signature=req.headers.get("svix-signature")||"";
 if(!/^[A-Za-z0-9_-]{1,160}$/.test(id)||!/^\d{1,12}$/.test(timestamp)||Math.abs(Math.floor(now/1000)-Number(timestamp))>tolerance||signature.length>4096)return false;
 const prefix=enc.encode(id+"."+timestamp+"."), signed=new Uint8Array(prefix.length+body.length);signed.set(prefix);signed.set(body,prefix.length);
 const cryptoKey=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 for(const entry of signature.split(/\s+/).slice(0,12)){const [v,s,...extra]=entry.split(",");if(v!=="v1"||!s||extra.length)continue;const sig=decode(s);if(sig?.length===32&&await crypto.subtle.verify("HMAC",cryptoKey,sig,signed))return true}
 return false;
}
async function schema(db){await db.prepare("CREATE TABLE IF NOT EXISTS bangz_resend_webhook_events (email_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, received_at INTEGER NOT NULL)").run()}
export async function resendWebhook(req,env,fallback,now=Date.now()){
 if(req.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST","Cache-Control":"no-store"}});
 const key=signingKey(env.RESEND_WEBHOOK_SECRET);if(!key||!env.DB)return response(503,{error:"not_configured"});
 const target=targetAddress(env,fallback);if(!/^[a-z0-9._+%-]+@inbound\.bangz\.se$/.test(target))return response(503,{error:"not_configured"});
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")||""))return response(415,{error:"unsupported_media_type"});
 let bytes;try{bytes=await boundedBody(req)}catch(e){return response(e===413?413:400,{error:"invalid_body"})}
 try{
  if(!await verify(req,bytes,key,now))return response(401,{error:"invalid_signature"});
  let event;try{event=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))}catch{return response(400,{error:"invalid_json"})}
  if(!event||typeof event!=="object"||typeof event.type!=="string")return response(400,{error:"invalid_event"});
  if(event.type!=="email.received")return response(200,{ok:true,ignored:true});
  const data=event.data;
  if(!data||typeof data.email_id!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.email_id)||!Array.isArray(data.to))return response(400,{error:"invalid_event"});
  if(!data.to.some(x=>address(x)===target))return response(200,{ok:true,ignored:true});
  await schema(env.DB);
  const r=await env.DB.prepare("INSERT OR IGNORE INTO bangz_resend_webhook_events(email_id,event_id,received_at) VALUES(?,?,?)").bind(data.email_id.toLowerCase(),req.headers.get("svix-id"),now).run();
  return response(200,{ok:true,duplicate:r.meta?.changes===0});
 }catch{return response(503,{error:"temporarily_unavailable"})}
}
export async function resendWebhookStatus(env,fallback){
 const configured=!!signingKey(env.RESEND_WEBHOOK_SECRET);
 const inbound=targetAddress(env,fallback);
 if(!env.DB)return {configured,inbound,count:null,lastReceived:null};
 try{await schema(env.DB);const row=await env.DB.prepare("SELECT COUNT(*) AS count, MAX(received_at) AS lastReceived FROM bangz_resend_webhook_events").first();return {configured,inbound,count:Number(row?.count||0),lastReceived:row?.lastReceived??null}}
 catch{return {configured,inbound,count:null,lastReceived:null}}
}
