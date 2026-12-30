import {quickpayWebhookStatus} from "../../../worker/quickpay-webhook.mjs";
import {env} from "cloudflare:workers";
import {getAppUser} from "../../app-auth";
import {qpConfig,qpStatus,qpConnection,qpSelfTest} from "../../bangz-quickpay.mjs";
export const dynamic="force-dynamic";
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const config=()=>qpConfig(env,"TM");
export async function GET(){
 const u=await getAppUser();if(!(!!u?.admin))return json({error:"Administratörsbehörighet krävs."},403);
 return json({...qpStatus(config()),webhook:quickpayWebhookStatus(env,"TM"),mode:env.TM_TEST_MODE==="true"?"test":"live_config_required",integration:"license_adapter"});
}
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.startsWith("application/json")||req.headers.get("sec-fetch-site")==="cross-site")return json({error:"Ogiltig källa."},403);
 const u=await getAppUser();if(!(!!u?.admin))return json({error:"Administratörsbehörighet krävs."},403);
 const raw=await req.text();if(raw.length>1024)return json({error:"Ogiltig begäran."},400);
 let v:any;try{v=JSON.parse(raw)}catch{return json({error:"Ogiltig begäran."},400)}
 if(v?.confirm!==true||!["selftest","connection"].includes(v.action))return json({error:"Bekräfta testet."},400);
 return json(v.action==="selftest"?await qpSelfTest():await qpConnection(config()));
}
