import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [archive, assignments] = await Promise.all([
  readFile('supabase/migrations/20261201170000_archive_restore_and_document_types.sql', 'utf8'),
  readFile('supabase/migrations/20261201160000_taxi_line_assignment_history.sql', 'utf8'),
]);

assert.match(archive, /FUNCTION public\.write_admin_record_audit\(\)[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = ''/);
assert.match(archive, /REVOKE ALL ON FUNCTION public\.write_admin_record_audit\(\) FROM PUBLIC, anon, authenticated/);
assert.match(archive, /REVOKE ALL ON FUNCTION public\.restore_archive_document\(uuid\) FROM PUBLIC, anon/);
assert.match(archive, /GRANT EXECUTE ON FUNCTION public\.restore_archive_document\(uuid\) TO authenticated/);

assert.match(assignments, /FUNCTION public\.assign_vehicle_to_taxi_line\([\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path TO ''/);
assert.match(assignments, /REVOKE ALL ON FUNCTION public\.assign_vehicle_to_taxi_line\(uuid, uuid, uuid, text\) FROM PUBLIC, anon/);
assert.match(assignments, /GRANT EXECUTE ON FUNCTION public\.assign_vehicle_to_taxi_line\(uuid, uuid, uuid, text\) TO authenticated/);

console.log('Archive and taxi-line privileged-function checks passed.');

const archiveMigration = await readFile('supabase/migrations/20261201170000_archive_restore_and_document_types.sql', 'utf8');
assert.match(archiveMigration, /archive_documents_category_check[\s\S]*ownership_transfer/);
assert.match(archiveMigration, /GRANT UPDATE \(archived_at, archived_by\) ON public\.archive_documents/);
assert.match(archiveMigration, /current_app_role\(\) IN \('manager','admin'\)/);
assert.match(archiveMigration, /OR category = 'committee'/);
assert.match(archiveMigration, /storage\.foldername\(name\)\)\[1\] = 'committee'/);
assert.match(archiveMigration, /v_role NOT IN \('manager','expert','admin'\)/);

assert.match(archiveMigration, /archive_documents_driver_category_consistency_check[\s\S]*ownership_transfer/);
assert.match(archiveMigration, /archive_documents_vehicle_category_consistency_check[\s\S]*ownership_transfer/);
assert.match(archiveMigration, /archive_documents_transfer_vehicle_required_check/);

assert.match(archiveMigration, /action IN \('uploaded','archived','restored','permanently_deleted'\)/);
