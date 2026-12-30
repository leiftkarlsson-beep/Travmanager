import {env} from "cloudflare:workers";
import {getAppUser} from "../../app-auth";
import {choices,plan,execute} from "../../cleanup";
export const dynamic="force-dynamic";
const json=(x:any,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.startsWith("application/json")||req.headers.get("sec-fetch-site")==="cross-site")return json({error:"Ogiltig begäran"},403);
 const u=await getAppUser();if(!u?.admin||!env.DB)return json({error:"Endast systemadministratör."},403);
 if(env.TM_TEST_MODE!=="true")return json({error:"Rensningsverktyget är spärrat utanför testläge."},403);
 try{const b:any=await req.json(),c=choices(b);if(b.action==="preview"){const p=await plan(env.DB,u,c);return json({hash:p.hash,tooLarge:p.tooLarge,remaining:p.remaining,eligible:p.eligible,protectedRows:p.protectedRows,backup:p.backup,stalls:p.stalls,summary:p.summary})}
 if(b.action==="execute")return json(await execute(env.DB,u,c,String(b.hash||""),String(b.phrase||"")));
 return json({error:"Okänd åtgärd"},400)
 }catch(e){const m=(e as Error).message;return json({error:/RENSA TESTDATA|Urvalet har ändrats|Inga säkra|Välj färre/.test(m)?m:"Rensningen kunde inte genomföras. Inga poster ska tas bort vid ett transaktionsfel. Gör ny förhandsgranskning."},409)}
}
