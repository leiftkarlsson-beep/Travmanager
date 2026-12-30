import {env} from "cloudflare:workers";
import {qpConfig,qpStatus,qpCreate,qpLink,qpSafeLink,qpRequest,qpVerified,qpPaymentTimestamp} from "./bangz-quickpay.mjs";
import {sendConfig} from "./bangz-mail-bridge";
import {sendResend} from "./bangz-resend";
export const BASE_PACKAGES=[{id:"amateur",name:"Amatör",price:9900,horse_limit:5,days:30,enabled:1},{id:"small",name:"Small",price:29900,horse_limit:20,days:30,enabled:1},{id:"professional",name:"Professional",price:59900,horse_limit:60,days:30,enabled:1},{id:"enterprise",name:"Enterprise",price:99900,horse_limit:0,days:30,enabled:1}];
export const now=()=>new Date().toISOString();
export const kr=(n:number)=>(n/100).toFixed(2).replace(".",",")+" kr";
export const id=()=>crypto.randomUUID();
export async function packs(db:D1Database){const r=await db.prepare("SELECT * FROM tm_packages").bind().all<any>();return BASE_PACKAGES.map(p=>r.results.find(x=>x.id===p.id)||p)}
export const vat=(gross:number)=>Math.round(gross/5);
export const summary=(o:any)=>["Leverantör: Bangz · Org.nr 620211-7534","Order-ID: "+o.id,"Paket: "+o.name,"Licensperiod: "+o.days+" dagar","Belopp exkl. moms: "+kr(o.price-o.vat),"Moms (25 %): "+kr(o.vat),"Totalt: "+kr(o.price),o.starts?"Från: "+o.starts.slice(0,10)+" till "+o.expires.slice(0,10):"Licensen börjar vid verifierad betalning.",o.mode==="test"?"TEST – ingen verklig betalning.":""].filter(Boolean).join("\n");
export const testMode=()=>env.TM_TEST_MODE==="true";
const config=()=>qpConfig(env,"TM");
export const configured=()=>{const c=qpStatus(config());return c.keyConfigured&&c.merchantConfigured&&c.baseConfigured&&!!c.bank&&c.swishConfigured};
export const mailReady=async()=>!testMode()&&!!(await sendConfig()).key;
export const swish=()=>!testMode()&&/^123[0-9]{7}$/.test(env.TM_SWISH_NUMBER||"")?env.TM_SWISH_NUMBER:null;
export function queue(db:D1Database,key:string,email:string,subject:string,body:string){return db.prepare("INSERT OR IGNORE INTO tm_outbox(id,email,subject,body,status,created) VALUES(?,?,?,?,?,?)").bind(key,email,subject,body,testMode()?"test":"pending",now())}
export async function sendPending(db:D1Database,limit=20){
 if(testMode())return {sent:0,configured:false};
 const c=await sendConfig();if(!c.key)return {sent:0,configured:false};
 const pending=await db.prepare("SELECT * FROM tm_outbox WHERE status='pending' ORDER BY created LIMIT ?").bind(limit).all<any>();let sent=0;
 for(const m of pending.results){
  // Atomic claim. A crash or uncertain provider response must not trigger an unbounded retry.
  const claim=await db.prepare("UPDATE tm_outbox SET status='sending' WHERE id=? AND status='pending'").bind(m.id).run();if(!claim.meta.changes)continue;
  const r=await sendResend(c.key,c.from,{id:m.id,to:m.email,subject:m.subject,text:m.body});
  await db.prepare("UPDATE tm_outbox SET status=?,sent=?,provider_id=? WHERE id=? AND status='sending'").bind(r.delivery==="accepted"?"sent":r.delivery,r.delivery==="accepted"?now():null,r.providerId||null,m.id).run();if(r.delivery==="accepted")sent++;
 }
 return {sent,configured:true}
}

