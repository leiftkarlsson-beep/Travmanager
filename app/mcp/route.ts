import {bridgeTest} from "../bangz-mail-bridge";
import {env} from "cloudflare:workers";
import {getChatGPTUser} from "../chatgpt-auth";
import {isAdmin} from "../app-auth";
import {maintenance} from "../billing";
import {runDue} from "../race-data";
export const dynamic="force-dynamic";
export async function POST(req:Request){let b:any;try{b=await req.json()}catch{return Response.json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}})}
 const reply=(result:any)=>Response.json({jsonrpc:"2.0",id:b.id??null,result});const tool={name:"subscription_maintenance",description:"Owner-only: reconcile pending Quickpay payments and queue license reminders and send eligible emails. Test mode never sends real email.",inputSchema:{type:"object",properties:{},additionalProperties:false}};
 if(b.method==="server/discover")return reply({supportedVersions:["2026-07-28"],capabilities:{tools:{}}});
 if(b.method==="initialize")return reply({protocolVersion:"2026-07-28",capabilities:{tools:{}},serverInfo:{name:"TravManager",version:"1.7.1"}});
 if(b.method==="tools/list")return reply({tools:[tool,{name:"email_integration_test",description:"Owner-only: send one explicitly confirmed, non-customer Resend test email to the requested external Gmail address; no payment, license or customer email tasks.",inputSchema:{type:"object",properties:{confirm:{type:"boolean",enum:[true]}},required:["confirm"],additionalProperties:false}}]});
 if(b.method==="tools/call"&&b.params?.name==="email_integration_test"){const u=await getChatGPTUser();if(!u||!isAdmin(u.email)||!env.DB||b.params?.arguments?.confirm!==true)return reply({isError:true,content:[{type:"text",text:"Åtkomst eller bekräftelse saknas."}]});return reply({content:[{type:"text",text:JSON.stringify(await bridgeTest())}]})}
 if(b.method==="tools/call"&&b.params?.name===tool.name){const u=await getChatGPTUser();if(!u||!isAdmin(u.email)||!env.DB)return reply({content:[{type:"text",text:"Åtkomst nekad."}],isError:true});try{return reply({content:[{type:"text",text:JSON.stringify({...await maintenance(env.DB),raceData:await runDue(env.DB)})}]})}catch{return reply({content:[{type:"text",text:"Underhåll misslyckades"}],isError:true})}}
 return Response.json({jsonrpc:"2.0",id:b.id??null,error:{code:-32601,message:"Method not found"}})
}
