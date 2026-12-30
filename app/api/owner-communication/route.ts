import {env} from "cloudflare:workers";
import {getAppUser,activeLicense} from "../../app-auth";
import {queue,sendPending} from "../../billing";
import {createToken,tokenHash} from "../../session-policy";
import {categories,MAX_BYTES,inspectMedia,mediaQuota,type Kind} from "../../owner-media";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const now=()=>new Date().toISOString();
const parse=(s:string)=>{try{return JSON.parse(s)}catch{return []}};
const origin="https://travmanager-bangz.genuinebonus9.chatgpt.site/";
const same=(r:Request)=>r.headers.get("origin")===new URL(r.url).origin&&r.headers.get("sec-fetch-site")!=="cross-site";
async function scope(req:Request){
 const u=await getAppUser(),db=env.DB;if(!u||!db)return json({error:"Logga in."},401);
 const q=new URL(req.url).searchParams,stall=q.get("stall")||"";
 if(!stall)return {u,db,q,stall,role:"",ids:[] as string[],s:null,license:null};
 const s=await db.prepare("SELECT * FROM stalls WHERE id=?").bind(stall).first<any>();if(!s)return json({error:"Åtkomst nekad."},403);
 const m=await db.prepare("SELECT role,horses FROM members WHERE stall=? AND email=? AND status='Aktiv'").bind(stall,u.email.toLowerCase()).first<any>();
 const role=s.owner===u.userId?"Tränare":m?.role;
 if(!["Tränare","Hästskötare","Hästägare"].includes(role))return json({error:"Åtkomst nekad."},403);
 const license=await activeLicense(db,s.owner);if(!license)return json({error:"Stallet saknar aktiv licens."},402);
 return {u,db,q,stall,role,ids:role==="Hästägare"?parse(m.horses) as string[]:[],s,license};
}
const safeMessage=(m:any)=>({id:m.id,horse:m.horse,author_name:m.author_name,category:m.category,body:m.body,status:m.status,created:m.created,updated:m.updated,published:m.published,related:m.related,audio:!!m.audio_key,video:!!m.video_key});
async function message(c:Exclude<Awaited<ReturnType<typeof scope>>,Response>,id:string){
 const m=await c.db.prepare("SELECT * FROM tm_owner_messages WHERE stall=? AND id=?").bind(c.stall,id).first<any>();
 if(!m||(c.role==="Hästägare"&&(!c.ids.includes(m.horse)||m.status!=="Publicerad"))||(c.role==="Hästskötare"&&m.status==="Utkast"&&m.author!==c.u.userId))return null;return m;
}
export async function GET(req:Request){
 const c=await scope(req);if(c instanceof Response)return c;const {db,u,q,stall,role}=c;
 if(!stall){
 const stalls=(await db.prepare("SELECT s.id,s.name FROM stalls s JOIN members m ON m.stall=s.id WHERE m.email=? AND m.role='Hästägare' AND m.status='Aktiv' ORDER BY s.name").bind(u.email.toLowerCase()).all()).results;
 if(q.get("admin")==="1"){if(!u.admin)return json({error:"Åtkomst nekad"},403);return json({stats:(await db.prepare("SELECT s.name, count(m.id) messages,coalesce(sum(m.audio_size+m.video_size),0) bytes FROM stalls s LEFT JOIN tm_owner_messages m ON m.stall=s.id GROUP BY s.id").bind().all()).results})}
 return json({stalls});
 }
 const id=q.get("id"),kind=q.get("media") as Kind;
 if(id&&["audio","video"].includes(kind)){
  const m=await message(c,id);if(!m||!m[kind+"_key"]||!env.BUCKET)return json({error:"Filen finns inte."},404);
  const size=Number(m[kind+"_size"]),range=req.headers.get("range");let offset=0,length=size,status=200;
  if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});offset=Number(match[1]);const end=match[2]?Math.min(Number(match[2]),size-1):size-1;length=end-offset+1;if(offset>=size||length<=0)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});status=206}
  const o=await env.BUCKET.get(m[kind+"_key"],status===206?{range:{offset,length}}:undefined);if(!o)return json({error:"Filen finns inte."},404);
  return new Response(o.body,{status,headers:{"Content-Type":m[kind+"_type"],"Content-Length":String(length),"Accept-Ranges":"bytes",...(status===206?{"Content-Range":`bytes ${offset}-${offset+length-1}/${size}`}:{}),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
 }
 const horses=(await db.prepare("SELECT id,payload FROM records WHERE stall=? AND module='horses'").bind(stall).all<any>()).results.filter(h=>role!=="Hästägare"||c.ids.includes(h.id)).map(h=>({id:h.id,name:String(parse(h.payload).name||"")}));
 const rows=(await db.prepare("SELECT * FROM tm_owner_messages WHERE stall=? ORDER BY created DESC").bind(stall).all<any>()).results.filter(m=>role==="Hästägare"?c.ids.includes(m.horse)&&m.status==="Publicerad":role==="Tränare"||m.status!=="Utkast"||m.author===u.userId);
 const messages=await Promise.all(rows.map(async m=>{const reads=(await db.prepare("SELECT email,seen FROM tm_owner_reads WHERE message=?").bind(m.id).all<any>()).results;const questions=(await db.prepare("SELECT * FROM tm_owner_questions WHERE message=? ORDER BY created").bind(m.id).all<any>()).results.filter(x=>role!=="Hästägare"||x.email===u.email);return {...safeMessage(m),seen:reads.some(x=>x.email===u.email),views:role==="Hästägare"?undefined:reads.length,questions}}));
 const legacy=(await db.prepare("SELECT id,horse,payload,updated FROM records WHERE stall=? AND module='owners'").bind(stall).all<any>()).results.map(r=>({...r,data:parse(r.payload)})).filter(r=>role!=="Hästägare"||c.ids.includes(r.horse)&&String(r.data.owner).trim().toLowerCase()===u.email).map(r=>({id:r.id,horse:r.horse,body:r.data.message,subject:r.data.subject,created:r.updated}));
 const members=role==="Tränare"?(await db.prepare("SELECT email,role,status,horses FROM members WHERE stall=? AND role IN ('Hästägare','Hästskötare') ORDER BY email").bind(stall).all()).results:[];
 const links=role==="Hästägare"?[]:(await db.prepare("SELECT id,horse,module,payload FROM records WHERE stall=? AND module IN ('training','races')").bind(stall).all<any>()).results.map(r=>({id:r.id,horse:r.horse,module:r.module,label:[parse(r.payload).date,parse(r.payload).type||parse(r.payload).track].filter(Boolean).join(" · ")}));
 const used=role==="Hästägare"?0:(await db.prepare("SELECT coalesce(sum(m.audio_size+m.video_size),0) n FROM tm_owner_messages m JOIN stalls s ON s.id=m.stall WHERE s.owner=?").bind(c.s.owner).first<any>()).n;
 return json({horses,messages,legacy,members,links,used,quota:mediaQuota(c.license.name),role,testMode:env.TM_TEST_MODE==="true",transcribe:!!env.OPENAI_API_KEY&&env.TM_TEST_MODE!=="true"});
}
export async function POST(req:Request){
 if(!same(req))return json({error:"Ogiltig begäran."},403);
 const c=await scope(req);if(c instanceof Response)return c;const {db,u,stall,role,q}=c;if(!stall)return json({error:"Välj stall."},400);
 const log=(action:string,target:string)=>db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,action,target,now());
 const kind=q.get("media") as Kind,id=q.get("id")||"";
 if(["audio","video"].includes(kind)){
  if(role==="Hästägare")return json({error:"Åtkomst nekad"},403);
  const m=await message(c,id);if(!m||m.status!=="Utkast"||role!=="Tränare"&&m.author!==u.userId)return json({error:"Utkast krävs."},403);
  const bucket=env.BUCKET;if(!bucket)return json({error:"Lagring saknas."},503);
  if(Number(req.headers.get("content-length")||0)>MAX_BYTES[kind])return json({error:"Filen är för stor."},413);
  const reader=req.body?.getReader();if(!reader)return json({error:"Fil saknas."},400);
  const chunks:Uint8Array[]=[];let n=0;while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX_BYTES[kind]){await reader.cancel();return json({error:"Filen är för stor. Spara video i 720p."},413)}chunks.push(value)}
  const data=new Uint8Array(n);let off=0;for(const x of chunks){data.set(x,off);off+=x.length}
  const info=inspectMedia(data,kind);if(!info)return json({error:kind==="audio"?"Ljudet måste vara giltigt MP3/MP4/WebM, högst 3 minuter.":"Videon måste vara giltig MP4/WebM, max 720p och 2:30. Exportera som färdig fil."},415);
  const key="owner-media/"+crypto.randomUUID(),previous=m[kind+"_key"],quota=mediaQuota(c.license.name);
  await bucket.put(key,data,{httpMetadata:{contentType:info.type}});
  try{const r=await db.prepare(`UPDATE tm_owner_messages SET ${kind}_key=?,${kind}_type=?,${kind}_size=?,updated=? WHERE id=? AND stall=? AND status='Utkast' AND ${kind}_key IS ? AND (SELECT coalesce(sum(mm.audio_size+mm.video_size),0) FROM tm_owner_messages mm JOIN stalls ss ON ss.id=mm.stall WHERE ss.owner=?)-${kind}_size+?<=?`).bind(key,info.type,n,now(),id,stall,previous,c.s.owner,n,quota).run();if(!r.meta.changes){await bucket.delete(key);return json({error:"Lagringsgränsen nådd eller utkastet ändrat."},409)}}catch{await bucket.delete(key);return json({error:"Kunde inte spara fil."},503)}
  if(previous)await bucket.delete(previous).catch(()=>{});return json({ok:true,duration:info.duration});
 }
 let b:any;try{b=await req.json()}catch{return json({error:"Ogiltig data"},400)}
 if(b.action==="member"&&role==="Tränare"){
  const email=String(b.email||"").trim().toLowerCase(),ids=Array.isArray(b.horses)?[...new Set(b.horses)]:[],status=String(b.status||"Aktiv"),r=String(b.role||"Hästägare");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||email===u.email||!["Aktiv","Spärrad"].includes(status)||!["Hästägare","Hästskötare"].includes(r))return json({error:"Kontrollera e-post och roll."},400);
  const all=(await db.prepare("SELECT id FROM records WHERE stall=? AND module='horses'").bind(stall).all<any>()).results;if(ids.some(x=>!all.some(h=>h.id===x))||r==="Hästägare"&&!ids.length)return json({error:"Välj hästar från stallet."},400);
  const old=await db.prepare("SELECT role FROM members WHERE stall=? AND email=?").bind(stall,email).first<any>();if(old&&old.role!==r)return json({error:"Ändra befintlig roll i Medlemskonton först."},409);
  const token=createToken(),hash=await tokenHash(token),expires=new Date(Date.now()+7*86400000).toISOString();
  const exists=await db.prepare("SELECT id FROM tm_accounts WHERE email=?").bind(email).first();
  const stmts=[db.prepare("INSERT INTO members VALUES(?,?,?,?,?) ON CONFLICT(stall,email) DO UPDATE SET status=excluded.status,horses=excluded.horses").bind(stall,email,r,status,JSON.stringify(ids)),log("Ägarkommunikation: "+status,email)];
  if(status==="Aktiv"){if(r==="Hästägare"&&!exists)stmts.push(db.prepare("INSERT INTO tm_owner_invites VALUES(?,?,?,?) ON CONFLICT(stall,email) DO UPDATE SET hash=excluded.hash,expires=excluded.expires").bind(stall,email,hash,expires));stmts.push(queue(db,"owner-invite-"+crypto.randomUUID(),email,"TravManager – inbjudan till "+c.s.name,"Logga in med din verifierade e-postadress. "+origin+(!exists&&r==="Hästägare"?"?invite="+token:"")+"\nLänken gäller i sju dagar. Webbplatsens privata åtkomst måste också vara beviljad."))}
  await db.batch(stmts);await sendPending(db);return json({ok:true});
 }
 if(b.action==="save"&&role!=="Hästägare"){
  const horse=String(b.horse||""),category=String(b.category||""),body=String(b.body||"").trim(),related=String(b.related||"");
  if(!categories.includes(category)||body.length>12000||!await db.prepare("SELECT id FROM records WHERE id=? AND stall=? AND module='horses'").bind(horse,stall).first())return json({error:"Kontrollera häst, kategori och text."},400);
  if(related&&!await db.prepare("SELECT id FROM records WHERE id=? AND stall=? AND horse=? AND module IN ('training','races')").bind(related,stall,horse).first())return json({error:"Ogiltig journalreferens."},400);
  const mid=String(b.id||crypto.randomUUID()),existing=b.id?await message(c,mid):null;
  if(b.id&&(!existing||role!=="Tränare"&&existing.author!==u.userId||existing.status!=="Utkast"))return json({error:"Avpublicera först eller välj eget utkast."},403);
  if(existing&&existing.horse!==horse&&(existing.audio_key||existing.video_key))return json({error:"Skapa nytt utkast för en annan häst."},409);
  await db.batch([existing?db.prepare("UPDATE tm_owner_messages SET horse=?,category=?,body=?,related=?,updated=? WHERE id=? AND stall=? AND status='Utkast'").bind(horse,category,body,related,now(),mid,stall):db.prepare("INSERT INTO tm_owner_messages(id,stall,horse,author,author_name,category,body,status,created,updated,related) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(mid,stall,horse,u.userId,u.displayName||u.email,category,body,"Utkast",now(),now(),related),log("Ägarmeddelande sparat",mid)]);return json({id:mid});
 }
 if(b.action==="aiText"&&role!=="Hästägare"&&env.OPENAI_API_KEY&&env.TM_TEST_MODE!=="true"){
 const body=String(b.body||""),language=String(b.language||"").slice(0,40);if(!body||body.length>12000||!["summary","translate"].includes(b.mode))return json({error:"Ogiltig text."},400);
 const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:"gpt-4o-mini",messages:[{role:"system",content:b.mode==="summary"?"Sammanfatta sakligt på svenska. Lägg inte till några uppgifter.": "Översätt sakligt till "+language+". Lägg inte till några uppgifter."},{role:"user",content:body}],max_tokens:1500})});
 if(!response.ok)return json({error:"AI-tjänsten kunde inte nås."},502);const d:any=await response.json();return json({text:d.choices?.[0]?.message?.content||""});
 }
 const m=await message(c,String(b.id||""));if(!m)return json({error:"Meddelandet finns inte."},404);
 if(b.action==="read"&&role==="Hästägare"){await db.prepare("INSERT OR IGNORE INTO tm_owner_reads VALUES(?,?,?)").bind(m.id,u.email,now()).run();return json({ok:true})}
 if(b.action==="question"&&role==="Hästägare"){const body=String(b.body||"").trim();if(!body||body.length>2000)return json({error:"Ange en fråga, max 2000 tecken."},400);await db.batch([db.prepare("INSERT INTO tm_owner_questions(id,message,email,body,created) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),m.id,u.email,body,now()),log("Ägarfråga",m.id)]);return json({ok:true})}
 if(role==="Hästägare"||role!=="Tränare"&&m.author!==u.userId)return json({error:"Åtkomst nekad."},403);
 if(b.action==="answer"){const answer=String(b.body||"").trim();if(!answer||answer.length>2000)return json({error:"Ange svar."},400);await db.prepare("UPDATE tm_owner_questions SET answer=? WHERE id=? AND message=?").bind(answer,String(b.question),m.id).run();return json({ok:true})}
 if(b.action==="publish"&&m.status==="Utkast"){
  if(!m.body&&!m.audio_key&&!m.video_key)return json({error:"Meddelandet är tomt."},400);
  const recipients=(await db.prepare("SELECT email,horses FROM members WHERE stall=? AND role='Hästägare' AND status='Aktiv'").bind(stall).all<any>()).results.filter(x=>parse(x.horses).includes(m.horse));
  const horse=await db.prepare("SELECT payload FROM records WHERE id=? AND stall=?").bind(m.horse,stall).first<any>();const stamp=now(),name=String(parse(horse.payload).name||"hästen");
  await db.batch([db.prepare("UPDATE tm_owner_messages SET status='Publicerad',published=?,updated=? WHERE id=? AND status='Utkast'").bind(stamp,stamp,m.id),...recipients.map(x=>queue(db,"owner-msg-"+m.id+"-"+x.email,x.email,"Ny information om "+name,"Ny "+m.category.toLowerCase()+" om "+name+" från "+c.s.name+". Logga in för att läsa, lyssna eller titta: "+origin)),log("Ägarmeddelande publicerat",m.id)]);
  await sendPending(db);return json({ok:true,recipients:recipients.length});
 }
 if(b.action==="unpublish"&&role==="Tränare"){await db.batch([db.prepare("UPDATE tm_owner_messages SET status='Utkast',updated=? WHERE id=?").bind(now(),m.id),log("Ägarmeddelande avpublicerat",m.id)]);return json({ok:true})}
 if(b.action==="delete"&&m.status==="Utkast"){await db.batch([db.prepare("DELETE FROM tm_owner_messages WHERE id=? AND status='Utkast'").bind(m.id),log("Ägarmeddelande raderat",m.id)]);for(const key of [m.audio_key,m.video_key])if(key&&env.BUCKET)await env.BUCKET.delete(key).catch(()=>{});return json({ok:true})}
 if(b.action==="transcribe"&&m.audio_key&&env.OPENAI_API_KEY&&env.TM_TEST_MODE!=="true"&&env.BUCKET){const obj=await env.BUCKET.get(m.audio_key);if(!obj)return json({error:"Ljud saknas."},404);const fd=new FormData();fd.append("file",new Blob([await obj.arrayBuffer()],{type:m.audio_type}),m.audio_type.endsWith("mp4")?"audio.mp4":m.audio_type==="audio/mpeg"?"audio.mp3":"audio.webm");fd.append("model","whisper-1");fd.append("language","sv");const res=await fetch("https://api.openai.com/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY},body:fd});if(!res.ok)return json({error:"Transkribering misslyckades."},502);const d:any=await res.json();return json({text:d.text})}
 return json({error:"Ogiltig åtgärd"},400);
}