export async function paymentLink(db:D1Database,o:any){
 if(testMode()||o.mode!=="live"||!configured())return null;
 const c=config(),cached=qpSafeLink(o.link);if(cached)return cached;
 let payment=o.provider_id;
 if(!payment){
 // Atomic claim: an ambiguous create must be reconciled, never silently create another charge.
 const claim=await db.prepare("UPDATE tm_orders SET provider='Quickpay:creating' WHERE id=? AND status='pending' AND provider_id IS NULL AND (provider IS NULL OR provider='')").bind(o.id).run();
 if(!claim.meta.changes)throw Error("Quickpay: ordern inväntar avstämning.");
 payment=await qpCreate(c,{id:o.id});
 await db.prepare("UPDATE tm_orders SET provider='Quickpay',provider_id=? WHERE id=? AND status='pending' AND provider='Quickpay:creating'").bind(payment,o.id).run();
 }
 const url=new URL("/",c.base).href,link=await qpLink(c,payment,o.price,url);
 await db.prepare("UPDATE tm_orders SET link=? WHERE id=? AND status='pending'").bind(link,o.id).run();return link
}
export function verifiedCapture(p:any,o:any,merchant:string){return qpVerified({merchant},{id:o.id,providerId:o.provider_id,amount:o.price},p,true)}
export async function activate(db:D1Database,o:any,provider:string,paidAt=Date.now()){
 if(o.status!=="pending")return false;
 const starts=new Date(paidAt).toISOString(),expires=new Date(paidAt+o.days*86400000).toISOString();
 await db.batch([db.prepare("UPDATE tm_orders SET status='paid',paid=?,starts=?,expires=?,provider=? WHERE id=? AND status='pending'").bind(starts,starts,expires,provider,o.id),db.prepare("UPDATE tm_orders SET status='replaced' WHERE user=? AND id<>? AND status='paid' AND expires>? AND EXISTS(SELECT 1 FROM tm_orders WHERE id=? AND paid=?)").bind(o.user,o.id,starts,o.id,starts),db.prepare("UPDATE stalls SET plan=? WHERE owner=? AND EXISTS(SELECT 1 FROM tm_orders WHERE id=? AND paid=?)").bind(o.name,o.user,o.id,starts),queue(db,"receipt-"+o.id,o.email,o.mode==="test"?"Testkvitto – TravManager":"Kvitto – TravManager",summary({...o,starts,expires})),queue(db,"activation-"+o.id,o.email,"Licens aktiverad – TravManager",summary({...o,starts,expires}))]);return true
}
export async function verifyPayment(db:D1Database,o:any){if(o.status!=="pending"||o.mode!=="live"||testMode()||!o.provider_id||!configured())return false;const c=config(),p=await qpRequest(c,"/payments/"+o.provider_id);if(!verifiedCapture(p,o,c.merchant))return false;return activate(db,o,"Quickpay",qpPaymentTimestamp({amount:o.price,created:o.created},p))}
export async function maintenance(db:D1Database){const r=await db.prepare("SELECT * FROM tm_orders WHERE status='pending' AND mode='live' AND provider_id IS NOT NULL LIMIT 50").bind().all<any>();let verified=0;for(const o of r.results)try{if(await verifyPayment(db,o))verified++}catch{}
 const paid=await db.prepare("SELECT * FROM tm_orders WHERE status='paid' AND mode=?").bind(testMode()?"test":"live").all<any>();let reminders=0;for(const o of paid.results){const days=Math.ceil((Date.parse(o.expires)-Date.now())/86400000);for(const n of [7,3,1,0])if(days===n){await queue(db,"reminder-"+o.id+"-"+n,o.email,n?"Licensen löper ut om "+n+" dagar":"Licensen har löpt ut",summary(o)).run();reminders++}}
 const free=await db.prepare("SELECT * FROM tm_free_accounts WHERE status='Aktiv'").bind().all<any>();
 const today=stockholmDate();for(const f of free.results){const days=Math.round((Date.parse(f.end_date)-Date.parse(today))/86400000);for(const n of [7,3,1,-1])if(days===n){const result=await queue(db,"free-reminder-"+f.id+"-"+f.end_date+"-"+n,f.email,n<0?"Gratislicensen har löpt ut":"Gratislicensen löper ut om "+n+" dagar",freeSummary(f)+"\nKontakta administrationen för förlängning.").run();reminders+=Number(result.meta.changes||0)}}
 return {verified,reminders,...await sendPending(db)}
}

