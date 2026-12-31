// Verify Cloudflare Access assertions before creating application identity headers.
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const keyCache = new Map();
const TTL = 300_000;

function bytes(part) {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('invalid_encoding');
  const raw = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function json(part) { return JSON.parse(dec.decode(bytes(part))); }
export function accessSettings(env) {
  const issuer = String(env.CF_ACCESS_TEAM_DOMAIN || '').replace(/\/$/, '');
  const audience = String(env.CF_ACCESS_AUD || '');
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/.test(issuer) ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(audience)) return null;
  return { issuer, audience };
}
async function keys(issuer, fetcher, now) {
  const cached = keyCache.get(issuer);
  if (cached && now - cached.at < TTL) return cached.keys;
  const response = await fetcher(issuer + '/cdn-cgi/access/certs', {
    redirect: 'manual', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('keys_unavailable');
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length > 20) throw new Error('invalid_keys');
  keyCache.set(issuer, { at: now, keys: body.keys });
  return body.keys;
}
export async function verifyAccess(assertion, env, fetcher = fetch, now = Date.now()) {
  const settings = accessSettings(env);
  if (!settings || typeof assertion !== 'string' || assertion.length > 16384) return null;
  try {
    const parts = assertion.split('.');
    if (parts.length !== 3) return null;
    const header = json(parts[0]);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200) return null;
    const jwk = (await keys(settings.issuer, fetcher, now)).find(k =>
      k.kid === header.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256'));
    // Unknown keys fail closed; the cache refreshes on its bounded TTL.
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(parts[2]), enc.encode(parts[0] + '.' + parts[1]))) return null;
    const p = json(parts[1]), seconds = Math.floor(now / 1000);
    if (p.iss !== settings.issuer || !(Array.isArray(p.aud) ? p.aud.includes(settings.audience) : p.aud === settings.audience) ||
        !Number.isFinite(p.exp) || p.exp <= seconds || (p.nbf !== undefined && (!Number.isFinite(p.nbf) || p.nbf > seconds + 30)) ||
        (p.type !== undefined && p.type !== 'app') ||
        typeof p.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(p.sub) ||
        typeof p.email !== 'string' || p.email.length > 254 || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(p.email)) return null;
    return { userId: 'cf:' + p.sub, email: p.email.toLowerCase() };
  } catch { return null; }
}
export function identityRequest(request, identity) {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) {
    if (name.startsWith('oai-authenticated-user-') || name === 'x-bangz-gateway-secret') headers.delete(name);
  }
  headers.set('oai-authenticated-user-id', identity.userId);
  headers.set('oai-authenticated-user-email', identity.email);
  return new Request(request, { headers });
}
