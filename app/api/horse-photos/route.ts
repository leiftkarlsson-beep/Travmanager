import {env} from "cloudflare:workers";
import {getAppUser,activeLicense} from "../../app-auth";
export const dynamic="force-dynamic";
const slots=["head","side","race"],limit=5*1024*1024;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Photo={slot:string;object_key:string;size:number;updated:string};
async function access(req:Request,write:boolean){
 const u=await getAppUser(),db=env.DB,bucket=env.BUCKET;
 if(!u||!db)return json({error:"Logga in."},401);
 if(!await activeLicense(db,u.userId))return json({error:"Aktiv licens krävs."},402);
 const q=new URL(req.url).searchParams,stall=q.get("stall")||"",person=q.get("person"),horse=person||q.get("horse")||"",slot=q.get("slot"),portrait=!!person;
 if(!stall||!horse||(portrait&&q.has("horse"))||(slot!==null&&!(portrait?["portrait"]:slots).includes(slot))||(write&&!slot))return json({error:"Ogiltig häst eller bildtyp."},400);
 const s=await db.prepare("SELECT owner FROM stalls WHERE id=?").bind(stall).first<{owner:string}>();
 if(!s)return json({error:"Åtkomst nekad."},403);
 if(s.owner!==u.userId){
  const m=await db.prepare("SELECT role,horses FROM members WHERE stall=? AND email=? AND status='Aktiv'").bind(stall,u.email.toLowerCase()).first<{role:string;horses:string}>();
  if(!m||(portrait&&m.role!=="Tränare")||!["Tränare","Hästskötare","Veterinär"].includes(m.role)||(write&&m.role!=="Tränare")||(["Hästägare","Veterinär"].includes(m.role)&&!JSON.parse(m.horses||"[]").includes(horse)))return json({error:"Åtkomst nekad."},403);
 }
 if(!await activeLicense(db,s.owner))return json({error:"Stallägaren har ingen aktiv licens."},402);
 if(!await db.prepare("SELECT id FROM records WHERE id=? AND stall=? AND module=?").bind(horse,stall,portrait?"staff":"horses").first())return json({error:"Hästen finns inte."},404);
 if(!bucket)return json({error:"Bildlagring är inte tillgänglig just nu."},503);
 return {db,bucket,stall,horse,slot,u,portrait};
}
function validJpeg(a:Uint8Array){
 // Require JPEG markers, a valid image frame with nonzero dimensions, and scan data.
 if(a.length<20||a[0]!==255||a[1]!==216||a[a.length-2]!==255||a[a.length-1]!==217)return false;
 let p=2,frame=false;
 while(p<a.length-2){
  if(a[p++]!==255)return false;
  while(a[p]===255)p++;
  const marker=a[p++];if(marker===218)return frame&&p+2<a.length;
  if(marker===217||marker===216||p+2>a.length)return false;
  const n=a[p]*256+a[p+1];if(n<2||p+n>a.length-2)return false;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){
   if(n<8)return false;const h=a[p+3]*256+a[p+4],w=a[p+5]*256+a[p+6];if(!h||!w||h*w>60_000_000)return false;frame=true;
  }
  p+=n;
 }
 return false;
}
const sameOrigin=(r:Request)=>r.headers.get("origin")===new URL(r.url).origin&&r.headers.get("sec-fetch-site")!=="cross-site";
export async function GET(req:Request){
 const c=await access(req,false);if(c instanceof Response)return c;
 const {db,bucket,stall,horse,slot,portrait}=c;
 if(!slot){const rows=await db.prepare("SELECT slot,size,updated FROM tm_horse_photos WHERE stall=? AND horse=? AND (slot='portrait')=?").bind(stall,horse,portrait?1:0).all();return json({photos:rows.results});}
 const photo=await db.prepare("SELECT object_key FROM tm_horse_photos WHERE stall=? AND horse=? AND slot=?").bind(stall,horse,slot).first<Photo>();
 if(!photo)return json({error:"Bilden finns inte."},404);
 const object=await bucket.get(photo.object_key);
 if(!object)return json({error:"Bilden finns inte."},404);
 return new Response(object.body,{headers:{"Content-Type":"image/jpeg","Content-Disposition":"inline","X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store","Cross-Origin-Resource-Policy":"same-origin"}});
}
export async function POST(req:Request){
 if(!sameOrigin(req))return json({error:"Ogiltig begäran."},403);
 const c=await access(req,true);if(c instanceof Response)return c;
 const {db,bucket,stall,horse,slot,u,portrait}=c;
 if(req.headers.get("content-type")!=="image/jpeg")return json({error:"Välj en JPG-bild."},415);
 if(Number(req.headers.get("content-length")||0)>limit)return json({error:"Bilden får vara högst 5 MB."},413);
 // Read a bounded body, also when a content length is absent.
 const reader=req.body?.getReader();if(!reader)return json({error:"Ingen bild vald."},400);
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return json({error:"Bilden får vara högst 5 MB."},413)}chunks.push(value)}}catch{return json({error:"Bilden kunde inte läsas."},400)}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 if(!validJpeg(bytes))return json({error:"Filen är inte en giltig JPG-bild (max 60 megapixlar)."},415);
 const previous=await db.prepare("SELECT object_key FROM tm_horse_photos WHERE stall=? AND horse=? AND slot=?").bind(stall,horse,slot).first<Photo>();
 const key=(portrait?"staff-portraits/":"horse-photos/")+crypto.randomUUID(),updated=new Date().toISOString();
 try{
  await bucket.put(key,bytes,{httpMetadata:{contentType:"image/jpeg"}});
  const mutation=previous?db.prepare("UPDATE tm_horse_photos SET object_key=?,size=?,updated=? WHERE stall=? AND horse=? AND slot=? AND object_key=?").bind(key,size,updated,stall,horse,slot,previous.object_key):db.prepare("INSERT INTO tm_horse_photos(stall,horse,slot,object_key,size,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(stall,horse,slot) DO NOTHING").bind(stall,horse,slot,key,size,updated);
  const [result]=await db.batch([mutation,db.prepare("INSERT INTO audit SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tm_horse_photos WHERE object_key=?)").bind(crypto.randomUUID(),stall,u.email,(portrait?"Ändrat porträtt":"Ändrad hästbild ("+slot+")"),horse,updated,key)]);
  if(!result.meta.changes){await bucket.delete(key).catch(()=>{});return json({error:"Bilden ändrades samtidigt av en annan användare. Försök igen."},409)}
 }catch{await bucket.delete(key).catch(()=>{});return json({error:"Bilden kunde inte sparas. Försök igen."},503)}
 if(previous)await bucket.delete(previous.object_key).catch(()=>{});
 return json({slot,size,updated});
}
export async function DELETE(req:Request){
 if(!sameOrigin(req))return json({error:"Ogiltig begäran."},403);
 const c=await access(req,true);if(c instanceof Response)return c;
 const {db,bucket,stall,horse,slot,u,portrait}=c;
 const photo=await db.prepare("SELECT object_key FROM tm_horse_photos WHERE stall=? AND horse=? AND slot=?").bind(stall,horse,slot).first<Photo>();
 if(!photo)return json({ok:true});
 await db.batch([db.prepare("DELETE FROM tm_horse_photos WHERE stall=? AND horse=? AND slot=? AND object_key=?").bind(stall,horse,slot,photo.object_key),db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,(portrait?"Ändrat porträtt (borttaget)":"Ändrad hästbild (borttagen "+slot+")"),horse,new Date().toISOString())]);
 await bucket.delete(photo.object_key).catch(()=>{});
 return json({ok:true});
}
