import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.tsx');
const config = read('../src/lib/fleetConfig.ts');
const staffFunction = read('../supabase/functions/manage-staff/index.ts');
const migration = read('../supabase/migrations/20261201090000_admin_committee_access.sql');
const outgoing = read('../src/components/OutgoingLetterWorkflowActions.tsx');
const secretariat = read('../src/components/SecretariatPage.tsx');
const missions = read('../src/components/InspectionMissionsPanel.tsx');
const missionMigration = read('../supabase/migrations/20261201210000_inspection_mission_workflow.sql');
const missionEvidenceMigration = read('../supabase/migrations/20261201250000_inspection_mission_evidence.sql');
const missionEvidenceHardening = read('../supabase/migrations/20261201270000_tighten_inspection_evidence_access.sql');

assert.match(app, /const items = roleItems\.filter\(item => !hasSpecialty \|\| specialistKeys\.has\(item\.key\)\);/, 'All authorized modules must remain reachable for managers and admins');
assert.match(app, /const items = roleItems\.filter\(item => !hasSpecialty \|\| specialistKeys\.has\(item\.key\)\);/, 'all authorized manager modules must remain reachable');
assert.match(app, /mobileNavKeysForRole\(profile\.role\)/, 'mobile navigation must remain compact without hiding modules from the main drawer');
assert.match(app, /profile\.is_disciplinary_committee && profile\.is_secretariat_expert !== true/, 'dual-specialty experts must not be forced into the committee landing page');
assert.match(secretariat, /const isCommitteeOnly = profile\.role === 'expert' && Boolean\(profile\.is_disciplinary_committee\) && profile\.is_secretariat_expert !== true/, 'committee-only experts must remain in the committee workspace');
assert.doesNotMatch(secretariat, /\{\(profile\.is_disciplinary_committee \|\| profile\.role === 'admin'\) && <DisciplinaryCommitteePanel/, 'secretariat must not embed the disciplinary committee panel');
assert.match(app, /<DisciplinaryManagerApprovalPanel profile=\{profile\} \/>/, 'admin must see manager approval inbox');
assert.match(app, /<DisciplinaryCommitteePanel profile=\{profile\} \/>/, 'admin must see committee inbox');
assert.match(outgoing, /profile\.role === 'expert' \|\| profile\.role === 'admin'/, 'admin must be offered expert letter review');
assert.match(migration, /CREATE OR REPLACE FUNCTION public\.guard_outgoing_letter_workflow[\s\S]*v_is_admin[\s\S]*v_role <> 'expert' AND NOT v_is_admin/, 'database trigger must authorize admin expert letter review');
assert.match(config, /key: 'settings',[^\n]*roles: \['admin', 'manager'\]/, 'admin must access system settings');
assert.match(staffFunction, /profile\.role === "admin" && \(allowedRoles\.includes\("manager"\) \|\| allowedRoles\.includes\("expert"\)\)/, 'admin must be authorized for manager/expert staff operations');
assert.match(migration, /CREATE POLICY disciplinary_committee_read_referred[\s\S]*public\.is_active_system_admin\(\)/, 'admin committee read access must be RLS controlled');
assert.match(migration, /CREATE POLICY disciplinary_committee_issue_verdict[\s\S]*public\.is_active_system_admin\(\)/, 'admin committee verdict must be RLS controlled');
assert.match(migration, /p\.role IN \('manager', 'expert', 'admin'\)/, 'active admin must be authorized to create letter referrals');
assert.match(migration, /p\.role IN \('manager', 'expert'\)[\s\S]*COALESCE\(p\.is_disciplinary_committee, false\) = false\s*\) THEN/, 'referral recipients must remain active manager/expert staff');

assert.equal((missionEvidenceMigration.match(/current_app_role\(\) IN \('manager','admin'\)/g) ?? []).length, 5, 'admin must have matching RLS and storage access to mission evidence');
assert.equal((missionEvidenceHardening.match(/current_app_role\\(\\) IN \\('manager','admin'\\)/g) ?? []).length, 5, 'evidence hardening must preserve manager/admin RLS and storage reads');
assert.equal((missionEvidenceHardening.match(/v_role IN \\('manager','admin'\\)/g) ?? []).length, 3, 'evidence hardening mission transitions must preserve admin manager authority');
console.log('System-admin workspace authorization checks passed.');

assert.match(missions, /const isManager = profile\.role === 'manager' \|\| profile\.role === 'admin'/, 'system admin must see inspection mission management controls');
assert.doesNotMatch(missionMigration, /current_app_role\(\) IS DISTINCT FROM 'manager'/, 'mission creation must not remain manager-only');
assert.match(missionMigration, /COALESCE\(public\.current_app_role\(\),''\) NOT IN \('manager','admin'\)/, 'mission creation RPC must authorize active system admins');
assert.match(missionMigration, /v_role IN \('manager','admin'\)/, 'mission transition RPC must authorize system admins');
