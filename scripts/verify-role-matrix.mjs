import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const appUi = await read('../src/App.tsx');
const permitUi = await read('../src/components/TaxiPermitPage.tsx');
const missionUi = await read('../src/components/InspectionMissionsPanel.tsx');
const secretariatUi = await read('../src/components/SecretariatPage.tsx');
const dispatchUi = await read('../src/components/DriverLetterDispatch.tsx');
const specialties = await read('../supabase/migrations/20261129180000_add_expert_specialties_and_inspection_workspace.sql');
const citizenWorkflow = await read('../supabase/migrations/20261201140000_citizen_report_audited_workflow.sql');
const permitWorkflow = await read('../supabase/migrations/20261130120000_official_taxi_permit_workflow.sql');
const attachmentPolicy = await read('../supabase/migrations/20261118064002_restrict_committee_letter_attachments.sql');

// A committee designation is exclusive: overlapping specialty flags must not
// silently expose workspaces whose database policies deny committee access.
assert.match(appUi, /profile\.is_disciplinary_committee === true \? 'disciplinary'/, 'Committee members must land in the committee workspace');
assert.match(appUi, /profile\.is_organization_inspector === true && profile\.is_disciplinary_committee !== true/, 'Committee members must not see the inspection workspace');
assert.match(appUi, /profile\.is_license_expert && !profile\.is_disciplinary_committee/, 'Committee members must not see the permit workspace');
assert.match(appUi, /profile\.is_secretariat_expert && !profile\.is_disciplinary_committee/, 'Committee members must not see the Secretariat or archive workspace');
// Taxi-permit experts who also sit on the disciplinary committee must not see
// controls that the database RLS intentionally denies.
assert.match(permitUi, /profile\.is_license_expert === true && profile\.is_disciplinary_committee !== true/, 'Committee members must not see permit issuance controls');
assert.match(permitUi, /profile\.is_license_expert === true && profile\.is_disciplinary_committee !== true/, 'Committee members must not see legacy permit edit controls');
assert.match(permitWorkflow, /AND p\.is_license_expert = true\s+AND p\.is_disciplinary_committee = false/, 'Permit database policy must exclude committee experts from both insert and update');

// Manager and system-admin mission controls must match current_app_role(), while
// the assignment list must never offer a committee member as an inspector.
assert.match(missionUi, /const isManager = profile\.role === 'manager' \|\| profile\.role === 'admin'/, 'Admin mission controls must match the database manager mapping');
assert.match(missionUi, /\.eq\('is_disciplinary_committee', false\)/, 'Committee members must not appear in the mission-assignment inspector list');

// Secretariat attachment controls must agree with the private attachment RLS.
assert.match(secretariatUi, /canUpload=\{[^\n]*profile\.is_disciplinary_committee !== true/, 'Committee members must not be offered blocked Secretariat attachment uploads');
assert.match(dispatchUi, /profile\.is_disciplinary_committee !== true/, 'Committee members must not dispatch official driver letters');
assert.match(attachmentPolicy, /COALESCE\(p\.is_disciplinary_committee, false\)/, 'Private letter attachment RLS must continue to exclude committee members');

// The same non-committee boundary must protect line reports and citizen reports.
// There are six organization-inspector predicates: read/update for both tables,
// including both USING and WITH CHECK clauses.
const inspectorPredicates = [...specialties.matchAll(/AND p\.is_organization_inspector/g)];
assert.equal(inspectorPredicates.length, 6, 'Expected all six organization-inspector policy predicates');
assert.equal((specialties.match(/AND COALESCE\(p\.is_disciplinary_committee, false\) = false/g) ?? []).length, 6, 'Every organization-inspector policy branch must exclude committee members');
assert.match(citizenWorkflow, /staff_read_citizen_violation_report_events[\s\S]*?public\.current_app_role\(\) = 'manager'[\s\S]*?p\.is_organization_inspector[\s\S]*?COALESCE\(p\.is_disciplinary_committee, false\) = false/, 'Citizen report event history must be restricted to management and non-committee organization inspectors');
assert.doesNotMatch(citizenWorkflow, /USING \(public\.current_app_role\(\) IN \('manager','expert'\)\)/, 'All experts must not receive citizen report event-history access');

console.log('Multi-identity role matrix regression checks passed.');
