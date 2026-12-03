import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile('supabase/migrations/20261203170000_driver_specific_secretariat_letters.sql', 'utf8');
assert.ok(migration.includes('ADD COLUMN IF NOT EXISTS driver_id uuid'), 'Letters must support driver-specific delivery');
assert.ok(migration.includes('ADD COLUMN IF NOT EXISTS sent_at timestamptz'), 'Driver visibility requires a dispatch timestamp');
assert.ok(migration.includes('ADD COLUMN IF NOT EXISTS delivery_receipt_path text'), 'Delivery receipt storage path must exist');
assert.ok(migration.includes('letters_driver_id_fkey'), 'Driver-specific letters must retain referential integrity');
assert.ok(migration.includes('CREATE POLICY driver_select_own_issued_letters'), 'Drivers may read their own issued outgoing letters');
assert.ok(migration.includes('CREATE POLICY driver_select_own_issued_letter_attachments'), 'Drivers may read attachments only for their own issued letters');
assert.ok(migration.includes('CREATE POLICY driver_read_own_issued_letter_files'), 'Storage access must be limited to files attached to the driver\'s own issued letters');
assert.ok(migration.includes("manager_signed_at IS NOT NULL") && migration.includes("sent_at IS NOT NULL"), 'Unsigned or undispatched letters must never be visible to drivers');

console.log('Driver-specific Secretariat letter schema and access checks passed.');
