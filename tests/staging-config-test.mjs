import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const script = resolve('scripts/generate-staging-config.mjs');
const dir = mkdtempSync(join(tmpdir(), 'tm-staging-'));
const base = { ...process.env, TM_D1_DATABASE_ID: 'b1d0a4e5-96f0-4c1b-9b80-42f80c0b1988' };
for (const k of ['TM_ENABLE_WORKERS_DEV','TM_ACCESS_TEAM_DOMAIN','TM_ACCESS_AUD','TM_R2_BUCKET']) delete base[k];
const run = extra => spawnSync(process.execPath, [script], { cwd: dir, env: { ...base, ...extra }, encoding: 'utf8' });
const config = () => JSON.parse(readFileSync(join(dir, 'wrangler.staging.jsonc'), 'utf8'));
try {
  assert.equal(run({}).status, 0);
  assert.equal(config().workers_dev, false);
  assert.notEqual(run({ TM_ENABLE_WORKERS_DEV: 'true' }).status, 0);
  const access = { TM_ACCESS_TEAM_DOMAIN: 'https://frosty-boat-e6b8.cloudflareaccess.com', TM_ACCESS_AUD: '0123456789abcdef0123456789abcdef' };
  assert.notEqual(run({ TM_ENABLE_WORKERS_DEV: 'true', TM_ACCESS_TEAM_DOMAIN: access.TM_ACCESS_TEAM_DOMAIN }).status, 0);
  assert.equal(run({ ...access, TM_ENABLE_WORKERS_DEV: 'true' }).status, 0);
  assert.equal(config().workers_dev, true);
  assert.equal(config().preview_urls, false);
  assert.equal(config().assets.binding, 'ASSETS');
  assert.equal(config().assets.run_worker_first, true);
  assert.equal(config().vars.CF_ACCESS_AUD, access.TM_ACCESS_AUD);
  assert.equal(config().vars.CF_ACCESS_TEAM_DOMAIN, access.TM_ACCESS_TEAM_DOMAIN);
  assert.notEqual(run({ ...access, TM_ENABLE_WORKERS_DEV: 'yes' }).status, 0);
  console.log('Staging configuration tests passed.');
} finally { rmSync(dir, { recursive: true, force: true }); }
