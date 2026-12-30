import {env} from "cloudflare:workers";
import {getAppUser,activeLicense} from "../../app-auth";
import {modules,roles,plans} from "../../modules";
export const dynamic="force-dynamic";
const json=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{"Cache-Control":"no-store"}});
const uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const breederText=(value:unknown)=>typeof value==="string"?value.split(/\s*(?:&|;|\r?\n)\s*/u).map(x=>x.trim()).filter(Boolean).join(" & "):"";
const displayRecordData=(payload:string)=>{const d=JSON.parse(payload);if(typeof d.breeder==="string")d.breeder=breederText(d.breeder);return d};
const taskName=(value:unknown)=>String(value??"").trim().replace(/\s+/g," ");
const taskKey=(value:unknown)=>taskName(value).normalize("NFKC").toLocaleLowerCase("sv-SE");
const rememberTask=(db:D1Database,stall:string,name:string)=>db.prepare("INSERT INTO tm_task_catalogue(stall,normalized,name,created) VALUES(?,?,?,?) ON CONFLICT(stall,normalized) DO NOTHING").bind(stall,taskKey(name),taskName(name),now());
const fieldKey=(value:unknown)=>String(value??"").trim().replace(/\s+/g," ").normalize("NFKC").toLocaleLowerCase("sv-SE");
const rememberFields=(db:D1Database,stall:string,mod:{id:string;reusable?:string[]},scope:string,data:Record<string,string>)=>(mod.reusable||[]).flatMap(field=>{
 const value=typeof data[field]==="string"?data[field].trim():"",normalized=fieldKey(value);
 if(!normalized||value.length>4000)return [];
 return [db.prepare("INSERT INTO tm_field_catalogue(stall,module,field,scope,normalized,value,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(stall,module,field,scope,normalized) DO NOTHING").bind(stall,mod.id,field,scope,normalized,value,now())];
});
const date=(n=0)=>{let d=new Date();d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};
const readOnly=["Hästägare","Systemadmin"];
const staffMods=["horses","pedigree","training","races","tasks","feed","farrier","vaccines","reminders","media","owners"];
const vetMods=["horses","vet","vaccines","training","feed","pedigree"];
const ownerMods:string[]=[];
async function ctx(){const u=await getAppUser();return u&&env.DB?{db:env.DB,u:{...u,email:u.email.toLowerCase()},license:await activeLicense(env.DB,u.userId)}:null}
async function membership(db:D1Database,stall:string,u:{email:string;userId:string}){const s=await db.prepare("SELECT * FROM stalls WHERE id=?").bind(stall).first<any>();if(!s)return null;if(s.owner===u.userId)return {role:"Tränare",horses:"[]",s,admin:true};const m=await db.prepare("SELECT * FROM members WHERE stall=? AND email=? AND status='Aktiv'").bind(stall,u.email).first<any>();return m?{...m,s,admin:false}:null}
function permitted(role:string,mod:string,write:boolean){if(role==="Tränare")return true;if(role==="Hästskötare")return staffMods.includes(mod)&&(!write||!["horses","pedigree","vaccines","farrier"].includes(mod));if(role==="Veterinär")return vetMods.includes(mod)&&(!write||["vet","vaccines"].includes(mod));if(role==="Hästägare")return ownerMods.includes(mod)&&!write;return false}
export async function GET(req:Request){const c=await ctx();if(!c)return json({error:"Logga in för att fortsätta."},401);const {db,u,license}=c;if(await db.prepare("SELECT 1 FROM members WHERE email=? AND role='Hästägare' AND NOT EXISTS(SELECT 1 FROM stalls WHERE owner=?) LIMIT 1").bind(u.email,u.userId).first())return json({error:"Använd ägarportalen."},403);if(!license)return json({error:"Aktiv licens krävs."},402);const stall=new URL(req.url).searchParams.get("stall");const list=await db.prepare("SELECT DISTINCT s.id,s.name,s.plan FROM stalls s LEFT JOIN members m ON s.id=m.stall WHERE s.owner=? OR (m.email=? AND m.status='Aktiv' AND m.role<>'Hästägare') ORDER BY s.created").bind(u.userId,u.email).all();if(!stall)return json({stalls:list.results});const m=await membership(db,stall,u);if(!m||m.role==="Hästägare")return json({error:"Åtkomst nekad"},403);if(!await activeLicense(db,m.s.owner))return json({error:"Stallägaren har ingen aktiv licens"},402);const result=await db.prepare("SELECT * FROM records WHERE stall=? ORDER BY updated DESC").bind(stall).all<any>();const ids=JSON.parse(m.horses||"[]");const records=result.results.filter(r=>permitted(m.role,r.module,false)&&(!["Hästägare","Veterinär"].includes(m.role)||ids.includes(r.module==="horses"?r.id:r.horse))).map(r=>({id:r.id,module:r.module,horse:r.horse,data:displayRecordData(r.payload),updated:r.updated}));if(m.role==="Hästägare")for(const r of records){if(r.module==="horses"){for(const k of ["owner","chip","reg","notes","gear","keeper"])delete r.data[k]}if(r.module==="owners"&&String(r.data.owner).toLowerCase()!==u.email)r.data={subject:"Ägarmeddelande",date:r.data.date,message:"Meddelandet är inte adresserat till ditt konto."}}
// Keep legacy free-text assignments intact; only resolve unambiguous exact names.
const allHorses=result.results.filter(r=>r.module==="horses").map(r=>({id:r.id,name:String(JSON.parse(r.payload).name||"")}));
const assignments=(await db.prepare("SELECT staff,horse FROM tm_staff_assignments WHERE stall=?").bind(stall).all<{staff:string;horse:string}>()).results;
const staff=result.results.filter(r=>r.module==="staff").map(r=>{const data=JSON.parse(r.payload);const explicit=data.assignmentVersion==="1";const legacy=String(data.horses||"").split(",").map((n:string)=>n.trim()).filter(Boolean);const ids=explicit?assignments.filter(a=>a.staff===r.id).map(a=>a.horse):data.role==="Hästskötare"?allHorses.filter(h=>legacy.includes(h.name)&&allHorses.filter(x=>x.name===h.name).length===1).map(h=>h.id).slice(0,10):[];return {id:r.id,name:String(data.name||""),ids,legacy:explicit?String(data.legacyHorses||""):String(data.horses||""),explicit}});
const visibleHorses=records.filter(r=>r.module==="horses");
const keepers=Object.fromEntries(visibleHorses.map(h=>[h.id,staff.filter(s=>s.ids.includes(h.id)).map(s=>({id:s.id,name:s.name}))]));
for(const r of records.filter(r=>r.module==="staff")){const p=staff.find(x=>x.id===r.id)!;r.data.horseIds=JSON.stringify(p.ids);r.data.legacyHorses=p.legacy;r.data.horses=allHorses.filter(h=>p.ids.includes(h.id)).map(h=>h.name).join(", ");}
// Expose only the names and IDs necessary for the task picker, not personnel contact details.
const taskPeople=permitted(m.role,"tasks",false)?result.results.filter(r=>r.module==="staff").map(r=>{const d=JSON.parse(r.payload);return {id:r.id,name:String(d.name||""),role:String(d.role||"")}}).filter(p=>p.name).sort((a,b)=>a.name.localeCompare(b.name,"sv")):[];
const taskOptions=new Map<string,string>();
if(permitted(m.role,"tasks",false)){
 const saved=(await db.prepare("SELECT name FROM tm_task_catalogue WHERE stall=? ORDER BY created").bind(stall).all<{name:string}>()).results;
 for(const {name} of saved)if(taskKey(name))taskOptions.set(taskKey(name),name);
 for(const r of records.filter(r=>r.module==="tasks")){
  const name=taskName(r.data.name);if(name&&!taskOptions.has(taskKey(name)))taskOptions.set(taskKey(name),name);
  const oldId=r.data.personId||"",oldName=r.data.person||"";
  const matches=oldId?taskPeople.filter(p=>p.id===oldId):taskPeople.filter(p=>p.name===oldName);
  if(matches.length===1){r.data.personId=matches[0].id;r.data.person=matches[0].name}
 }
}
const taskCatalogue=[...taskOptions.values()].sort((a,b)=>a.localeCompare(b,"sv"));
// Catalogue values are isolated by stall, module and field. For a veterinarian
// with assigned horses, only the values originating from those visible horses
// may be returned. Read-only roles never receive a reusable catalogue.
const fieldMaps=new Map<string,Map<string,Map<string,string>>>();
const restricted=["Hästägare","Veterinär"].includes(m.role);
const allowedScope=new Set(visibleHorses.map(h=>h.id));
function addFieldOption(module:string,field:string,scope:string,value:unknown){
 const mod=modules.find(x=>x.id===module);
 if(!mod?.reusable?.includes(field)||!permitted(m.role,module,true)||(restricted&&!allowedScope.has(scope)))return;
 if(typeof value!=="string"||!fieldKey(value)||value.length>4000)return;
 let mFields=fieldMaps.get(module);if(!mFields){mFields=new Map();fieldMaps.set(module,mFields)}
 let choices=mFields.get(field);if(!choices){choices=new Map();mFields.set(field,choices)}
 const key=fieldKey(value);if(!choices.has(key))choices.set(key,value.trim());
}
const savedFields=(await db.prepare("SELECT module,field,scope,value FROM tm_field_catalogue WHERE stall=? ORDER BY created").bind(stall).all<{module:string;field:string;scope:string;value:string}>()).results;
for(const v of savedFields)addFieldOption(v.module,v.field,v.scope,v.value);
for(const r of records){
 // Existing manually registered values are immediately available, without a backfill.
 // Imported Race Data test fixtures do not populate persistent suggestions.
 if(String(r.id).startsWith("rd-"))continue;
 const mod=modules.find(x=>x.id===r.module);if(!mod?.reusable?.length)continue;
 const scope=r.module==="horses"?r.id:mod.horse?r.horse:"";
 for(const field of mod.reusable)addFieldOption(r.module,field,scope,r.data[field]);
}
const fieldCatalogue=Object.fromEntries([...fieldMaps].map(([module,fields])=>[module,Object.fromEntries([...fields].map(([field,choices])=>[field,[...choices.values()].sort((a,b)=>a.localeCompare(b,"sv"))]))]));
const photos=(await db.prepare("SELECT horse,slot,updated FROM tm_horse_photos WHERE stall=?").bind(stall).all<{horse:string;slot:string;updated:string}>()).results.filter(p=>records.some(r=>["horses","staff"].includes(r.module)&&r.id===p.horse));const members=m.admin?(await db.prepare("SELECT email,role,status,horses FROM members WHERE stall=?").bind(stall).all()).results:[];const audit=m.admin?(await db.prepare("SELECT * FROM audit WHERE stall=? ORDER BY created DESC LIMIT 50").bind(stall).all()).results:[];return json({stalls:list.results,stall:{id:stall,name:m.s.name,plan:m.s.plan},role:m.role,admin:m.admin,records,members,audit,photos,keepers,taskCatalogue,taskPeople,fieldCatalogue})}
export async function POST(req:Request){if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.startsWith("application/json")||req.headers.get("sec-fetch-site")==="cross-site")return json({error:"Ogiltig begäran"},403);const c=await ctx();if(!c)return json({error:"Logga in."},401);const {db,u,license}=c;if(await db.prepare("SELECT 1 FROM members WHERE email=? AND role='Hästägare' AND NOT EXISTS(SELECT 1 FROM stalls WHERE owner=?) LIMIT 1").bind(u.email,u.userId).first())return json({error:"Använd ägarportalen."},403);if(!license)return json({error:"Aktiv licens krävs."},402);let b:any;try{b=await req.json()}catch{return json({error:"Ogiltig data"},400)};if(!b||typeof b!=="object")return json({error:"Ogiltig data"},400);
if(b.action==="create"){const name=String(b.name||"").trim().slice(0,100);if(!name)return json({error:"Ange stallnamn"},400);const id=uid();const statements=[db.prepare("INSERT INTO stalls (id,name,owner,plan,created) VALUES (?,?,?,?,?)").bind(id,name,u.userId,license.name,now())];await db.batch(statements);return json({id})}
const stall=String(b.stall||"");const m=await membership(db,stall,u);if(!m||m.role==="Hästägare")return json({error:"Åtkomst nekad"},403);if(!await activeLicense(db,m.s.owner))return json({error:"Stallägaren har ingen aktiv licens"},402);
const auditStmt=(action:string,target:string)=>db.prepare("INSERT INTO audit VALUES (?,?,?,?,?,?)").bind(uid(),stall,u.email,action,target,now());
if(b.action==="seed"){if(!m.admin)return json({error:"Enbart stalladministratör"},403);const n=await db.prepare("SELECT count(*) n FROM records WHERE stall=?").bind(stall).first<any>();if(n.n)return json({error:"Exempeldata kan bara läggas in i ett tomt stall."},409);const ownerLicense=await activeLicense(db,m.s.owner);if(!ownerLicense)return json({error:"Stallägaren har ingen aktiv licens"},402);const total=await db.prepare("SELECT count(*) n FROM records r JOIN stalls s ON r.stall=s.id WHERE s.owner=? AND r.module='horses'").bind(m.s.owner).first<any>();if(ownerLicense.horse_limit>0&&total.n+3>ownerLicense.horse_limit)return json({error:"Paketets hästgräns skulle överskridas"},409);const demoId=()=>"demo-"+uid();const a=demoId(),h=demoId(),k=demoId(),statements:any[]=[];const add=(mod:string,horse:string,data:any,id=demoId())=>statements.push(db.prepare("INSERT INTO records VALUES (?,?,?,?,?,?)").bind(id,stall,mod,horse,JSON.stringify(data),now()));
add("horses","",{name:"Nordic Star",gender:"Valack",birth:"2021-05-04",breed:"Varmblod",status:"I träning",box:"A 04",keeper:"Elin",goal:"Startklar",shoeNext:date(8)},a);
add("horses","",{name:"Midnight Echo",gender:"Sto",birth:"2022-04-15",breed:"Varmblod",status:"I träning",box:"A 07",keeper:"Johan",goal:"Kval"},h);
add("horses","",{name:"Silver Horizon",gender:"Hingst",birth:"2020-06-02",breed:"Varmblod",status:"Skadad",box:"B 02",keeper:"Elin",goal:"Återhämtning"},k);
add("staff","",{name:"Elin Andersson",role:"Hästskötare",horses:"Nordic Star, Silver Horizon"});add("staff","",{name:"Johan Lund",role:"Hästskötare",horses:"Midnight Echo"});
add("training",a,{date:date(),time:"09:00",type:"Intervaller",distance:"1600",driver:"Elin",status:"Planerad"});add("training",h,{date:date(),time:"10:30",type:"Joggning",distance:"3000",driver:"Johan",status:"Genomförd"});add("training",a,{date:date(2),time:"10:00",type:"Heat",status:"Planerad"});
add("tasks","",{date:date(),time:"06:00",name:"Morgonutfodring",person:"Elin",period:"Morgon",status:"Genomförd"});add("tasks","",{date:date(),time:"07:00",name:"Visitation",person:"Johan",period:"Morgon",status:"Planerad"});
add("vaccines",a,{type:"A2 / influensa",date:date(-300),dose:"R (revaccination)",next:date(12),vet:"Fiktiv veterinär"});add("vet",k,{date:date(-2),reason:"Ömhet",status:"Ej startklar",followup:date(5),notes:"Fiktiv journal. Kontroll av veterinär krävs."});add("farrier",h,{date:date(-25),name:"Exempelhovslagare",next:date(7)});add("feed",a,{date:date(),meal:"Morgon",forage:"4",notes:"Fiktiv exempelpost, ej foderråd"});add("races",a,{date:date(8),deadline:date(3),track:"Solvalla",status:"Planerad",distance:"2140"});add("economy",a,{date:date(),type:"Kostnad",category:"Hovslagare",amount:"1600",status:"Öppen"});add("economy",a,{date:date(),type:"Intäkt",category:"Träningsavgift",amount:"9500",status:"Avstämd"});await db.batch([...statements,auditStmt("Exempeldata skapad",stall)]);return json({ok:true})}
if(b.action==="member"){if(!m.admin)return json({error:"Åtkomst nekad"},403);const email=String(b.email||"").trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!roles.includes(b.role)||!["Aktiv","Spärrad","Raderad"].includes(b.status))return json({error:"Kontrollera e-post, roll och status"},400);const horses=Array.isArray(b.horses)?b.horses.filter((x:any)=>typeof x==="string"):[];if(b.status==="Raderad")await db.batch([db.prepare("DELETE FROM members WHERE stall=? AND email=?").bind(stall,email),auditStmt("Medlem raderad",email)]);else await db.batch([db.prepare("INSERT INTO members VALUES (?,?,?,?,?) ON CONFLICT(stall,email) DO UPDATE SET role=excluded.role,status=excluded.status,horses=excluded.horses").bind(stall,email,b.role,b.status,JSON.stringify(horses)),auditStmt("Medlem "+b.status,email)]);return json({ok:true})}
if(b.action==="settings"){if(!m.admin)return json({error:"Åtkomst nekad"},403);const name=String(b.name||"").trim().slice(0,100);if(!name)return json({error:"Ogiltiga inställningar"},400);await db.batch([db.prepare("UPDATE stalls SET name=? WHERE id=?").bind(name,stall),auditStmt("Inställningar ändrade",stall)]);return json({ok:true})}
const mod=modules.find(x=>x.id===b.module);if(!mod||!permitted(m.role,mod.id,true))return json({error:"Åtkomst nekad"},403);const id=typeof b.id==="string"&&b.id?b.id:uid();const existing=await db.prepare("SELECT * FROM records WHERE id=? AND stall=? AND module=?").bind(id,stall,mod.id).first<any>();if(b.id&&!existing)return json({error:"Posten finns inte"},404);
const horse=String(b.horse||existing?.horse||"");if(mod.horse){if(!horse||!await db.prepare("SELECT id FROM records WHERE id=? AND stall=? AND module='horses'").bind(horse,stall).first())return json({error:"Välj en häst i stallet"},400);if(m.role==="Veterinär"&&(!JSON.parse(m.horses||"[]").includes(horse)||(existing&&!JSON.parse(m.horses||"[]").includes(existing.horse))))return json({error:"Åtkomst nekad"},403)}
if(b.action==="delete"){if(!existing)return json({error:"Posten finns inte"},404);if(["horses","staff"].includes(mod.id)&&await db.prepare("SELECT horse FROM tm_horse_photos WHERE stall=? AND horse=? LIMIT 1").bind(stall,id).first())return json({error:"Ta först bort postens uppladdade bilder."},409);if(mod.id==="horses"&&await db.prepare("SELECT horse FROM tm_staff_assignments WHERE stall=? AND horse=? LIMIT 1").bind(stall,id).first())return json({error:"Hästen är en passhäst. Ta först bort tilldelningen i personalregistret."},409);if(mod.id==="horses"&&await db.prepare("SELECT id FROM tm_owner_messages WHERE stall=? AND horse=? LIMIT 1").bind(stall,id).first())return json({error:"Hästen har ägarmeddelanden. Markera som såld i stället."},409);if(mod.id==="horses"&&await db.prepare("SELECT id FROM records WHERE stall=? AND horse=? LIMIT 1").bind(stall,id).first())return json({error:"Hästen har kopplade journaler. Markera som såld i stället."},409);const previousName=mod.id==="tasks"?taskName(JSON.parse(existing.payload).name):"";
const oldScope=mod.id==="horses"?id:mod.horse?existing.horse:"";
await db.batch([...(previousName?[rememberTask(db,stall,previousName)]:[]),...(!String(id).startsWith("demo-")&&!String(id).startsWith("rd-")?rememberFields(db,stall,mod,oldScope,JSON.parse(existing.payload)):[]),db.prepare("DELETE FROM records WHERE id=? AND stall=?").bind(id,stall),auditStmt("Raderad "+mod.name,id)]);return json({ok:true})}
if(b.action!=="save"||!b.data||typeof b.data!=="object")return json({error:"Ogiltig åtgärd"},400);let data:Record<string,string>={},assignmentIds:string[]=[];for(const [key,,type] of mod.fields){if(mod.fixed&&Object.hasOwn(mod.fixed,key)){const historic=existing?JSON.parse(existing.payload)[key]:undefined;data[key]=typeof historic==="string"&&historic?historic:mod.fixed[key];continue}let v=String(b.data[key]??"").trim();if(v.length>4000)return json({error:"Fältet är för långt"},400);if(type?.startsWith("select:")&&v&&!type.slice(7).split(",").includes(v))return json({error:"Ogiltigt val"},400);if(type==="number"&&v&&!Number.isFinite(Number(v)))return json({error:"Ogiltigt tal"},400);data[key]=v}
if(typeof data.breeder==="string")data.breeder=breederText(data.breeder);
if(mod.id==="tasks"){
 data.name=taskName(data.name);if(!data.name)return json({error:"Ange en arbetsuppgift."},400);
 const old=existing?JSON.parse(existing.payload):{};
 const idValue=b.data.personId;
 if(idValue!==undefined&&typeof idValue!=="string")return json({error:"Ogiltig ansvarig."},400);
 const personId=String(idValue||"");
 // Old tasks remain editable even if the historical responsible person is no longer registered.
 if(personId){
  const person=await db.prepare("SELECT payload FROM records WHERE id=? AND stall=? AND module='staff'").bind(personId,stall).first<{payload:string}>();
  if(person){const name=String(JSON.parse(person.payload).name||"");if(!name)return json({error:"Välj en person med namn i personalregistret."},400);data.person=name;data.personId=personId}
  else if(existing&&old.personId===personId){data.person=String(old.person||"");data.personId=personId}
  else return json({error:"Välj en ansvarig från det här stallets personalregister."},400);
 }else if(data.person&&(!existing||data.person!==String(old.person||""))){
  return json({error:"Välj ansvarig från rullistan."},400);
 }else if(existing&&data.person&&old.personId&&idValue===undefined){data.personId=String(old.personId)}
 else data.personId="";
}
if(mod.id==="staff"){
 if(!data.name||!data.role)return json({error:"Ange namn och roll."},400);
 let selection:unknown;try{selection=JSON.parse(String(b.data.horseIds??"[]"))}catch{return json({error:"Ogiltigt val av passhästar."},400)}
 if(!Array.isArray(selection)||selection.some(x=>typeof x!=="string")||new Set(selection).size!==selection.length||selection.length>10||(selection.length&&data.role!=="Hästskötare"))return json({error:"Välj högst tio olika passhästar för en hästskötare."},400);
 assignmentIds=selection as string[];
 const h=(await db.prepare("SELECT id,payload FROM records WHERE stall=? AND module='horses'").bind(stall).all<any>()).results;
 if(assignmentIds.some(id=>!h.some(r=>r.id===id)))return json({error:"Alla passhästar måste finnas i ditt stall."},400);
 const old=existing?JSON.parse(existing.payload):{};
 // Retain original free text and prior URL, without exposing uploader as a URL field.
 data.legacyHorses=String(old.assignmentVersion==="1"?old.legacyHorses||"":old.horses||"");
 if(old.photo)data.photo=String(old.photo);
 data.horses=h.filter(r=>assignmentIds.includes(r.id)).map(r=>JSON.parse(r.payload).name).join(", ");
 data.assignmentVersion="1";
}
if(existing&&String(existing.id).startsWith("rd-"))data.source="TEST – Race Data (fiktiv)";
if(mod.id==="horses"&&!data.name)return json({error:"Hästnamn krävs"},400);if(mod.id==="horses"&&!existing){const ownerLicense=await activeLicense(db,m.s.owner);if(!ownerLicense)return json({error:"Stallägaren har ingen aktiv licens"},402);const lim=ownerLicense.horse_limit;if(lim>0){const n=await db.prepare("SELECT count(*) n FROM records r JOIN stalls s ON r.stall=s.id WHERE s.owner=? AND r.module='horses'").bind(m.s.owner).first<any>();if(n.n>=lim)return json({error:"Abonnemangets hästgräns är nådd"},409)}}
await db.batch([db.prepare("INSERT INTO records VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET horse=excluded.horse,payload=excluded.payload,updated=excluded.updated WHERE records.stall=excluded.stall AND records.module=excluded.module").bind(id,stall,mod.id,mod.horse?horse:"",JSON.stringify(data),now()),...(mod.id==="tasks"?[rememberTask(db,stall,data.name),...(existing&&taskName(JSON.parse(existing.payload).name)?[rememberTask(db,stall,taskName(JSON.parse(existing.payload).name))]:[])]:[]),...rememberFields(db,stall,mod,mod.id==="horses"?id:mod.horse?horse:"",data),...(existing&&!String(id).startsWith("demo-")&&!String(id).startsWith("rd-")?rememberFields(db,stall,mod,mod.id==="horses"?id:mod.horse?existing.horse:"",JSON.parse(existing.payload)):[]),...(mod.id==="staff"?[db.prepare("DELETE FROM tm_staff_assignments WHERE stall=? AND staff=?").bind(stall,id),...assignmentIds.map(h=>db.prepare("INSERT INTO tm_staff_assignments(stall,staff,horse) VALUES(?,?,?)").bind(stall,id,h))]:[]),auditStmt((existing?"Ändrad ":"Skapad ")+mod.name,id)]);return json({ok:true,id})}
