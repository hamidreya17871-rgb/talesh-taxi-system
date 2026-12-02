import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.tsx');
const config = read('../src/lib/fleetConfig.ts');
const staffFunction = read('../supabase/functions/manage-staff/index.ts');
const migration = read('../supabase/migrations/20261201090000_admin_committee_access.sql');
const outgoing = read('../src/components/OutgoingLetterWorkflowActions.tsx');
const secretariat = read('../src/components/SecretariatPage.tsx');

assert.match(app, /profile\.role === 'admin'\s*\? roleItems\s*:/, 'admin navigation must include all role workspaces');
// Committee membership takes precedence over overlapping expert specialties until
// the organization explicitly approves dual operational/committee access.
assert.match(app, /profile\.is_disciplinary_committee === true \? 'disciplinary' : defaultPageForRole\(\)/, 'committee members must land in the committee workspace regardless of overlapping specialties');
assert.match(secretariat, /const isCommitteeOnly = profile\.role === 'expert' && Boolean\(profile\.is_disciplinary_committee\)/, 'committee members must not enter the secretariat workspace even with another specialty');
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

console.log('System-admin workspace authorization checks passed.');
