import {categories,intervals,type Category} from "./race-data-shared";
import {demoAdapter,mapHorse,liveReadiness} from "./race-data-adapter";
import {activeLicense} from "./app-auth";
const stamp=()=>new Date().toISOString();
const uid=async(s:string)=>"rd-"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);
const parse=(s:string)=>JSON.parse(s);
export const selected=(x:any):Category[]=>Array.isArray(x)?[...new Set(x.filter(k=>Object.hasOwn(categories,k)))] as Category[]:[];
export async function rdSettings(db:D1Database){const r=await db.prepare("SELECT * FROM rd_settings WHERE id='global'").bind().first<any>();return {enabled:r?!!r.enabled:true,intervals:r?{...intervals,...parse(r.intervals)} as typeof intervals:intervals,live:liveReadiness()}}
export async function log(db:D1Database,stall:string,actor:string,action:string,status:string,details:any){await db.prepare("INSERT INTO rd_logs VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,actor,action,status,JSON.stringify(details),stamp()).run()}
export async function saveSettings(db:D1Database,actor:string,b:any){if(typeof b.enabled!=="boolean")throw Error("Välj testadapterns status.");const v:any={};for(const k of Object.keys(categories)){const n=Number(b.intervals?.[k]);if(!Number.isInteger(n)||n<1||n>720)throw Error("Intervall ska vara 1–720 timmar.");v[k]=n}await db.prepare("INSERT INTO rd_settings VALUES('global',?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,intervals=excluded.intervals,updated=excluded.updated").bind(b.enabled?1:0,JSON.stringify(v),stamp()).run();await log(db,"",actor,"Inställningar","OK",{enabled:b.enabled,intervals:v});return rdSettings(db)}
export async function logs(db:D1Database,stall?:string){return (await (stall===undefined?db.prepare("SELECT * FROM rd_logs ORDER BY created DESC LIMIT 200").bind():db.prepare("SELECT * FROM rd_logs WHERE stall=? ORDER BY created DESC LIMIT 100").bind(stall)).all<any>()).results}
export async function stallState(db:D1Database,stall:string){const s=await db.prepare("SELECT auto FROM rd_stalls WHERE stall=?").bind(stall).first<any>();const links=(await db.prepare("SELECT horse_key,category,synced FROM rd_links WHERE stall=? ORDER BY synced DESC").bind(stall).all<any>()).results;return {settings:await rdSettings(db),auto:!!s?.auto,links,logs:await logs(db,stall)}}
export async function setAuto(db:D1Database,stall:string,actor:string,auto:boolean){await db.prepare("INSERT INTO rd_stalls VALUES(?,?,?) ON CONFLICT(stall) DO UPDATE SET auto=excluded.auto,updated=excluded.updated").bind(stall,auto?1:0,stamp()).run();await log(db,stall,actor,"Schemaläggning","OK",{auto})}
type Row={id:string;module:string;horse:string;data:Record<string,string>;original:string|null};
type Change={external:string;category:Category;module:string;record:string;status:string;changes:Record<string,string>;conflicts:string[];snapshot:Record<string,string>};
export async function planImport(db:D1Database,stall:string,owner:string,horseKey:string,wanted:Category[],isSync=false){
 if(!(await rdSettings(db)).enabled)throw Error("Testadaptern är inaktiverad.");
 const h=await demoAdapter.horse(horseKey);if(!h)throw Error("Testhästen finns inte.");
 const lic=await activeLicense(db,owner);if(!lic)throw Error("Aktiv licens krävs.");
 const linked=(await db.prepare("SELECT * FROM rd_links WHERE stall=? AND horse_key=?").bind(stall,horseKey).all<any>()).results;
 const raw=(await db.prepare("SELECT * FROM records WHERE stall=?").bind(stall).all<any>()).results;
 const rows=new Map<string,Row>(raw.map(r=>[r.id,{id:r.id,module:r.module,horse:r.horse,data:parse(r.payload),original:r.payload}]));
 const horseId=await uid(stall+"|"+horseKey+"|horse"),existing=rows.get(horseId);
 if(raw.some(r=>r.module==="horses"&&String(parse(r.payload).reg||"").trim().toUpperCase()===h.reg.toUpperCase()&&r.id!==horseId))throw Error("Registreringsnumret finns redan i ett annat hästkort. Ingen automatisk sammanslagning görs.");
 if(!existing&&linked.length)throw Error("Det importerade hästkortet har raderats. Synkronisering stoppad.");
 if(!existing){if(isSync)throw Error("Ingen tidigare importerad häst.");if(!wanted.includes("basic"))throw Error("Grunduppgifter krävs vid ny häst.");const total=await db.prepare("SELECT count(*) n FROM records r JOIN stalls s ON r.stall=s.id WHERE s.owner=? AND r.module='horses'").bind(owner).first<any>();if(lic.horse_limit>0&&total.n>=lic.horse_limit)throw Error("Licensens hästgräns är nådd.")}
 const changes:Change[]=[],touched=new Set<string>();
 for(const m of mapHorse(h).filter(m=>wanted.includes(m.category))){
  const rid=await uid(stall+"|"+horseKey+"|"+m.entity),old=linked.find(l=>l.external===m.external);let row=rows.get(rid);
  if(!row&&linked.some(l=>l.record===rid)){changes.push({external:m.external,category:m.category,module:m.module,record:rid,status:"Raderad lokalt – hoppas över",changes:{},conflicts:["Raderad post"],snapshot:old?parse(old.snapshot):{}});continue}
  if(!row){row={id:rid,module:m.module,horse:m.module==="horses"?"":horseId,data:{},original:null};rows.set(rid,row)}
  const base=old?parse(old.snapshot):{},delta:Record<string,string>={},conflicts:string[]=[],next={...base};
  for(const [k,v] of Object.entries(m.data)){const current=row.data[k];if(current===v){next[k]=v;continue}if(current===undefined||(!old&&current==="")||current===base[k]){delta[k]=v;row.data[k]=v;next[k]=v}else conflicts.push(k)}
  if(Object.keys(delta).length||row.original===null)touched.add(rid);
  changes.push({external:m.external,category:m.category,module:m.module,record:rid,status:conflicts.length?"Lokala ändringar bevaras":row.original===null?"Ny post":Object.keys(delta).length?"Uppdatering":"Oförändrad",changes:delta,conflicts,snapshot:next})
 }
 return {horse:h.name,horseId,changes,rows:[...touched].map(k=>rows.get(k)!),newHorse:!existing,limit:lic.horse_limit}
}
export async function applyImport(db:D1Database,stall:string,owner:string,actor:string,horseKey:string,wanted:Category[],isSync=false){
 const p=await planImport(db,stall,owner,horseKey,wanted,isSync),when=stamp();const stmts:D1PreparedStatement[]=[];
 for(const r of p.rows){if(r.original===null)stmts.push(db.prepare("INSERT INTO records VALUES (?,?,?,?,?,?)").bind(r.id,stall,r.module,r.horse,JSON.stringify(r.data),when));else stmts.push(db.prepare("UPDATE records SET payload=?,updated=? WHERE stall=? AND id=? AND payload=?").bind(JSON.stringify(r.data),when,stall,r.id,r.original))}
 for(const c of p.changes){if(c.status.startsWith("Raderad"))continue;stmts.push(db.prepare("INSERT INTO rd_links VALUES(?,?,?,?,?,?,?) ON CONFLICT(stall,external) DO UPDATE SET snapshot=excluded.snapshot,synced=excluded.synced").bind(stall,c.external,c.record,horseKey,c.category,JSON.stringify(c.snapshot),when))}
 const detail={horse:p.horse,horseKey,created:p.rows.filter(r=>r.original===null).length,updated:p.rows.filter(r=>r.original!==null).length,conflicts:p.changes.flatMap(c=>c.conflicts.map(field=>({record:c.record,field}))),changes:p.changes.map(c=>({module:c.module,category:c.category,status:c.status,fields:Object.keys(c.changes)}))};
 stmts.push(db.prepare("INSERT INTO rd_logs VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,actor,isSync?"Synkronisering":"Import",detail.conflicts.length?"Konflikt":"OK",JSON.stringify(detail),when),db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,actor,isSync?"Race Data TEST synk":"Race Data TEST import",p.horseId,when));
 await db.batch(stmts);return detail
}
export async function syncStall(db:D1Database,stall:string,owner:string,actor:string,dueOnly:boolean){
 const config=await rdSettings(db);if(!config.enabled||!await activeLicense(db,owner))return {skipped:true,processed:0,errors:0};
 const links=(await db.prepare("SELECT horse_key,category,MAX(synced) synced FROM rd_links WHERE stall=? GROUP BY horse_key,category").bind(stall).all<any>()).results;const groups=new Map<string,Category[]>();
 for(const l of links){if(!Object.hasOwn(categories,l.category))continue;const hours=config.intervals[l.category as Category];if(!dueOnly||Date.parse(l.synced)+hours*3600000<=Date.now()){const arr=groups.get(l.horse_key)||[];arr.push(l.category);groups.set(l.horse_key,arr)}}
 let processed=0,errors=0;for(const [horse,cat] of groups)try{await applyImport(db,stall,owner,actor,horse,cat,true);processed++}catch(e){errors++;await log(db,stall,actor,"Synkronisering","Fel",{horse,message:(e as Error).message})}
 return {processed,errors}
}
export async function runDue(db:D1Database){const entries=(await db.prepare("SELECT s.id,s.owner FROM rd_stalls r JOIN stalls s ON s.id=r.stall WHERE r.auto=1").bind().all<any>()).results;let processed=0,errors=0;for(const s of entries){const a=await syncStall(db,s.id,s.owner,"Schemalagt Race Data TEST",true);processed+=a.processed;errors+=a.errors}return {processed,errors}}
export {demoAdapter};
