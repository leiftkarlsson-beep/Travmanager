import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const config = JSON.parse(readFileSync(new URL('../wrangler.production.example.jsonc', import.meta.url), 'utf8'));
assert.equal(config.vars.BANGZ_EXTERNAL_DEPLOYMENT, 'true');
assert.equal(config.vars.TM_TEST_MODE, 'true');
assert.equal(config.workers_dev, false);
assert.equal(config.preview_urls, false);
assert.ok(!config.route && !config.routes && !config.triggers);
assert.equal(config.assets.binding, 'ASSETS');
assert.equal(config.assets.run_worker_first, true);
assert.equal(config.d1_databases[0].binding, 'DB');
assert.equal(config.d1_databases[0].migrations_dir, 'drizzle');
assert.equal(config.r2_buckets[0].binding, 'BUCKET');
for (const key of ['CF_ACCESS_TEAM_DOMAIN', 'CF_ACCESS_AUD', 'TM_ADMIN_EMAIL']) {
  assert.match(config.vars[key], /^REPLACE_WITH_/);
}
console.log('Production example remains isolated and in test mode.');