// Free account licenses are independent of orders and never produce receipts.
export const stockholmDate=(date=new Date())=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Stockholm",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
const dateValid=(v:any):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const freeSummary=(f:any)=>["Paket: "+f.package_name,"Kostnad: 0 kr","Licens: "+f.start_date+" – "+f.end_date+" (inklusive)","Hästgräns: "+(f.horse_limit||"Obegränsat")].join("\n");
const inviteSecret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const siteURL="https://travmanager-bangz.genuinebonus9.chatgpt.site/";
export async function manageFree(db:D1Database,u:any,b:any){
 const error=(message:string,status=400)=>({status,error:message});
 if(!u.admin)return error("Åtkomst nekad",403);
 const log=(action:string,target:string)=>db.prepare("INSERT INTO tm_admin_log VALUES(?,?,?,?,?)").bind(id(),u.email,action,target,now());
 const action=String(b.action),created=now();let f:any;
 if(action==="freeCreate"){
  const email=String(b.email||"").trim().toLowerCase(),name=String(b.name||"").trim().slice(0,120),company=String(b.company||"").trim().slice(0,120);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name)return error("Ange giltig e-post och namn.");
  if(await db.prepare("SELECT id FROM tm_free_accounts WHERE email=?").bind(email).first())return error("E-postadressen finns redan i gratiskontoregistret.",409);
  const a=await db.prepare("SELECT id,status FROM tm_accounts WHERE email=?").bind(email).first<any>();
  if(a&&a.status!=="Aktiv")return error("Medlemskontot är spärrat eller avaktiverat.",409);
  if(await db.prepare("SELECT id FROM tm_orders WHERE email=? AND (status='pending' OR (status='paid' AND expires>?)) LIMIT 1").bind(email,created).first())return error("Kunden har en väntande order eller betald licens. Avsluta den först.",409);
  const p=(await packs(db)).find(p=>p.id===b.pack&&p.enabled===1);
  if(!p||!dateValid(b.start_date)||!dateValid(b.end_date)||b.start_date>b.end_date||b.end_date<stockholmDate())return error("Välj paket och giltig licensperiod.");
  f={id:id(),email,user_id:a?.id||null,name,company,pack:p.id,package_name:p.name,horse_limit:p.horse_limit,start_date:b.start_date,end_date:b.end_date,status:"Aktiv"};
  const token=inviteSecret(),hash=await digest(token),until=new Date(Date.now()+7*86400000).toISOString();
  const link=siteURL+"?invite="+token;
  await db.batch([db.prepare("INSERT INTO tm_free_accounts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(f.id,email,f.user_id,name,company,p.id,p.name,p.horse_limit,f.start_date,f.end_date,f.status,a?null:hash,a?null:until,created,created),...(a?[db.prepare("UPDATE stalls SET plan=? WHERE owner=?").bind(p.name,a.id)]:[]),queue(db,"free-invite-"+id(),email,"TravManager – ditt gratiskonto",freeSummary(f)+"\n\n"+(a?"Logga in på "+siteURL:"Aktivera med din verifierade e-postadress och välj ditt lösenord inom 7 dagar: "+link)),log("Gratiskonto registrerat",email)]);
  return {status:200,ok:true};
 }
 f=await db.prepare("SELECT * FROM tm_free_accounts WHERE id=?").bind(String(b.id||"")).first<any>();
 if(!f)return error("Gratiskontot finns inte.",404);
 if(f.status==="Betalkonto"&&action!=="freeReset")return error("Kontot har omvandlats till betalkonto.",409);
 const statements:D1PreparedStatement[]=[];
 if(action==="freeBlock"||action==="freeOpen"){
  if(f.user_id===u.userId&&action==="freeBlock")return error("Du kan inte spärra ditt eget administratörskonto.");
  const status=action==="freeBlock"?"Spärrad":"Aktiv";
  statements.push(db.prepare("UPDATE tm_free_accounts SET status=?,updated=? WHERE id=?").bind(status,created,f.id));
  if(f.user_id)statements.push(db.prepare("UPDATE tm_accounts SET status=? WHERE id=? AND status<>'Raderad'").bind(status,f.user_id),db.prepare("DELETE FROM tm_sessions WHERE user=?").bind(f.user_id));
 }else if(action==="freeEdit"||action==="freeUpgrade"||action==="freeExtend"){
  const pack=action==="freeExtend"?f.pack:String(b.pack||f.pack),p=action==="freeExtend"?{id:f.pack,name:f.package_name,horse_limit:f.horse_limit}:(await packs(db)).find(p=>p.id===pack&&p.enabled===1);
  const start=action==="freeExtend"?f.start_date:b.start_date||f.start_date,end=b.end_date||f.end_date;
  const name=String(b.name??f.name).trim().slice(0,120),company=String(b.company??f.company).trim().slice(0,120);
  if(!p||!name||!dateValid(start)||!dateValid(end)||start>end||(action==="freeExtend"&&end<=f.end_date))return error("Kontrollera paket, namn och licensperiod.");
  if(action==="freeUpgrade"&&(f.horse_limit===0||p.horse_limit!==0&&p.horse_limit<=f.horse_limit))return error("Välj ett större paket.");
  statements.push(db.prepare("UPDATE tm_free_accounts SET name=?,company=?,pack=?,package_name=?,horse_limit=?,start_date=?,end_date=?,updated=? WHERE id=?").bind(name,company,p.id,p.name,p.horse_limit,start,end,created,f.id));
  if(f.user_id)statements.push(db.prepare("UPDATE tm_accounts SET name=?,company=? WHERE id=?").bind(name,company,f.user_id),db.prepare("UPDATE stalls SET plan=? WHERE owner=?").bind(p.name,f.user_id));
 }else if(action==="freeInvite"){
  if(f.status!=="Aktiv")return error("Öppna kontot först.",409);
  const token=inviteSecret();
  if(!f.user_id)statements.push(db.prepare("UPDATE tm_free_accounts SET invite_hash=?,invite_until=?,updated=? WHERE id=?").bind(await digest(token),new Date(Date.now()+7*86400000).toISOString(),created,f.id));
  statements.push(queue(db,"free-invite-"+id(),f.email,"TravManager – inbjudan till gratiskonto",freeSummary(f)+"\n\n"+(f.user_id?"Logga in på "+siteURL:"Aktivera med verifierad e-post inom 7 dagar: "+siteURL+"?invite="+token)));
 }else if(action==="freeReset"){
  if(!f.user_id||f.status==="Spärrad")return error("Kontot måste vara aktiverat och öppet.",409);
  statements.push(db.prepare("DELETE FROM tm_sessions WHERE user=?").bind(f.user_id),queue(db,"free-reset-"+id(),f.email,"TravManager – återställ lösenord","Identifiera dig med ditt verifierade ChatGPT-konto på "+siteURL+"?reset=1 och välj ett nytt lösenord. Inget lösenord skickas i mejl."));
 }else if(action==="freeConvert"){
  if(!f.user_id||f.status!=="Aktiv")return error("Aktivera och öppna kontot före omvandling.",409);
  statements.push(db.prepare("UPDATE tm_free_accounts SET status='Betalkonto',invite_hash=NULL,invite_until=NULL,updated=? WHERE id=?").bind(created,f.id),queue(db,"free-convert-"+id(),f.email,"TravManager – välj betalpaket","Din gratislicens har upphört. Dina stalldata är kvar. Logga in och välj ett betalpaket. Ingen betalning har dragits. "+siteURL));
 }else return error("Okänd gratiskontoåtgärd.");
 const label:Record<string,string>={freeBlock:"Spärrat",freeOpen:"Öppnat",freeEdit:"Redigerat",freeUpgrade:"Uppgraderat",freeExtend:"Förlängt",freeInvite:"Inbjudan köad",freeReset:"Lösenordsåterställning köad",freeConvert:"Omvandlat till betalkonto"};
 await db.batch([...statements,log("Gratiskonto: "+label[action],f.email)]);
 return {status:200,ok:true};
}
