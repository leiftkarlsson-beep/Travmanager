import {env} from "cloudflare:workers";
import {getAppUser,activeLicense} from "../../app-auth";
import {rdSettings,saveSettings,logs,stallState,setAuto,planImport,applyImport,syncStall,runDue,log,selected,demoAdapter} from "../../race-data";
export const dynamic="force-dynamic";
const json=(obj:unknown,status=200)=>Response.json(obj,{status,headers:{"Cache-Control":"no-store"}});
async function scope(stall:string){const u=await getAppUser(),db=env.DB;if(!u||!db)return {error:"Logga in",status:401};if(!stall)return u.admin?{u,db,stall:"",owner:u.userId}:{error:"Åtkomst nekad",status:403};const s=await db.prepare("SELECT owner FROM stalls WHERE id=?").bind(stall).first<any>();if(!s||s.owner!==u.userId)return {error:"Åtkomst nekad",status:403};if(!await activeLicense(db,u.userId))return {error:"Aktiv licens krävs",status:402};return {u,db,stall,owner:s.owner}}
export async function GET(req:Request){const url=new URL(req.url),c=await scope(url.searchParams.get("stall")||"");if(!c.db)return json({error:c.error},c.status);return json(c.stall?await stallState(c.db,c.stall):{settings:await rdSettings(c.db),logs:await logs(c.db)})}
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.startsWith("application/json")||req.headers.get("sec-fetch-site")==="cross-site")return json({error:"Ogiltig begäran"},403);
 let b:any;try{b=await req.json();if(!b||typeof b!=="object")throw Error()}catch{return json({error:"Ogiltig data"},400)}const c=await scope(String(b.stall||""));if(!c.db||!c.u)return json({error:c.error},c.status);const {db,u,stall,owner}=c;
 try{
 if(b.action==="test"){if(!(await rdSettings(db)).enabled)throw Error("Testadaptern är inaktiverad.");const r=await demoAdapter.test();await log(db,stall,u.email,"Anslutningstest","OK",r);return json(r)}
 if(!stall){if(b.action==="settings")return json(await saveSettings(db,u.email,b));if(b.action==="runDue")return json(await runDue(db));return json({error:"Okänd administratörsåtgärd"},400)}
 if(b.action==="auto"&&typeof b.auto==="boolean"){await setAuto(db,stall,u.email,b.auto);return json({ok:true})}
 if(!(await rdSettings(db)).enabled)throw Error("Testadaptern är inaktiverad.");
 if(b.action==="search"){const q=String(b.q||"").trim().slice(0,120);return json({horses:(await demoAdapter.search(q)).map(h=>({key:h.key,name:h.name,reg:h.reg,trainer:h.trainer}))})}
 const key=String(b.key||"").slice(0,100),cat=selected(b.categories);
 if(b.action==="preview"){const p=await planImport(db,stall,owner,key,cat);return json({horse:p.horse,changes:p.changes.map(({snapshot,...r})=>r),newHorse:p.newHorse})}
 if(b.action==="import"){if(b.confirm!==true||!cat.length)return json({error:"Bekräfta import av fiktiva testdata."},400);return json(await applyImport(db,stall,owner,u.email,key,cat))}
 if(b.action==="sync")return json(await syncStall(db,stall,owner,u.email,false));
 return json({error:"Okänd åtgärd"},400)
 }catch(e){const message=(e as Error).message;const safe=/Testadaptern|Testhästen|Aktiv licens|Registreringsnumret|hästkortet|Grunduppgifter|hästgräns|Ingen tidigare|Intervall|Välj testadaptern/.test(message)?message:"Importen misslyckades. Inga nya uppgifter ska betraktas som verifierade.";await log(db,stall,u.email,String(b.action||"Fel").slice(0,40),"Fel",{message:safe});return json({error:safe},409)}
}
