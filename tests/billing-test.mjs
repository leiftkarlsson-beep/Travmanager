import {DatabaseSync} from "node:sqlite";import {readFileSync,readdirSync} from "node:fs";import ts from "typescript";import assert from "node:assert/strict";
const sql=new DatabaseSync(":memory:");for(const f of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())sql.exec(readFileSync("drizzle/"+f,"utf8").replaceAll("--> statement-breakpoint",""));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {first:async()=>s.get(...args)||null,all:async()=>({results:s.all(...args)}),run:async()=>{const r=s.run(...args);return {meta:{changes:Number(r.changes)}}}}}}},async batch(items){sql.exec("BEGIN");try{for(const s of items)await s.run();sql.exec("COMMIT")}catch(e){sql.exec("ROLLBACK");throw e}}};
const transpile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const imp=s=>import("data:text/javascript;base64,"+Buffer.from(transpile(s)).toString("base64"));
globalThis.tm={db,env:{DB:db,TM_TEST_MODE:"true"},user:null};
const billing=await imp(readFileSync("app/billing.ts","utf8").replace('from "./bangz-quickpay.mjs"','from "'+new URL("../app/bangz-quickpay.mjs",import.meta.url).href+'"').replace('import {sendConfig} from "./bangz-mail-bridge";','const sendConfig=async()=>({key:undefined,from:"TravManager <info@bangz.se>"});').replace('import {sendResend} from "./bangz-resend";','const sendResend=async()=>({delivery:"not_configured"});').replace('import {env} from "cloudflare:workers";','const env=globalThis.tm.env;'));globalThis.tm.billing=billing;
const auth=readFileSync("app/app-auth.ts","utf8").match(/export async function activeLicense[\s\S]+$/)[0];const active=await imp("const env=globalThis.tm.env;"+auth);globalThis.tm.active=active.activeLicense;
const api=await imp(readFileSync("app/api/billing/route.ts","utf8").replace('import {env} from "cloudflare:workers";','const env=globalThis.tm.env;').replace('import {getAppUser,activeLicense} from "../../app-auth";','const getAppUser=async()=>globalThis.tm.user;const activeLicense=globalThis.tm.active;').replace(/import \{packs[^\n]+from "\.\.\/\.\.\/billing";/,'const {packs,now,id,vat,summary,queue,sendPending,paymentLink,verifyPayment,activate,maintenance,configured,testMode,swish,mailReady,manageFree}=globalThis.tm.billing;'));
const post=async(b)=>{let r=await api.POST(new Request("https://test.invalid/api/billing",{method:"POST",headers:{origin:"https://test.invalid","content-type":"application/json"},body:JSON.stringify(b)}));return [r.status,await r.json()]};
const get=async(q="")=>{let r=await api.GET(new Request("https://test.invalid/api/billing"+q));return [r.status,await r.json()]};
assert.equal((await get())[0],401);globalThis.tm.user={userId:"customer",email:"customer@example.invalid",admin:false};assert.equal((await get("?admin=1"))[0],403);
let [,b]=await get();assert.equal(b.license,null);assert.deepEqual(b.packages.map(p=>[p.price,p.horse_limit,p.days]),[[9900,5,30],[29900,20,30],[59900,60,30],[99900,0,30]]);
assert.equal((await post({action:"order",package:"amateur",accept:false}))[0],400);
let [s,o]=await post({action:"order",package:"amateur",accept:true,price:1});assert.equal(s,200);assert.ok(o.id.startsWith("TM"));let order=sql.prepare("SELECT * FROM tm_orders WHERE id=?").get(o.id);assert.equal(order.price,9900);assert.equal(order.vat,1980);assert.equal(order.status,"pending");assert.equal(await active.activeLicense(db,"customer"),null);
assert.equal((await post({action:"order",package:"small",accept:true}))[0],409);assert.equal((await post({action:"testPay",id:o.id}))[0],403);
assert.equal((await post({action:"verify",id:o.id}))[1].ok,false);
globalThis.tm.user={userId:"other",email:"other@example.invalid",admin:false};assert.equal((await post({action:"verify",id:o.id}))[0],404);
globalThis.tm.user={userId:"admin",email:"admin@example.invalid",admin:true};assert.equal((await post({action:"testPay",id:o.id}))[0],200);assert.equal((await post({action:"testPay",id:o.id}))[0],404);
let lic=await active.activeLicense(db,"customer");assert.equal(lic.name,"Amatör");assert.equal(Date.parse(lic.expires)-Date.parse(lic.starts),30*86400000);
assert.equal(sql.prepare("SELECT count(*) n FROM tm_outbox WHERE id=?").get("receipt-"+o.id).n,1);
assert.equal(sql.prepare("SELECT status FROM tm_outbox WHERE id=?").get("receipt-"+o.id).status,"test");
globalThis.tm.env.TM_TEST_MODE="false";assert.equal(await active.activeLicense(db,"customer"),null);globalThis.tm.env.TM_TEST_MODE="true";
let q={id:123,merchant_id:4,order_id:"TM123",currency:"SEK",acquirer:"swish",state:"processed",accepted:true,test_mode:false,operations:[{type:"capture",amount:9900,pending:false,qp_status_code:"20000"}]};let snap={provider_id:"123",id:"TM123",price:9900};assert.ok(billing.verifiedCapture(q,snap,"4"));assert.equal(billing.verifiedCapture({...q,test_mode:true},snap,"4"),false);assert.equal(billing.verifiedCapture({...q,operations:[]},snap,"4"),false);assert.equal(billing.verifiedCapture(q,{...snap,price:1},"4"),false);
assert.equal((await post({action:"revoke",id:o.id}))[0],200);assert.equal(await active.activeLicense(db,"customer"),null);
console.log("PASS: packages, VAT, order snapshot, idempotency, tenant access, payment lock, admin-only simulation, test/real isolation, receipt queue and revocation, provider capture validation");
// Mock the real provider path while ensuring no bank or payment service is contacted.
Object.assign(globalThis.tm.env,{TM_TEST_MODE:"false",TM_QUICKPAY_API_KEY:"synthetic",TM_QUICKPAY_MERCHANT_ID:"42",TM_SWISH_BANK:"swedbank",TM_SWISH_NUMBER:"1230000000",TM_BASE_URL:"https://test.invalid"});
globalThis.tm.user={userId:"live-customer",email:"live@example.invalid",admin:false};
const [liveStatus,liveOrder]=await post({action:"order",package:"small",accept:true});assert.equal(liveStatus,200);
let createCalls=0,mode="bad";const realFetch=globalThis.fetch;
globalThis.fetch=async(url,opt={})=>{
 assert.match(String(url),/^https:\/\/api\.quickpay\.net\/payments/);
 if(opt.method==="POST"){createCalls++;return Response.json({id:42,merchant_id:42,order_id:JSON.parse(opt.body).order_id,currency:"SEK"})}
 if(opt.method==="PUT"){assert.equal(JSON.parse(opt.body).amount,29900);assert.equal(JSON.parse(opt.body).payment_methods,"swish");return Response.json({url:"https://payment.quickpay.net/payments/synthetic"})}
 return Response.json({id:42,merchant_id:42,order_id:liveOrder.id,currency:"SEK",acquirer:"swish",state:"processed",accepted:true,test_mode:mode==="bad",operations:[{type:"capture",amount:29900,pending:false,qp_status_code:"20000"}]});
};
try{
 assert.equal((await post({action:"link",id:liveOrder.id}))[1].url,"https://payment.quickpay.net/payments/synthetic");
 assert.equal((await post({action:"link",id:liveOrder.id}))[0],200);assert.equal(createCalls,1);
 assert.equal((await post({action:"verify",id:liveOrder.id}))[1].ok,false);assert.equal(await active.activeLicense(db,"live-customer"),null);
 mode="good";assert.equal((await post({action:"verify",id:liveOrder.id}))[1].ok,true);assert.equal((await active.activeLicense(db,"live-customer")).name,"Small");
 assert.equal(sql.prepare("SELECT count(*) n FROM tm_outbox WHERE id=?").get("receipt-"+liveOrder.id).n,1);
}finally{globalThis.fetch=realFetch}
console.log("PASS Quickpay mocked: saved order, stable provider link, rejected test payment, verified live capture, single receipt");
