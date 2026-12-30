import {env} from "cloudflare:workers";
import {getAppUser,activeLicense} from "../../app-auth";
import {parseTrackCSV,validateTrack,trackKey,sortTracks,type Track} from "../../track-data";
import europe from "../../europe-tracks.json";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function access(req:Request,write=false){
 const u=await getAppUser(),db=env.DB;if(!u||!db)return json({error:"Logga in."},401);
 if(await db.prepare("SELECT 1 FROM members WHERE email=? AND role='Hästägare' AND NOT EXISTS(SELECT 1 FROM stalls WHERE owner=?) LIMIT 1").bind(u.email.toLowerCase(),u.userId).first())return json({error:"Åtkomst nekad."},403);
 const stall=new URL(req.url).searchParams.get("stall")||"";
 const s=await db.prepare("SELECT owner FROM stalls WHERE id=?").bind(stall).first<{owner:string}>();if(!s)return json({error:"Åtkomst nekad."},403);
 const owner=s.owner===u.userId;const m=owner?null:await db.prepare("SELECT role FROM members WHERE stall=? AND email=? AND status='Aktiv'").bind(stall,u.email.toLowerCase()).first<{role:string}>();
 if(!owner&&(write||!m||m.role!=="Tränare"&&m.role!=="Hästskötare"))return json({error:"Åtkomst nekad."},403);
 if(!await activeLicense(db,s.owner)||!await activeLicense(db,u.userId))return json({error:"Aktiv licens krävs."},402);
 return {db,u,stall,owner};
}
async function list(db:D1Database,stall:string){return sortTracks((await db.prepare("SELECT name,address,city,country FROM tm_track_catalogue WHERE stall=?").bind(stall).all<Track>()).results)}
export async function GET(req:Request){const c=await access(req);if(c instanceof Response)return c;return json({tracks:await list(c.db,c.stall)})}
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"Ogiltig begäran."},403);
 const c=await access(req,true);if(c instanceof Response)return c;const {db,stall,u}=c;
 let rows:Track[];try{
  if(Number(req.headers.get("content-length")||0)>2_100_000)throw Error("Filen är för stor.");
  const reader=req.body?.getReader();if(!reader)throw Error("Ingen importfil.");let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2_100_000){await reader.cancel();throw Error("Filen är för stor.")}chunks.push(value)}const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length}const b:any=JSON.parse(new TextDecoder().decode(bytes));if(b.source==="europe")rows=europe.map(validateTrack);else if(b.source==="csv"&&typeof b.csv==="string")rows=parseTrackCSV(b.csv);else throw Error("Välj Europalistan eller CSV-fil.");
 }catch(e){return json({error:(e as Error).message},400)}
 // Deduplicate within each input, preserve the first spelling, fill empty fields.
 const incoming=new Map<string,Track>();let duplicates=0;
 for(const t of rows){const key=trackKey(t),prior=incoming.get(key);if(prior){duplicates++;if(!prior.address)prior.address=t.address;if(!prior.city)prior.city=t.city}else incoming.set(key,{...t})}
 const stamp=new Date().toISOString();let added=0,updated=0;
 // Each insert/update is conditional and atomic, protecting even concurrent reimports.
 try{
 for(const batch of Array.from({length:Math.ceil(incoming.size/40)},(_,i)=>[...incoming].slice(i*40,i*40+40))){
  const statements=batch.flatMap(([key,t])=>[
   db.prepare("INSERT INTO tm_track_catalogue(stall,key,name,address,city,country,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(stall,key) DO NOTHING").bind(stall,key,t.name,t.address,t.city,t.country,stamp),
   db.prepare("UPDATE tm_track_catalogue SET address=CASE WHEN address='' THEN ? ELSE address END,city=CASE WHEN city='' THEN ? ELSE city END WHERE stall=? AND key=? AND ((address='' AND ?<>'') OR (city='' AND ?<>''))").bind(t.address,t.city,stall,key,t.address,t.city)
  ]);
  const result=await db.batch(statements);for(let i=0;i<result.length;i+=2){if(result[i].meta.changes)added++;else if(result[i+1].meta.changes)updated++;else duplicates++}
 }
 await db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,"Travbanor importerade",JSON.stringify({added,updated,duplicates}),stamp).run();
 }catch{return json({error:"Importen avbröts. Vissa banor kan ha sparats. Upprepa importen – dubbletter skapas inte."},503)}
 const tracks=await list(db,stall);return json({tracks,received:rows.length,added,updated,duplicates,missingAddress:rows.filter(t=>!t.address).length});
}
