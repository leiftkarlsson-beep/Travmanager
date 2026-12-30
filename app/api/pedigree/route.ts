import {env} from "cloudflare:workers";
import {getAppUser,activeLicense} from "../../app-auth";
import {calculatePedigree,validatePedigree,normalizeBreeders,mergePedigrees,type Pedigree} from "../../pedigree-data";
import {defaultCOI,normalizeDepth,externalCOI,matingPedigree,type COISettings} from "../../pedigree-data";
import {demoAdapter,liveReadiness} from "../../race-data-adapter";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function access(req:Request,write=false){
 const u=await getAppUser(),db=env.DB;if(!u||!db)return json({error:"Logga in."},401);
 const q=new URL(req.url).searchParams,stall=q.get("stall")||"",horse=q.get("horse")||"";
 if(await db.prepare("SELECT 1 FROM members WHERE email=? AND role='Hästägare' AND NOT EXISTS(SELECT 1 FROM stalls WHERE owner=?) LIMIT 1").bind(u.email.toLowerCase(),u.userId).first())return json({error:"Åtkomst nekad."},403);
 const s=await db.prepare("SELECT owner FROM stalls WHERE id=?").bind(stall).first<{owner:string}>();if(!s)return json({error:"Åtkomst nekad."},403);
 const owner=s.owner===u.userId;const m=owner?null:await db.prepare("SELECT role,horses FROM members WHERE stall=? AND email=? AND status='Aktiv'").bind(stall,u.email.toLowerCase()).first<{role:string;horses:string}>();
 if(!owner&&(!m||!["Tränare","Hästskötare","Veterinär"].includes(m.role)||(write&&m.role!=="Tränare")||(m.role==="Veterinär"&&!JSON.parse(m.horses||"[]").includes(horse))))return json({error:"Åtkomst nekad."},403);
 if(!await activeLicense(db,u.userId)||!await activeLicense(db,s.owner))return json({error:"Aktiv licens krävs."},402);
 const h=await db.prepare("SELECT payload FROM records WHERE stall=? AND id=? AND module='horses'").bind(stall,horse).first<{payload:string}>();if(!h)return json({error:"Hästen finns inte i stallet."},404);
 const hd=JSON.parse(h.payload);return {db,u,stall,horse,subject:{name:String(hd.name||""),reg:String(hd.reg||"")},breeder:String(hd.breeder||""),gender:String(hd.gender||""),test:String(hd.source||"").startsWith("TEST"),canEdit:owner||m?.role==="Tränare"};
}
type Context=Exclude<Awaited<ReturnType<typeof access>>,Response>;
async function loadPedigree(c:Context){
 const {db,stall,horse,subject}=c;
 const stored=await db.prepare("SELECT ancestors,updated,source,coi_settings FROM tm_horse_pedigrees WHERE stall=? AND horse=?").bind(stall,horse).first<{ancestors:string;updated:string;source:string;coi_settings:string}>();
 const related=(await db.prepare("SELECT payload FROM records WHERE stall=? AND horse=? AND module='pedigree' ORDER BY updated DESC").bind(stall,horse).all<{payload:string}>()).results.map(x=>JSON.parse(x.payload));
 const fallback:Pedigree={};for(const [slot,field] of [["F","father"],["M","mother"],["MF","mf"]] as const){const name=related.find(x=>x[field])?.[field];if(typeof name==="string"&&name.trim())fallback[slot]={name:name.trim(),reg:""}}
 const ancestors=stored?JSON.parse(stored.ancestors) as Pedigree:fallback;
 const breeder=normalizeBreeders(c.breeder||String(related.find(x=>x.breeder)?.breeder||""));
 const settings:COISettings={...defaultCOI(),...JSON.parse(stored?.coi_settings||"{}")};
 let calculation=null,warning="";try{calculation=calculatePedigree(ancestors,subject,settings.depth)}catch(e){warning=(e as Error).message}
 const source=stored?.source||"legacy",test=c.test||source==="race-data-test"||(!stored&&related.some(x=>String(x.source||"").startsWith("TEST")));
 return {stored,ancestors,subject,breeder,calculation,settings,warning,updated:stored?.updated||null,source,canEdit:c.canEdit,test};
}
async function adapterStatus(db:D1Database){const r=await db.prepare("SELECT enabled FROM rd_settings WHERE id='global'").bind().first<{enabled:number}>();return {...liveReadiness(),testEnabled:r?r.enabled===1:true}}
export async function GET(req:Request){
 const c=await access(req);if(c instanceof Response)return c;const {stored,...result}=await loadPedigree(c);
 const api=await adapterStatus(c.db);const testEligible=api.testEnabled&&!!await demoAdapter.pedigree(c.subject.reg);
 return json({...result,api:{liveAvailable:api.liveAvailable,reason:api.reason,testEnabled:api.testEnabled,testEligible}});
}
async function digest(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)))),x=>x.toString(16).padStart(2,"0")).join("")}
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"Ogiltig begäran."},403);
 const c=await access(req,true);if(c instanceof Response)return c;const {db,stall,horse,subject,u}=c;
 let b:any;try{b=await req.json();if(!b||typeof b!=="object")throw Error()}catch{return json({error:"Ogiltig begäran."},400)}
 if(b.action==="save-coi"){
  const current=await loadPedigree(c);let settings:COISettings;
  try{const depth=normalizeDepth(b.depth),st=externalCOI(b.st,"st"),breedly=externalCOI(b.breedly,"breedly");if(current.test&&(st||breedly))throw Error("Externa verkliga värden får inte kopplas till TEST-hästar.");
   const calculation=calculatePedigree(current.ancestors,subject,depth);settings={depth,st,breedly,computed:{value:calculation.coefficient,known:calculation.known,total:calculation.total,updated:new Date().toISOString()}};
   const stamp=new Date().toISOString();
   await db.batch([db.prepare("INSERT INTO tm_horse_pedigrees(stall,horse,ancestors,updated,actor,source,coi_settings) VALUES(?,?,?,?,?,?,?) ON CONFLICT(stall,horse) DO UPDATE SET coi_settings=excluded.coi_settings").bind(stall,horse,JSON.stringify(current.ancestors),stamp,u.email,current.source,JSON.stringify(settings)),db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,"Inavelsvärden och källor sparade",horse,stamp)]);
   return json({settings,calculation});
  }catch(e){return json({error:(e as Error).message},400)}
 }
 if(b.action==="test-mating"){
  if(typeof b.other!=="string"||b.other===horse||!["sire","dam"].includes(b.as))return json({error:"Välj två olika hästar och föräldraroll."},400);
  const target=new URL(req.url);target.searchParams.set("horse",b.other);
  const other=await access(new Request(target),false);if(other instanceof Response)return other;
  if((c.gender&&c.gender!==(b.as==="sire"?"Hingst":"Sto"))||(other.gender&&other.gender!==(b.as==="sire"?"Sto":"Hingst")))return json({error:"Välj en hingst som far och ett sto som mor."},400);
  const h=await loadPedigree(c),o=await loadPedigree(other);
  if(h.test!==o.test)return json({error:"Blanda inte testhäst och verklig häst."},400);
  try{const depth=normalizeDepth(b.depth),p=b.as==="sire"?matingPedigree(subject,other.subject,h.ancestors,o.ancestors):matingPedigree(other.subject,subject,o.ancestors,h.ancestors);
   return json({calculation:calculatePedigree(p,undefined,depth),test:h.test||o.test});
  }catch(e){return json({error:(e as Error).message},400)}
 }
 if(b.action==="preview-import"||b.action==="apply-import"){
  // Production wire schema, credentials and entitlement must be verified before enabling.
  const info=await adapterStatus(db);
  if(b.mode!=="test")return json({error:"Skarp import ej tillgänglig. "+info.reason},409);
  if(!info.testEnabled)return json({error:"Race Data-testadaptern är inaktiverad."},409);
  if(!subject.reg.trim())return json({error:"Ange hästens registreringsnummer i hästregistret först."},400);
  const remote=await demoAdapter.pedigree(subject.reg);
  if(!remote||remote.reg.trim().toUpperCase()!==subject.reg.trim().toUpperCase())return json({error:"Ingen teststamtavla matchar hästens registreringsnummer. Testdata får inte importeras till en verklig häst."},404);
  const current=await loadPedigree(c),replace=b.replace===true;let incoming:Pedigree,merged,calc=null,warning="";
  try{incoming=validatePedigree(remote.ancestors);merged=mergePedigrees(current.ancestors,incoming,replace);try{calc=calculatePedigree(merged.ancestors,subject,current.settings.depth)}catch(e){warning=(e as Error).message}}catch(e){return json({error:(e as Error).message},400)}
  const token=await digest({stall,horse,subject,updated:current.updated,source:current.source,ancestors:current.ancestors,incoming,replace});
  if(b.action==="preview-import")return json({token,mode:"TEST",horse:remote.name,reg:remote.reg,incoming,...merged,calculation:calc,warning});
  if(b.confirm!==true||b.token!==token)return json({error:"Förhandsgranskningen behöver bekräftas på nytt. Stamtavlan kan ha ändrats."},409);
  if(warning||!calc)return json({error:warning||"Ogiltig stamtavla."},400);
  const stamp=new Date().toISOString(),stored=current.stored;
  const result=stored?await db.prepare("UPDATE tm_horse_pedigrees SET ancestors=?,updated=?,actor=?,source=?,coi_settings=? WHERE stall=? AND horse=? AND ancestors=? AND updated=? AND source=?").bind(JSON.stringify(merged.ancestors),stamp,u.email,"race-data-test",JSON.stringify({...current.settings,st:null,breedly:null,computed:{value:calc.coefficient,known:calc.known,total:calc.total,updated:stamp}}),stall,horse,stored.ancestors,stored.updated,stored.source).run():await db.prepare("INSERT INTO tm_horse_pedigrees(stall,horse,ancestors,updated,actor,source) VALUES(?,?,?,?,?,?) ON CONFLICT(stall,horse) DO NOTHING").bind(stall,horse,JSON.stringify(merged.ancestors),stamp,u.email,"race-data-test").run();
  if(!result.meta.changes)return json({error:"Stamtavlan ändrades samtidigt. Förhandsgranska igen."},409);
  await db.batch([db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,"Stamtavla Race Data TEST import",horse,stamp),db.prepare("INSERT INTO rd_logs VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,"Stamtavla (5 generationer) TEST import","OK",JSON.stringify({horse,reg:remote.reg,added:merged.added,enriched:merged.enriched,replaced:merged.replaced,conflicts:merged.conflicts.length}),stamp)]);
  return json({ancestors:merged.ancestors,updated:stamp,source:"race-data-test",test:true,calculation:calc});
 }
 if(b.action&&b.action!=="save")return json({error:"Ogiltig åtgärd."},400);
 const prior=await loadPedigree(c);let p:Pedigree,calc;try{p=validatePedigree(b.ancestors);calculatePedigree(p,subject,Math.max(5,...Object.keys(p).map(k=>k.length)));calc=calculatePedigree(p,subject,prior.settings.depth)}catch(e){return json({error:(e as Error).message},400)}
 const stamp=new Date().toISOString();
 // Do not remove historical test provenance with a manual edit.
 const source=prior.test?"race-data-test":"manual";
 await db.batch([db.prepare("INSERT INTO tm_horse_pedigrees(stall,horse,ancestors,updated,actor,source,coi_settings) VALUES(?,?,?,?,?,?,?) ON CONFLICT(stall,horse) DO UPDATE SET ancestors=excluded.ancestors,updated=excluded.updated,actor=excluded.actor,source=excluded.source,coi_settings=excluded.coi_settings").bind(stall,horse,JSON.stringify(p),stamp,u.email,source,JSON.stringify({...prior.settings,computed:{value:calc.coefficient,known:calc.known,total:calc.total,updated:stamp}})),db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),stall,u.email,"Stamtavla sparad",horse,stamp)]);
 return json({ancestors:p,calculation:calc,updated:stamp,source,test:prior.test});
}
