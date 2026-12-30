import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const code=ts.transpileModule(readFileSync("app/bangz-resend.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const m=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const original=globalThis.fetch;try{
 let calls=0;
 globalThis.fetch=async (url,opts)=>{calls++;assert.equal(url,"https://api.resend.com/emails");assert.equal(opts.headers.Authorization,"Bearer re_fake_test_key");assert.equal(opts.headers["Idempotency-Key"],"test-1");const b=JSON.parse(opts.body);assert.deepEqual(b.to,[m.TEST_RECIPIENT]);assert.equal(b.reply_to,m.MAILBOX);return Response.json({id:"mock-message"})};
 const q={id:"test-1",to:m.TEST_RECIPIENT,subject:"Test",text:"Test only"};
 assert.equal((await m.sendResend(undefined,"info@bangz.se",q)).delivery,"not_configured");assert.equal(calls,0);
 assert.equal((await m.sendResend("re_fake_test_key","Example <info@bangz.se>",q)).delivery,"accepted");assert.equal(calls,1);
 globalThis.fetch=async()=>Response.json({},{status:403});
 assert.equal((await m.sendResend("re_fake_test_key","info@bangz.se",q)).httpStatus,403);
 globalThis.fetch=async()=>Response.json({});
 assert.equal((await m.sendResend("re_fake_test_key","info@bangz.se",q)).delivery,"unconfirmed");
 globalThis.fetch=async()=>{throw Error("timeout")};
 assert.equal((await m.sendResend("re_fake_test_key","info@bangz.se",q)).delivery,"unconfirmed");
 assert(m.scoped({received_for:["app@inbound.bangz.se"]},"app@inbound.bangz.se"));assert(!m.scoped({to:["other@inbound.bangz.se"]},"app@inbound.bangz.se"));assert(!m.scoped({to:["info@bangz.se"]},"app@inbound.bangz.se"));
 assert(m.validInbound("app@inbound.bangz.se"));assert(!m.validInbound("app@gmail.com"));
 assert.equal(m.safeMail({from:"User <user@example.com>",reply_to:["reply@example.com"],subject:"\nTest",text:"test"}).recipient,"reply@example.com");
 console.log("PASS: missing key, Gmail test recipient, idempotency, accepted vs unconfirmed, HTTP error, timeout, inbound isolation, sender reply.");
}finally{globalThis.fetch=original}
