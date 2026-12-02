import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [app, fleetConfig, renewalUi, permitSql] = await Promise.all([
  readFile('src/App.tsx', 'utf8'),
  readFile('src/lib/fleetConfig.ts', 'utf8'),
  readFile('src/components/PermitRenewalLetters.tsx', 'utf8'),
  readFile('supabase/migrations/20261203120000_complete_taxi_permit_and_atomic_renewal.sql', 'utf8'),
]);

// Pass 1: all authorized modules remain reachable from the main menu.
assert.match(app, /const items = roleItems\.filter\(item => !hasSpecialty \|\| specialistKeys\.has\(item\.key\)\);/);
for (const key of ['secretariat', 'archive', 'leave', 'messages', 'users', 'settings']) {
  assert.ok(fleetConfig.includes("key: '" + key + "'"), 'missing navigation entry: ' + key);
}
assert.match(app, /mobileNavKeysForRole\(profile\.role\)/);

// Pass 2: renewal UI uses the organization timezone and only queues expired permits.
assert.match(renewalUi, /timeZone: 'Asia\/Tehran'/);
assert.match(renewalUi, /\.lte\('expires_on', today\(\)\)/);

// Pass 3: database RPC independently enforces the same rule; UI filtering is not trusted.
assert.match(permitSql, /v_permit\.expires_on > \(now\(\) AT TIME ZONE 'Asia\/Tehran'\)::date/);
assert.match(permitSql, /RAISE EXCEPTION 'permit_not_expired'/);

// Pass 4: protected state transitions remain database RPCs, not direct table writes.
for (const fn of [
  'submit_taxi_permit_for_approval',
  'decide_taxi_permit',
  'void_taxi_permit',
  'create_permit_renewal_draft',
  'finalize_permit_renewal',
]) {
  assert.ok(permitSql.includes('FUNCTION public.' + fn), 'missing protected workflow function: ' + fn);
}

console.log('System navigation and permit workflow invariants passed.');

const formatSource = await (await import('node:fs/promises')).readFile('src/lib/format.ts', 'utf8');
if (!formatSource.includes("timeZone: 'Asia/Tehran'")) throw new Error('Shared date formatter must use Tehran timezone');
