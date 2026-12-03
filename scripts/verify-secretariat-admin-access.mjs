import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [migration, actions, secretariat] = await Promise.all([
  readFile('supabase/migrations/20261203180000_secretariat_admin_access_and_attachment_cleanup.sql', 'utf8'),
  readFile('src/components/OutgoingLetterWorkflowActions.tsx', 'utf8'),
  readFile('src/components/SecretariatPage.tsx', 'utf8'),
]);

assert.ok(migration.includes("public.current_app_role() IN ('manager','admin')"), 'Admin must have Secretariat operational access');
assert.ok(migration.includes("p.role IN ('manager', 'expert', 'admin')"), 'System admin must be able to create Secretariat referrals');
assert.ok(migration.includes("AND (SELECT public.current_app_role()) IN ('manager','admin')"), 'Admin must be able to view Secretariat performance');
assert.ok(migration.includes('CREATE POLICY staff_delete_letter_files'), 'Unsigned letter uploads and failed receipts must be cleanable from Storage');
assert.ok(migration.includes("l.manager_signed_at IS NULL"), 'Signed letter attachments must remain protected from deletion');
assert.ok(migration.includes('p.is_secretariat_expert IS NOT TRUE'), 'Designated Secretariat experts must not be blocked merely for also serving on the committee');

assert.ok(actions.includes("profile.role === 'admin' || (profile.role === 'expert' && !(profile.is_disciplinary_committee && profile.is_secretariat_expert !== true))"), 'Active admins and Secretariat-eligible experts may perform expert review');
assert.ok(actions.includes("const canManagerSign = (profile.role === 'manager' || profile.role === 'admin')"), 'The organization manager or active system admin may sign outgoing letters');
assert.ok(actions.includes("const canDispatch = (profile.role === 'manager' || profile.role === 'admin')"), 'The organization manager or active system admin may dispatch signed letters');
assert.ok(secretariat.includes("showArchived && profile.role === 'manager'"), 'Permanent letter deletion must remain manager-only');
assert.ok(secretariat.includes("profile.role !== 'driver' && !isCommitteeOnly && !letter.manager_signed_at"), 'Committee-only staff must not receive upload controls');


assert.match(migration, /l\\.manager_signed_at IS NULL[\\s\\S]*COALESCE\\(l\\.status, ''\\) NOT IN/, 'Attachment metadata must be rejected after a letter is signed, dispatched or closed');
assert.match(migration, /DROP POLICY IF EXISTS staff_upload_archive_files ON storage\\.objects[\\s\\S]*COALESCE\\(\\(storage\\.foldername\\(name\\)\\)\\[1\\], ''\\) <> 'letters'[\\s\\S]*l\\.manager_signed_at IS NULL/, 'Direct Storage uploads must not bypass signed-letter immutability');

console.log('Secretariat admin access and legal-action separation checks passed.');
