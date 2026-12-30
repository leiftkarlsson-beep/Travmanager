// Quickpay callbacks are notifications, never payment instructions.
const enc=new TextEncoder();
const out=(s,b)=>Response.json(b,{status:s,headers:{"Cache-Control":"no-store"}});
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
function equal(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function digest(a){return hex(await crypto.subtle.digest("SHA-256",a));}
async function signature(key,body){const k=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",k,body));}
export function quickpaySettings(env,prefix){
 const value=k=>String(env[prefix+"_"+k]||env[k]||"");
 return {secret:value("QUICKPAY_PRIVATE_KEY"),account:value("QUICKPAY_ACCOUNT_ID"),merchant:value("QUICKPAY_MERCHANT_ID"),api:value("QUICKPAY_API_KEY")};
}
export function quickpayWebhookStatus(env,prefix){const c=quickpaySettings(env,prefix);return {path:"/api/webhooks/quickpay",signingConfigured:!!c.secret,accountConfigured:/^\d+$/.test(c.account),merchantConfigured:/^\d+$/.test(c.merchant),apiConfigured:!!c.api};}
async function limited(req){const reader=req.body?.getReader();if(!reader)return new Uint8Array();let length=0,chunks=[];while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>262144){await reader.cancel();return null;}chunks.push(value);}const result=new Uint8Array(length);let off=0;for(const c of chunks){result.set(c,off);off+=c.length;}return result;}
const localQueries={
 CA:"SELECT id AS ref,provider_id,total AS amount FROM license_orders WHERE id=? AND provider_id=? AND mode='live'",
 TM:"SELECT id AS ref,provider_id,price AS amount FROM tm_orders WHERE id=? AND provider_id=? AND mode='live'",
 FK:"SELECT l.provider_order AS ref,l.provider_id,o.gross AS amount FROM fk_quickpay_links l JOIN checkout_orders o ON o.id=l.order_id WHERE l.provider_order=? AND l.provider_id=?"
};
export async function quickpayWebhook(req,env,prefix,onVerified,fetcher=fetch){
 if(req.method!=="POST")return out(405,{error:"method_not_allowed"});
 const c=quickpaySettings(env,prefix);
 if(!c.secret||!/^\d+$/.test(c.account)||!/^\d+$/.test(c.merchant)||!c.api||!env.DB)return out(503,{error:"not_configured"});
 const mac=req.headers.get("QuickPay-Checksum-Sha256")||"";
 if(!/^[a-f0-9]{64}$/i.test(mac))return out(401,{error:"invalid_signature"});
 if(Number(req.headers.get("content-length"))>262144)return out(413,{error:"too_large"});
 let raw;try{raw=await limited(req);}catch{return out(400,{error:"invalid_body"});}
 if(!raw)return out(413,{error:"too_large"});
 if(!equal(await signature(c.secret,raw),mac.toLowerCase()))return out(401,{error:"invalid_signature"});
 if(req.headers.get("QuickPay-Account-ID")!==c.account)return out(403,{error:"wrong_account"});
 if((req.headers.get("QuickPay-Resource-Type")||"").toLowerCase()!=="payment")return out(200,{status:"ignored"});
 let q;try{q=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));}catch{return out(400,{error:"invalid_json"});}
 const provider=String(q?.id||""),ref=q?.order_id;
 if(!/^\d{1,20}$/.test(provider)||typeof ref!=="string"||!/^[-A-Za-z0-9_]{1,80}$/.test(ref)||String(q.merchant_id)!==c.merchant)return out(400,{error:"invalid_reference"});
 // Only known local live orders can be processed. Other apps may share a merchant.
 if(!localQueries[prefix])return out(200,{status:"ignored_no_live_order_flow"});
 try{
 const db=env.DB;
 const order=await db.prepare(localQueries[prefix]).bind(ref,provider).first();
 if(!order)return out(200,{status:"ignored_unknown_order"});
 const id=await digest(raw);
 await db.prepare("CREATE TABLE IF NOT EXISTS bangz_quickpay_events(event_id TEXT PRIMARY KEY,provider_id TEXT NOT NULL,order_ref TEXT NOT NULL,state TEXT NOT NULL,received_at TEXT NOT NULL)").run();
 const seen=await db.prepare("SELECT state FROM bangz_quickpay_events WHERE event_id=?").bind(id).first();
 if(seen)return out(200,{status:"duplicate"});
 // Re-fetch authoritative payment; never trust callback amount, status or browser.
 const r=await fetcher("https://api.quickpay.net/payments/"+provider,{headers:{Authorization:"Basic "+btoa(":"+c.api),"Accept-Version":"v10",Accept:"application/json"},signal:AbortSignal.timeout(15000),redirect:"manual"});
 if(!r.ok)return out(503,{error:"provider_unavailable"});
 const p=await r.json();
 if(String(p?.id)!==provider||p?.order_id!==ref||String(p?.merchant_id)!==c.merchant||p?.currency!=="SEK")return out(409,{error:"provider_mismatch"});
 const success=x=>x?.pending===false&&String(x.qp_status_code)==="20000";
 const captured=p.acquirer==="swish"&&p.test_mode===false&&p.accepted===true&&p.state==="processed"&&Array.isArray(p.operations)&&!p.operations.some(x=>["refund","cancel","void"].includes(x?.type)&&success(x))&&p.operations.some(x=>x?.type==="capture"&&x.amount===order.amount&&success(x));
 // Callback records reconciliation state only. Existing authenticated checkout remains authoritative.
 // No raw payload, personal data or secret is stored.
 if(captured&&onVerified)await onVerified(order,p);
 await db.prepare("INSERT OR IGNORE INTO bangz_quickpay_events(event_id,provider_id,order_ref,state,received_at) VALUES(?,?,?,?,?)").bind(id,provider,ref,captured?"captured_verified":"not_captured",new Date().toISOString()).run();
 return out(200,{status:captured?"captured_verified":"recorded"});
 }catch{return out(503,{error:"retry_later"});}
}
// External deployments must receive application traffic through a trusted identity gateway.
// This does not implement the gateway; it prevents accepting spoofed Sites identity headers.
export async function externalGateway(req,env){
 if(env.BANGZ_EXTERNAL_DEPLOYMENT!=="true")return null;
 const secret=String(env.BANGZ_GATEWAY_SECRET||"");
 const header=req.headers.get("X-Bangz-Gateway-Secret")||"";
 if(secret.length<32||header.length>256||!equal(await digest(enc.encode(secret)),await digest(enc.encode(header))))return out(403,{error:"trusted_gateway_required"});
 return null;
}
