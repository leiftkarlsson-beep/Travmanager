import { writeFile } from 'node:fs/promises';

const id = process.env.TM_D1_DATABASE_ID?.trim();
const bucket = process.env.TM_R2_BUCKET?.trim() || 'bangz-travmanager-staging';
if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
  throw new Error('TM_D1_DATABASE_ID must be a D1 database UUID.');
}
if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
  throw new Error('TM_R2_BUCKET must be a valid R2 bucket name.');
}
const enableWorkersDev = process.env.TM_ENABLE_WORKERS_DEV?.trim() || 'false';
if (!['true', 'false'].includes(enableWorkersDev)) throw new Error('Invalid TM_ENABLE_WORKERS_DEV.');
const config = {
  name: 'bangz-travmanager-staging',
  main: 'dist/server/index.js',
  compatibility_date: '2026-05-15',
  compatibility_flags: ['nodejs_compat'],
  workers_dev: enableWorkersDev === 'true',
  preview_urls: false,
  vars: { BANGZ_EXTERNAL_DEPLOYMENT: 'true', TM_TEST_MODE: 'true' },
  d1_databases: [{ binding: 'DB', database_name: 'bangz-travmanager-staging', database_id: id, migrations_dir: 'drizzle' }],
  r2_buckets: [{ binding: 'BUCKET', bucket_name: bucket }],
  no_bundle: true,
  rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs'] }],
  assets: { directory: 'dist/client', binding: 'ASSETS', run_worker_first: true },
};
// Optional administrator identity; never grant a role by default.
const adminEmail = process.env.TM_ADMIN_EMAIL?.trim().toLowerCase();
if (adminEmail) {
  if (adminEmail.length > 254 || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(adminEmail)) throw new Error('Invalid TM_ADMIN_EMAIL.');
  config.vars.TM_ADMIN_EMAIL = adminEmail;
}
const team = process.env.TM_ACCESS_TEAM_DOMAIN?.trim();
const aud = process.env.TM_ACCESS_AUD?.trim();
if (Boolean(team) !== Boolean(aud)) throw new Error('Set both Access build variables or neither.');
if (enableWorkersDev === 'true' && !(team && aud)) {
  throw new Error('workers.dev requires both Cloudflare Access settings.');
}
if (team && aud) {
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/.test(team) ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(aud)) throw new Error('Invalid Cloudflare Access settings.');
  config.vars.CF_ACCESS_TEAM_DOMAIN = team;
  config.vars.CF_ACCESS_AUD = aud;
}
await writeFile('wrangler.staging.jsonc', JSON.stringify(config, null, 2) + '\n');
console.log('Staging configuration generated. No deployment was performed.');
