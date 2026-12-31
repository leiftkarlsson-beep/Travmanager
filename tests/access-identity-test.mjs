import assert from 'node:assert/strict';
import { verifyAccess, accessSettings, identityRequest } from '../worker/access-identity.mjs';
const pair = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
  publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256',
}, true, ['sign','verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid:'test-key', use:'sig', alg:'RS256' };
const env = { CF_ACCESS_TEAM_DOMAIN:'https://test-team.cloudflareaccess.com', CF_ACCESS_AUD:'abcdefghijklmnop1234567890' };
const now = Date.now(), sec = Math.floor(now/1000);
const claims = { iss:env.CF_ACCESS_TEAM_DOMAIN, aud:[env.CF_ACCESS_AUD], exp:sec+300, nbf:sec-1, type:'app', sub:'user-123', email:'Owner@Example.com' };
const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
async function token(payload, header = { alg:'RS256', kid:'test-key' }) {
  const data = b64(header)+'.'+b64(payload);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(data));
  return data+'.'+Buffer.from(sig).toString('base64url');
}
let calls=0;
const fetchKeys = async (url, options) => {
  assert.equal(options.redirect, 'manual');
  assert.equal(url, env.CF_ACCESS_TEAM_DOMAIN+'/cdn-cgi/access/certs');
  calls++; return Response.json({keys:[jwk]});
};
const check = async p => verifyAccess(await token(p),env,fetchKeys,now);
assert.deepEqual(await check(claims),{userId:'cf:user-123',email:'owner@example.com'});
for (const changes of [{iss:'https://evil.example'},{aud:['wrong']},{exp:sec},{nbf:sec+90},{type:'org'},{sub:''},{email:'bad'}]) {
  assert.equal(await check({...claims,...changes}),null);
}
assert.equal(await verifyAccess(await token(claims,{alg:'none',kid:'test-key'}),env,fetchKeys,now),null);
const good=await token(claims), [h,p,s]=good.split('.');
assert.equal(await verifyAccess(h+'.'+b64({...claims,email:'attacker@example.com'})+'.'+s,env,fetchKeys,now),null);
assert.equal(await verifyAccess(good,{...env,CF_ACCESS_TEAM_DOMAIN:'https://evil.example'},fetchKeys,now),null);
assert.equal(await verifyAccess(good,{},fetchKeys,now),null);
assert.equal(accessSettings({...env,CF_ACCESS_AUD:''}),null);
assert.equal(calls,1);
const forwarded=identityRequest(new Request('https://example.com/',{headers:{
  'oai-authenticated-user-id':'forged','oai-authenticated-user-full-name':'forged',
  'x-bangz-gateway-secret':'forged',
}}),await check(claims));
assert.equal(forwarded.headers.get('oai-authenticated-user-id'),'cf:user-123');
assert.equal(forwarded.headers.get('oai-authenticated-user-email'),'owner@example.com');
assert.equal(forwarded.headers.get('oai-authenticated-user-full-name'),null);
assert.equal(forwarded.headers.get('x-bangz-gateway-secret'),null);
console.log('Access identity tests passed');
