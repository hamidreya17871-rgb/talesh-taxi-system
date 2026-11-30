import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const permit = await readFile(new URL('../src/components/TaxiPermitPage.tsx', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261130120000_official_taxi_permit_workflow.sql', import.meta.url), 'utf8');

assert.match(app, /import TaxiPermitPage from '@\/components\/TaxiPermitPage';/);
assert.match(app, /profile\.is_license_expert === true/);
assert.match(permit, /fields\.slice\(9,14\)/, 'Permit preview must render exactly five vehicle values');
assert.match(permit, /values\.slice\(9,14\)/, 'Permit print must render exactly five vehicle values');
assert.match(permit, /identity_number/, 'National identity booklet number must be captured and printed');
assert.match(permit, /محل کاربری/, 'Vehicle field label must match the approved permit template');
assert.match(permit, /if \(!templateAvailable\)/, 'Printing must stop if the official template is missing');
assert.match(permit, /disabled=\{!templateAvailable\}/, 'Print button must remain disabled until the template loads');
assert.match(permit, /<img class="template" src="\$\{TEMPLATE_URL\}"/, 'Print window must load the template as an image before printing');
assert.doesNotMatch(permit, /permit-preview-signatory|\$\{signatory\}/, 'Do not duplicate the signatory already printed on the background template');
assert.match(migration, /licenses_official_permit_number_uidx/, 'Official permit numbers must be unique');
for (const field of ['driver_first_name','driver_last_name','identity_number','driver_national_code','father_name','birth_date','birth_place','vehicle_type','taxi_row_no','vehicle_plate','usage_type','mission_location']) {
  assert.ok(migration.includes(field), `Migration must persist and validate ${field}`);
}
assert.match(migration, /OLD\.status IS DISTINCT FROM 'در حال بررسی'/, 'Driver edits must be limited to pending legacy uploads');
assert.match(migration, /p\.is_disciplinary_committee = false/, 'Permit issuance must exclude committee-only accounts');
assert.match(migration, /l\.deleted_at IS NULL/, 'Referral RPC must reject deleted letters');

const incomingReferralGuard = migration.indexOf("IF v_direction <> 'outgoing' THEN");
const incomingReferralStatus = migration.indexOf("UPDATE public.letters SET status = 'ارجاع شده'");
assert.ok(incomingReferralGuard >= 0 && incomingReferralStatus > incomingReferralGuard, 'Outgoing referrals must not overwrite the outgoing approval lifecycle');
assert.ok(migration.includes("NEW.status IN ('در انتظار تأیید مدیر', 'امضا شده')"), 'Outgoing letters must be blocked from manager approval while referrals are pending');
assert.ok(migration.includes("r.status = 'pending'"), 'Pending referral gate must check unresolved referral rows');

console.log('Permit workflow regression checks passed.');
