const types=["demo","race","accounts","orders","logs"] as const;
type Kind=typeof types[number];
type Row=Record<string,any>;
const tableKeys:Record<string,string[]>={records:["id"],rd_links:["stall","external"],rd_logs:["id"],audit:["id"],tm_accounts:["id"],tm_orders:["id"],tm_cases:["id"],tm_outbox:["id"],tm_admin_log:["id"]};
const stable=(o:any):string=>o===null||typeof o!=="object"?JSON.stringify(o):Array.isArray(o)?"["+o.map(stable).join(",")+"]":"{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const all=async(db:D1Database,q:string)=>(await db.prepare(q).bind().all<Row>()).results;
const key=(r:Entry)=>r.table+"|"+tableKeys[r.table].map(k=>r.row[k]).join("|");
type Entry={table:string;row:Row;kind:Kind;label:string};
export type Choice={kinds:Kind[];accounts:string[];stall:string};
export function choices(b:any):Choice{const kinds=Array.isArray(b.kinds)?[...new Set(b.kinds.filter((k:any)=>types.includes(k)))] as Kind[]:[];return {kinds:kinds.sort(),accounts:Array.isArray(b.accounts)?[...new Set(b.accounts.filter((a:any)=>typeof a==="string").slice(0,20))].sort() as string[]:[],stall:typeof b.stall==="string"?b.stall:""}}
const safeData=(r:Row)=>{try{return JSON.parse(r.payload)}catch{return {}}};
const isTestOrder=(o:Row)=>o.mode==="test"&&(!o.provider_id)&&(!o.link)&&(!o.provider||String(o.provider).startsWith("TEST"));
const active=(o:Row)=>o.status==="paid"&&o.starts<=new Date().toISOString()&&o.expires>new Date().toISOString();
// Original 1.0–1.2 fixtures have no immutable marker. Match their exact recognizable fields
// in addition to the seed audit timestamp; ambiguous older records are not cleanup candidates.
const legacyFixture=(r:Row)=>{const d=safeData(r);switch(r.module){
 case "horses":return [["Nordic Star","2021-05-04","A 04"],["Midnight Echo","2022-04-15","A 07"],["Silver Horizon","2020-06-02","B 02"]].some(([name,birth,box])=>d.name===name&&d.birth===birth&&d.box===box&&d.breed==="Varmblod");
 case "staff":return (d.name==="Elin Andersson"&&d.horses==="Nordic Star, Silver Horizon"||d.name==="Johan Lund"&&d.horses==="Midnight Echo")&&d.role==="Hästskötare";
 case "training":return (d.type==="Intervaller"&&d.distance==="1600"&&d.driver==="Elin"||d.type==="Joggning"&&d.distance==="3000"&&d.driver==="Johan"||d.type==="Heat"&&d.time==="10:00")&&!!r.horse;
 case "tasks":return d.name==="Morgonutfodring"&&d.person==="Elin"&&d.time==="06:00"||d.name==="Visitation"&&d.person==="Johan"&&d.time==="07:00";
 case "vaccines":return d.vet==="Fiktiv veterinär"&&d.type==="A2 / influensa";
 case "vet":return d.notes==="Fiktiv journal. Kontroll av veterinär krävs."&&d.reason==="Ömhet";
 case "farrier":return d.name==="Exempelhovslagare";
 case "feed":return d.notes==="Fiktiv exempelpost, ej foderråd";
 case "races":return d.track==="Solvalla"&&d.status==="Planerad"&&d.distance==="2140"&&!!r.horse;
 case "economy":return d.category==="Hovslagare"&&d.amount==="1600"&&d.type==="Kostnad"||d.category==="Träningsavgift"&&d.amount==="9500"&&d.type==="Intäkt";
 default:return false;
}};
const changed=(a:Row)=>String(a.action).startsWith("Ändrad ")||String(a.action).startsWith("Skapad ");
const accountSafe=(a:Row,u:any,stalls:Row[],members:Row[],free:Row[],orders:Row[],cases:Row[],mail:Row[])=>a.id!==u.userId&&a.email.toLowerCase()!==u.email.toLowerCase()&&!stalls.some(s=>s.owner===a.id)&&!members.some(m=>m.email===a.email)&&!free.some(f=>f.user_id===a.id||f.email===a.email)&&!orders.some(o=>o.user===a.id||o.email===a.email)&&!cases.some(c=>c.user===a.id)&&!mail.some(m=>m.email===a.email&&m.status!=="test");
export async function plan(db:D1Database,u:any,c:Choice){
 if(!u.admin)throw Error("Åtkomst nekad");
 const [stalls,records,audit,members,links,rdlogs,orders,cases,mail,accounts,free,adminLogs,photos,assignments,ownerMessages,horsePedigrees]=await Promise.all([
 all(db,"SELECT * FROM stalls"),all(db,"SELECT * FROM records"),all(db,"SELECT * FROM audit"),all(db,"SELECT * FROM members"),all(db,"SELECT * FROM rd_links"),all(db,"SELECT * FROM rd_logs"),all(db,"SELECT * FROM tm_orders"),all(db,"SELECT * FROM tm_cases"),all(db,"SELECT * FROM tm_outbox"),all(db,"SELECT * FROM tm_accounts"),all(db,"SELECT id,email,user_id FROM tm_free_accounts"),all(db,"SELECT * FROM tm_admin_log"),all(db,"SELECT horse,stall FROM tm_horse_photos"),all(db,"SELECT stall,staff,horse FROM tm_staff_assignments"),all(db,"SELECT stall,horse FROM tm_owner_messages"),all(db,"SELECT stall,horse FROM tm_horse_pedigrees")]);
 const pool:Entry[]=[],protectedRows:{kind:string;label:string;reason:string}[]=[];
 const add=(table:string,row:Row,kind:Kind,label:string)=>pool.push({table,row,kind,label});
 const protect=(kind:string,label:string,reason:string)=>protectedRows.push({kind,label,reason});
 const chosen=(k:Kind)=>c.kinds.includes(k),inStall=(s:string)=>!c.stall||s===c.stall;
 const seedAudit=audit.filter(a=>a.action==="Exempeldata skapad");
 const linkedIds=new Set(links.map(l=>l.record));
 // Legacy seeds can only be recognized by the original seed transaction's narrow timing,
 // original seed audit and absence of an ordinary create/edit audit for that exact ID.
 const editedIds=new Set(audit.filter(changed).map(a=>a.target));
 for(const r of records){if(!inStall(r.stall))continue;
  const race=String(r.id).startsWith("rd-")&&linkedIds.has(r.id);
  const oldSeed=legacyFixture(r)&&!editedIds.has(r.id)&&seedAudit.some(a=>a.stall===r.stall&&Date.parse(a.created)-Date.parse(r.updated)>=0&&Date.parse(a.created)-Date.parse(r.updated)<=1000);
  const demo=String(r.id).startsWith("demo-")||oldSeed;
  const kind=race?"race":demo?"demo":null;if(!kind||!chosen(kind))continue;
  const label=(stalls.find(s=>s.id===r.stall)?.name||r.stall)+" · "+r.module+" · "+(safeData(r).name||safeData(r).date||safeData(r).type||r.id);
  if(horsePedigrees.some(a=>a.stall===r.stall&&a.horse===r.id)){protect(kind,label,"Manuell stamtavla finns.");continue}
  if(ownerMessages.some(a=>a.stall===r.stall&&a.horse===r.id)){protect(kind,label,"Kopplade ägarmeddelanden finns.");continue}
  if(assignments.some(a=>a.stall===r.stall&&(a.horse===r.id||a.staff===r.id))){protect(kind,label,"Kopplade passhästar finns.");continue}
  if(photos.some(p=>p.horse===r.id&&p.stall===r.stall)){protect(kind,label,"Hästen har uppladdade bilder.");continue}
  if(editedIds.has(r.id)){protect(kind,label,"Posten har redigerats manuellt.");continue}
  add("records",r,kind,label);
 }
 // Never remove a horse with a remaining dependent record or an assigned member.
 let candidates=new Set(pool.filter(e=>e.table==="records").map(e=>e.row.id));
 for(const e of [...pool])if(e.table==="records"&&e.row.module==="horses"){
 const h=e.row;if(records.some(r=>r.stall===h.stall&&r.horse===h.id&&!candidates.has(r.id))||members.some(m=>m.stall===h.stall&&String(m.horses||"").includes(h.id))){pool.splice(pool.indexOf(e),1);candidates.delete(h.id);protect(e.kind,e.label,"Kopplade journaler eller medlemsbehörigheter finns kvar.")}}
 if(chosen("race")){
 const blocked=new Set(links.filter(l=>records.some(r=>r.id===l.record&&r.stall===l.stall)&&!candidates.has(l.record)).map(l=>l.stall+"|"+l.horse_key));
 for(const e of [...pool])if(e.kind==="race"&&links.some(l=>l.record===e.row.id&&blocked.has(l.stall+"|"+l.horse_key))){pool.splice(pool.indexOf(e),1);candidates.delete(e.row.id);protect("race",e.label,"Hästens importgrupp innehåller skyddade poster.")}
 for(const l of links)if(inStall(l.stall)&&!blocked.has(l.stall+"|"+l.horse_key)&&(candidates.has(l.record)||!records.some(r=>r.id===l.record&&r.stall===l.stall)))add("rd_links",l,"race","Race Data-koppling · "+l.external);
 }
 if(chosen("orders"))for(const o of orders.filter(isTestOrder)){
 if(active(o)){protect("orders",o.id+" · "+o.email,"Aktiv testlicens – avsluta licensen först.");continue}
 if(cases.some(x=>x.order_id===o.id)){protect("orders",o.id+" · "+o.email,"Har ett kundärende; bevaras.");continue}
 add("tm_orders",o,"orders",o.id+" · "+o.email+" · "+o.name);
 for(const m of mail)if(m.status==="test"&&m.email===o.email&&(["order-"+o.id,"receipt-"+o.id,"activation-"+o.id].includes(m.id)||String(m.id).startsWith("reminder-"+o.id+"-")))add("tm_outbox",m,"orders","Testmejl · "+m.subject);
 }
 const eligible=accounts.filter(a=>accountSafe(a,u,stalls,members,free,orders,cases,mail)).map(a=>({id:a.id,email:a.email,name:a.name}));
 if(chosen("accounts"))for(const a of accounts.filter(a=>c.accounts.includes(a.id))){
 if(!eligible.some(x=>x.id===a.id)){protect("accounts",a.email,"Administratör, koppling till stall/gratiskonto/order/ärende eller skarpt mejl.");continue}
 add("tm_accounts",a,"accounts",a.email+" · "+a.name);
 for(const m of mail.filter(m=>m.email===a.email&&m.status==="test"&&!String(m.id).startsWith("free-")))add("tm_outbox",m,"accounts","Testmejl · "+m.subject);
 }
 if(chosen("logs")){
 for(const r of rdlogs)if(inStall(r.stall))add("rd_logs",r,"logs","Race Data TEST · "+r.action+" · "+r.created);
 for(const a of adminLogs)if(a.action==="Testbetalning"&&orders.some(o=>o.id===a.target&&isTestOrder(o)&&!active(o)))add("tm_admin_log",a,"logs","Testbetalning · "+a.target);
 // Keep original seed and per-record audit as provenance, and keep all cleanup logs.
 }
 const ordered=[...new Map(pool.map(e=>[key(e),e])).values()].sort((a,b)=>{
 const priority=(e:Entry)=>e.table==="records"?(e.row.module==="horses"?2:0):e.table==="rd_links"?1:e.table==="tm_outbox"?3:e.table==="tm_orders"?4:e.table==="tm_accounts"?5:6;
 return priority(a)-priority(b)||key(a).localeCompare(key(b))});
 // Keep a cleanup batch small enough to execute atomically; refuse without silently truncating.
 const groups=new Map<string,Entry[]>();
 for(const e of ordered){
  let group=key(e);
  if(e.kind==="demo")group="demo:"+e.row.stall;
  if(e.kind==="race"){const l=e.table==="rd_links"?e.row:links.find(l=>l.record===e.row.id);group="race:"+e.row.stall+":"+(l?.horse_key||e.row.id)}
  if(e.kind==="orders"){const order=e.table==="tm_orders"?e.row:orders.find(o=>["order-"+o.id,"receipt-"+o.id,"activation-"+o.id].includes(e.row.id)||String(e.row.id).startsWith("reminder-"+o.id+"-"));group="order:"+order?.id}
  if(e.kind==="accounts")group="account:"+e.row.email;
  const g=groups.get(group)||[];g.push(e);groups.set(group,g);
 }
 const included=new Set<string>();let size=0;
 for(const g of groups.values())if(size+g.length<=30){for(const e of g)included.add(key(e));size+=g.length}
 const entries=ordered.filter(e=>included.has(key(e)));const tooLarge=ordered.length>0&&entries.length===0;const remaining=ordered.length-entries.length;
 const hash=await digest(stable({actor:u.userId,c,entries}));
 const backup=entries.map(e=>({table:e.table,kind:e.kind,row:e.table==="tm_accounts"?Object.fromEntries(Object.entries(e.row).filter(([k])=>!["salt","hash"].includes(k))):e.table==="tm_outbox"?{...e.row,body:String(e.row.body||"").replace(/invite=[a-f0-9]{64}/g,"invite=[skyddad]")}:e.row}));
 return {entries,hash,tooLarge,remaining,eligible,protectedRows,backup,stalls:stalls.map(s=>({id:s.id,name:s.name})),summary:entries.map(e=>({table:e.table,kind:e.kind,label:e.label}))}
}
function check(db:D1Database,condition:string,args:any[],id:string){return db.prepare("INSERT INTO tm_cleanup_guard(id,ok) SELECT ?,CASE WHEN "+condition+" THEN 1 ELSE NULL END").bind(id,...args)}
export async function execute(db:D1Database,u:any,c:Choice,hash:string,phrase:string){
 if(phrase!=="RENSA TESTDATA")throw Error("Skriv RENSA TESTDATA för att bekräfta.");
 const p=await plan(db,u,c);if(hash!==p.hash)throw Error("Urvalet har ändrats. Gör en ny förhandsgranskning.");if(!p.entries.length)throw Error("Inga säkra testposter att rensa.");if(p.tooLarge)throw Error("Välj färre kategorier eller ett stall (max 30 poster per rensning).");
 const stmts:D1PreparedStatement[]=[],batchId=crypto.randomUUID();let i=0;
 for(const e of p.entries){const keys=Object.keys(e.row).sort(),conditions=keys.map(k=>'"'+k+'" IS ?').join(" AND ");
 // All rows must still match snapshot. A NULL in the guard's NOT NULL column rolls back the D1 batch.
 stmts.push(check(db,"EXISTS(SELECT 1 FROM "+e.table+" WHERE "+conditions+")",keys.map(k=>e.row[k]),batchId+":"+i++));
 }
 for(const e of p.entries){
  const r=e.row;if(e.table==="records"&&r.module==="horses"){
   // Related rows will have been removed before this guard; any newly added dependency blocks the transaction.
   stmts.push(check(db,"NOT EXISTS(SELECT 1 FROM records WHERE stall=? AND horse=?) AND NOT EXISTS(SELECT 1 FROM members WHERE stall=? AND instr(horses,?)>0) AND NOT EXISTS(SELECT 1 FROM tm_horse_pedigrees WHERE stall=? AND horse=?)",[r.stall,r.id,r.stall,r.id,r.stall,r.id],batchId+":"+i++));
  }
  if(e.table==="tm_accounts"){
   stmts.push(check(db,"NOT EXISTS(SELECT 1 FROM stalls WHERE owner=?) AND NOT EXISTS(SELECT 1 FROM members WHERE email=?) AND NOT EXISTS(SELECT 1 FROM tm_free_accounts WHERE user_id=? OR email=?) AND NOT EXISTS(SELECT 1 FROM tm_orders WHERE user=? OR email=?) AND NOT EXISTS(SELECT 1 FROM tm_cases WHERE user=?) AND NOT EXISTS(SELECT 1 FROM tm_outbox WHERE email=? AND status<>'test')",[r.id,r.email,r.id,r.email,r.id,r.email,r.id,r.email],batchId+":"+i++));
   stmts.push(db.prepare("DELETE FROM tm_sessions WHERE user=?").bind(r.id),db.prepare("DELETE FROM tm_attempts WHERE user=?").bind(r.id));
  }
  if(e.table==="tm_orders")stmts.push(check(db,"NOT EXISTS(SELECT 1 FROM tm_cases WHERE order_id=?)",[r.id],batchId+":"+i++));
  const keys=tableKeys[e.table];stmts.push(db.prepare("DELETE FROM "+e.table+" WHERE "+keys.map(k=>k+"=?").join(" AND ")).bind(...keys.map(k=>r[k])));
 }
 stmts.push(db.prepare("DELETE FROM tm_cleanup_guard WHERE id LIKE ?").bind(batchId+":%"),db.prepare("INSERT INTO tm_admin_log VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),u.email,"Rensning av testdata",JSON.stringify({counts:Object.fromEntries(types.map(k=>[k,p.entries.filter(e=>e.kind===k).length])),stall:c.stall||"Alla stall"}),new Date().toISOString()));
 await db.batch(stmts);return {removed:p.entries.length}
}
