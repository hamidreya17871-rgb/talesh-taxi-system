import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [app, registrations, registerApi, singleDriver, permit, archiveModal, archivePage] = await Promise.all([
  read('src/App.tsx'),
  read('src/components/RegistrationsPage.tsx'),
  read('supabase/functions/manage-staff/index.ts'),
  read('src/components/SingleDriverModal.tsx'),
  read('src/components/TaxiPermitPage.tsx'),
  read('src/components/ArchiveUploadModal.tsx'),
  read('src/components/ArchivePage.tsx'),
]);

assert.ok(app.includes("import SingleDriverModal from '@/components/SingleDriverModal';"));
assert.ok(app.includes("import ArchiveUploadModal from '@/components/ArchiveUploadModal';"));
assert.ok(app.includes("licenseSection === 'licenses'"), 'permit issuance must not block the renewal-documents tab');
assert.ok(app.includes('بارگذاری مدارک تمدید راننده'), 'staff must be able to upload renewal documents from the documents tab');
assert.ok(app.includes("setSingleDriverOpen(true)"), 'manager/admin driver creation must open the account-creation flow');
assert.ok(app.includes('<SingleDriverModal'), 'single-driver flow must be mounted in the workspace');

assert.ok(registerApi.includes('driver_id: driverId, name: fullName, phone, activation_code:'), 'single-driver API must return its linked driver id');
assert.ok(registerApi.includes('driver_id: profile.driver_id,'), 'pending registration API must expose the driver id');
assert.ok(registrations.includes('driver_id: string | null;'));
assert.ok(registrations.includes('بارگذاری مدارک'));
assert.ok(registrations.includes('canUploadDocuments'), 'secretariat specialists must have the upload action');
assert.ok(app.includes('canUploadDocuments='), 'workspace must pass the upload permission to registration review');
assert.ok(registrations.includes('<ArchiveUploadModal'), 'pending registrations must support adding driver documents');

assert.ok(singleDriver.includes('type="file"'));
assert.ok(singleDriver.includes("supabase.storage.from(ARCHIVE_BUCKET).upload"));
assert.ok(singleDriver.includes("supabase.from('archive_documents').insert"));
assert.ok(singleDriver.includes('driver_id: result.driver_id'));
assert.ok(singleDriver.includes('کد فعال‌سازی یک‌بارمصرف'));

assert.ok(permit.includes("import ArchiveUploadModal from '@/components/ArchiveUploadModal';"));
assert.ok(permit.includes('بارگذاری اسناد پرونده صدور پروانه'));
assert.ok(permit.includes('<ArchiveUploadModal'), 'permit case must expose supporting document upload');

assert.ok(archiveModal.includes('type="file"'));
assert.ok(archiveModal.includes('defaultDocumentType'));
assert.ok(archivePage.includes('افزودن مدرک'));
assert.ok(archivePage.includes('onSaved'));

console.log('Driver registration, pending-registration documents, permit supporting documents and archive upload invariants passed.');
