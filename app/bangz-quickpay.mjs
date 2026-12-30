// Shared Bangz Quickpay v10 adapter, based on Controller AI's server-side integration.
// Keep keys in runtime secrets. The browser never supplies payment amounts or references.
export function qpConfig(env, prefix) {
 const key=env[prefix+"_QUICKPAY_API_KEY"]||env.QUICKPAY_API_KEY||"";
 const merchant=String(env[prefix+"_QUICKPAY_MERCHANT_ID"]||env.QUICKPAY_MERCHANT_ID||"");
 const bank=String(env[prefix+"_SWISH_BANK"]||"").toLowerCase();
 const number=String(env[prefix+"_SWISH_NUMBER"]||"");
 const base=String(env[prefix+"_BASE_URL"]||"");
 return {key,merchant,bank,number,base};
}
export function qpStatus(c) {
 return {keyConfigured:!!c.key,merchantConfigured:/^\d+$/.test(c.merchant),bank:["handelsbanken","swedbank"].includes(c.bank)?c.bank:null,swishConfigured:/^123\d{7}$/.test(c.number),baseConfigured:!!c.base};
}
export function qpSafeLink(value) {
 try { const u=new URL(value);return u.protocol==="https:"&&u.hostname==="payment.quickpay.net"&&!u.port&&!u.username&&!u.password?u.href:null; } catch {return null;}
}
export async function qpRequest(c,path,method="GET",body=undefined,fetcher=fetch) {
 if(!c.key)throw Error("Quickpay: säker API-nyckel saknas.");
 if(!/^\/payments(?:\?page_size=1|\/\d+(?:\/link)?)?$/.test(path))throw Error("Quickpay: ogiltig begäran.");
 const r=await fetcher("https://api.quickpay.net"+path,{method,headers:{Authorization:"Basic "+btoa(":"+c.key),"Accept-Version":"v10","Content-Type":"application/json",Accept:"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:"manual"});
 if(!r.ok)throw Error("Quickpay: begäran kunde inte verifieras.");
 return await r.json();
}
export async function qpCreate(c,order,fetcher=fetch) {
 const p=await qpRequest(c,"/payments","POST",{order_id:order.id,currency:"SEK"},fetcher);
 if(!/^\d+$/.test(String(p?.id))||p.order_id!==order.id||p.currency!=="SEK"||c.merchant&&String(p.merchant_id)!==c.merchant)throw Error("Quickpay: ogiltig betalningsreferens.");
 return String(p.id);
}
export async function qpLink(c,providerId,amount,returnUrl,fetcher=fetch) {
 if(!/^\d+$/.test(String(providerId))||!Number.isSafeInteger(amount)||amount<=0)throw Error("Quickpay: ogiltig order.");
 const u=new URL(returnUrl);if(u.protocol!=="https:"||u.username||u.password)throw Error("Quickpay: ogiltig returadress.");
 const p=await qpRequest(c,"/payments/"+providerId+"/link","PUT",{amount,payment_methods:"swish",auto_capture:true,continue_url:u.href,cancel_url:u.href},fetcher);
 const link=qpSafeLink(p?.url);if(!link)throw Error("Quickpay: ogiltig betalningslänk.");return link;
}
export function qpVerified(c,order,q,captureOnly=false) {
 if(!q||!order.providerId||String(q.id)!==String(order.providerId)||q.order_id!==order.id||q.currency!=="SEK"||q.acquirer!=="swish"||q.test_mode!==false||q.accepted!==true||q.state!=="processed"||!Number.isSafeInteger(order.amount)||order.amount<=0||!Array.isArray(q.operations)||c.merchant&&String(q.merchant_id)!==c.merchant)return false;
 const success=x=>x?.pending===false&&String(x.qp_status_code)==="20000";
 if(q.operations.some(x=>["refund","cancel","void"].includes(x?.type)&&success(x)))return false;
 return q.operations.some(x=>(captureOnly?x?.type==="capture":["authorize","capture"].includes(x?.type))&&x.amount===order.amount&&success(x));
}
export function qpPaymentTimestamp(order,q) {
 const success=x=>x?.pending===false&&String(x.qp_status_code)==="20000"&&x.amount===order.amount;
 const ops=q?.operations||[],op=ops.find(x=>x.type==="capture"&&success(x))||ops.find(x=>x.type==="authorize"&&success(x));
 const t=Date.parse(op?.created_at||""),start=typeof order.created==="number"?order.created:Date.parse(order.created),now=Date.now();
 return Number.isFinite(t)&&Number.isFinite(start)&&t>=start-60000&&t<=now?t:now;
}
export async function qpConnection(c,fetcher=fetch) {
 if(!c.key)return {result:"not_configured"};
 try {const response=await qpRequest(c,"/payments?page_size=1","GET",undefined,fetcher);return {result:Array.isArray(response)?"connected":"unconfirmed"};}catch{return {result:"failed"};}
}
// Deliberately synthetic: never creates an external payment or changes an entitlement.
export async function qpSelfTest() {
 const c={key:"synthetic",merchant:"42"},o={id:"TESTQP123456",amount:9900,providerId:"123"},q={id:123,merchant_id:42,order_id:o.id,currency:"SEK",acquirer:"swish",test_mode:false,accepted:true,state:"processed",operations:[{type:"capture",amount:9900,pending:false,qp_status_code:"20000"}]};
 const calls=[];const mock=async(url,init)=>{calls.push({url,method:init.method,body:init.body?JSON.parse(init.body):null});return Response.json(init.method==="POST"?{id:123,order_id:o.id,currency:"SEK",merchant_id:42}:{url:"https://payment.quickpay.net/payments/synthetic"})};
 const id=await qpCreate(c,o,mock),link=await qpLink(c,id,o.amount,"https://example.invalid/",mock);
 const checks={create:id==="123"&&calls[0].body.order_id===o.id,link:!!link&&calls[1].body.payment_methods==="swish"&&calls[1].body.amount===o.amount&&calls[1].body.auto_capture===true,verified:qpVerified(c,o,q,true),wrongAmount:!qpVerified(c,{...o,amount:1},q),wrongOrder:!qpVerified(c,o,{...q,order_id:"OTHER"}),wrongMerchant:!qpVerified(c,o,{...q,merchant_id:43}),wrongAcquirer:!qpVerified(c,o,{...q,acquirer:"card"}),testRejected:!qpVerified(c,o,{...q,test_mode:true}),refundRejected:!qpVerified(c,o,{...q,operations:[...q.operations,{type:"refund",pending:false,qp_status_code:"20000"}]}),redirectRejected:!qpSafeLink("https://payment.quickpay.net.example.invalid/")&&!qpSafeLink("https://user@payment.quickpay.net/")};
 return {result:Object.values(checks).every(Boolean)?"passed":"failed",checks};
}
