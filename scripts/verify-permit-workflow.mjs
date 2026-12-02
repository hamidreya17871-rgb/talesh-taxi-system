import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const permit = await readFile(new URL('../src/components/TaxiPermitPage.tsx', import.meta.url), 'utf8');
const letterhead = await readFile(new URL('../src/lib/letterhead.ts', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261130120000_official_taxi_permit_workflow.sql', import.meta.url), 'utf8');

assert.match(app, /import TaxiPermitPage from '@\/components\/TaxiPermitPage';/);
assert.match(permit, /const TEMPLATE_URL = '\/taxi-permit-template\.jpg';/, 'Permit preview and print must load the uploaded JPG template');
assert.match(permit, /className="permit-issue-label">تاریخ صدور/, 'Permit preview must visibly replace the identity-booklet label with issue date');
assert.match(permit, /class="issue-label">تاریخ صدور/, 'Printed permit must visibly replace the identity-booklet label with issue date');
assert.doesNotMatch(letterhead, /اسحاق قربانی/, 'Printed letter must not invent a manager identity when no signed profile name is supplied');
assert.match(app, /profile\.is_license_expert === true/);
assert.match(permit, /const canApprove = profile\.role === 'manager' \|\| profile\.role === 'admin'/, 'System admin approval controls must match the database manager-role mapping');
assert.match(permit, /fields\.slice\(9,14\)/, 'Permit preview must render exactly five vehicle values');
assert.match(permit, /values\.slice\(9,14\)/, 'Permit print must render exactly five vehicle values');
const vehicleSection = permit.split('مشخصات خودرو')[1]?.split('یادداشت داخلی')[0] ?? '';
const vehicleInputLabels = [...vehicleSection.matchAll(/نوع خودرو|ردیف خودرو|شماره پلاک|محل کاربری|محل مأموریت/g)];
assert.equal(vehicleInputLabels.length, 5, 'Vehicle details form must contain exactly five inputs');
assert.match(permit, /یادداشت داخلی[\s\S]*توضیحات داخلی/, 'Internal notes must be separated from the five vehicle details');
assert.match(permit, /\['تاریخ صدور', row\.issued_on/, 'The permit must display issue date instead of the identity-booklet number');
assert.match(permit, /محل کاربری/, 'Vehicle field label must match the approved permit template');
assert.match(permit, /if \(!templateAvailable\)/, 'Printing must stop if the official template is missing');
assert.match(permit, /const template = new Image\(\)[\s\S]*template\.onload = \(\) => \{ if \(active\) setTemplateAvailable\(true\); \}/, 'Official template availability must be detected before the preview modal renders');
assert.match(permit, /disabled=\{!templateAvailable \|\| \(row\.id !== 'sample-preview' && row\.permit_status !== 'approved'\)\}/, 'Official print must remain disabled for every non-approved real permit');
assert.match(permit, /row\.id !== 'sample-preview' && row\.permit_status !== 'approved'/, 'Print handler must reject unofficial permit printing even if invoked outside the button');
assert.match(permit, /function returnForCorrection\(row: Row\)/, 'Manager must be able to return a submitted permit for correction');
assert.match(permit, /rejection_reason: reason/, 'The correction reason must be persisted with the return decision');
assert.match(permit, /permit_status: String\(row\.permit_status \?\? 'legacy'\)/, 'Rows from the old database schema must be normalized as legacy records');
assert.match(permit, /if \(!canEditLegacy \|\| row\.permit_status !== 'legacy'\)/, 'Legacy editing must follow roles allowed by the existing database RLS');
assert.match(permit, /\}\)\.eq\('id', legacyEditing\.id\)\.select\('id'\)\.single\(\)/, 'Legacy update must target the selected row without requiring a missing permit_status column');
assert.match(permit, /<img class="template" src="\$\{new URL\(TEMPLATE_URL, window\.location\.origin\)\.toString\(\)\}"/, 'Print window must resolve the official template against the current app origin before printing');
assert.match(permit, /class="print-toolbar"[\s\S]*چاپ \/ ذخیره PDF/, 'Print preview must expose an explicit print and PDF action');
assert.match(permit, /onclick="window\.focus\(\);window\.print\(\)"/, 'Printing must start from a direct user click for mobile browser compatibility');
assert.match(permit, /class="print-help"[\s\S]*ذخیره به‌صورت PDF/, 'Mobile print preview must explain printer and PDF selection');
assert.doesNotMatch(permit, /setTimeout\(\(\)=>window\.print\(\)/, 'Do not rely on an automatic print call after page load');
assert.doesNotMatch(permit, /permit-preview-signatory|\$\{signatory\}/, 'Do not duplicate the signatory already printed on the background template');
assert.match(migration, /licenses_official_permit_number_uidx/, 'Official permit numbers must be unique');
assert.match(migration, /rejection_reason text/, 'Permit workflow must store the manager correction reason');
assert.match(migration, /workflow_history jsonb NOT NULL DEFAULT '\[\]'::jsonb/, 'Permit workflow must retain a durable history array');
assert.match(migration, /'action', 'returned_for_correction'[\s\S]*?'reason', NEW\.rejection_reason/, 'Manager correction decisions must remain in the durable history after resubmission');
assert.ok(migration.includes("'action', CASE WHEN NEW.replaces_license_id IS NOT NULL THEN 'replacement_approved' ELSE 'approved' END") && migration.includes("'actor_id', auth.uid()"), 'Manager approvals and replacement approvals must be retained in the durable history');
assert.match(permit, /function permitHistorySummary\(value: unknown\)/, 'Permit lists must display the recorded decision history');
assert.match(migration, /permit_status = 'rejected' AND status = 'نیازمند اصلاح'/, 'Manager return must be a guarded state transition');
assert.match(migration, /length\(NEW\.rejection_reason\) > 2000/, 'Correction reasons must have a bounded length');
assert.ok(migration.includes('void_reason text') && migration.includes('voided_by uuid') && migration.includes('voided_at timestamptz'), 'Voiding must retain reason, actor, and timestamp');
assert.ok(migration.includes("permit_status IN ('legacy','draft','submitted','approved','rejected','voided')"), 'The workflow must include a distinct voided state');
assert.ok(migration.includes("OLD.permit_status = 'approved'") && migration.includes("NEW.permit_status <> 'voided'") && migration.includes('NEW.voided_by := auth.uid()'), 'Only the manager may void an approved permit with a recorded actor');
assert.ok(migration.includes('validate_taxi_permit_replacement_insert') && migration.includes("old.permit_status = 'voided'") && migration.includes('old.driver_id = NEW.driver_id') && migration.includes('old.vehicle_id = NEW.vehicle_id'), 'A replacement must belong to the same driver and vehicle as a voided permit');
assert.ok(migration.includes('licenses_single_replacement_uidx'), 'Only one replacement may be linked to a voided permit');
assert.ok(permit.includes('async function voidPermit(row: Row)'), 'The manager must have a void action in the permit list');
assert.ok(permit.includes('function startReplacement(row: Row)'), 'The issuer must be able to start a replacement permit');
assert.ok(permit.includes('replaces_license_id: replacing?.id'), 'The replacement draft must retain a link to the voided permit');
assert.ok(permit.includes('onVoid={voidPermit}'), 'Approved permit list must expose the manager void action');
assert.ok(permit.includes('onReplace={startReplacement}'), 'Voided permit list must expose replacement issuance');
assert.match(migration, /rejected_by uuid REFERENCES public\.profiles\(user_id\)/, 'Manager correction decisions must snapshot the actor');
assert.match(migration, /NEW\.rejected_at := now\(\)/, 'Manager correction decisions must snapshot their timestamp');
assert.match(permit, /rejection_reason: null/, 'A corrected permit must clear the prior return reason before resubmission');
assert.match(permit, /permit_status: 'submitted', status: 'پیش‌نویس'/, 'A returned permit must restore the draft status before it is resubmitted');
assert.match(migration, /IF OLD\.permit_status = 'rejected' THEN[\s\S]*?NEW\.rejected_by := NULL;[\s\S]*?NEW\.rejected_at := NULL;/, 'The database trigger must clear reviewer-only decision metadata when an issuer edits a returned permit');
assert.match(migration, /to_jsonb\(NEW\) - ARRAY\['permit_status','status','submitted_at','rejection_reason','rejected_by','rejected_at','workflow_history'\][\s\S]*?to_jsonb\(OLD\) - ARRAY\['permit_status','status','submitted_at','rejection_reason','rejected_by','rejected_at','workflow_history'\]/, 'The issuer must be able to restore a returned record to draft without changing its other fields');
assert.doesNotMatch(migration, /NULLIF\(btrim\(identity_number\), ''\) IS NOT NULL/, 'Identity booklet number must not be required for new official permits');
assert.match(migration, /issued_by <> \(SELECT auth\.uid\(\)\)/, 'Permit issuer must not approve their own permit');
assert.match(migration, /OLD\.issued_by IS NOT DISTINCT FROM \(SELECT auth\.uid\(\)\)/, 'Permit approval must enforce separation of duties in the database');
assert.match(permit, /row\.issued_by === profile\.user_id/, 'Permit UI must disable self-approval');
for (const field of ['driver_first_name','driver_last_name','driver_national_code','father_name','birth_date','birth_place','vehicle_type','taxi_row_no','vehicle_plate','usage_type','mission_location']) {
  assert.ok(migration.includes(field), `Migration must persist and validate ${field}`);
}
assert.match(migration, /OLD\.status IS DISTINCT FROM 'در حال بررسی'/, 'Driver edits must be limited to pending legacy uploads');
assert.match(migration, /p\.is_disciplinary_committee = false/, 'Permit issuance must exclude committee-only accounts');
assert.match(migration, /p\.role = 'admin'[\s\S]*p\.approval_status = 'approved'/, 'Approved system administrator must be able to issue permits');
assert.match(migration, /v_role = 'expert' OR \(v_is_admin AND OLD\.permit_status IN \('draft','rejected'\)\)/, 'Admin permit draft edits must not intercept manager approval transitions');
assert.match(migration, /l\.deleted_at IS NULL/, 'Referral RPC must reject deleted letters');

const incomingReferralGuard = migration.indexOf("IF v_direction <> 'outgoing' THEN");
const incomingReferralStatus = migration.indexOf("UPDATE public.letters SET status = 'ارجاع شده'");
assert.ok(incomingReferralGuard >= 0 && incomingReferralStatus > incomingReferralGuard, 'Outgoing referrals must not overwrite the outgoing approval lifecycle');
assert.ok(migration.includes("NEW.status IN ('در انتظار تأیید مدیر', 'امضا شده')"), 'Outgoing letters must be blocked from manager approval while referrals are pending');
assert.ok(migration.includes("r.status = 'pending'"), 'Pending referral gate must check unresolved referral rows');

const adminMigration = await readFile(new URL('../supabase/migrations/20261201090000_admin_committee_access.sql', import.meta.url), 'utf8');
const staffApi = await readFile(new URL('../supabase/functions/manage-staff/index.ts', import.meta.url), 'utf8');
const fleetConfig = await readFile(new URL('../src/lib/fleetConfig.ts', import.meta.url), 'utf8');
const secretariat = await readFile(new URL('../src/components/SecretariatPage.tsx', import.meta.url), 'utf8');
const leave = await readFile(new URL('../src/components/LeavePage.tsx', import.meta.url), 'utf8');
const outgoing = await readFile(new URL('../src/components/OutgoingLetterWorkflowActions.tsx', import.meta.url), 'utf8');
const lineReports = await readFile(new URL('../src/components/LineInspectorReports.tsx', import.meta.url), 'utf8');

assert.match(app, /profile\.role === 'admin'\s*\?\s*roleItems/, 'System admin navigation must include every manager/expert workspace');
assert.match(app, /کارتابل جامع مدیرکل سامانه/, 'System admin must have a clearly named combined disciplinary workspace');
assert.match(app, /<DisciplinaryManagerApprovalPanel profile=\{profile\} \/>[\s\S]*?<DisciplinaryCommitteePanel profile=\{profile\} \/>/, 'System admin must see both manager and committee disciplinary work queues');
assert.match(app, /canImport=\{profile\.role === 'manager' \|\| profile\.role === 'admin'\}/, 'System admin must inherit manager registration import access');
assert.match(fleetConfig, /key: 'settings',[^\n]*roles: \['admin', 'manager'\]/, 'System admin must access backup/settings');
assert.match(permit, /const canIssue = profile\.role === 'admin'/, 'System admin must inherit expert permit issuance');
assert.match(leave, /const canReview = profile\.role === 'manager' \|\| profile\.role === 'admin' \|\| profile\.role === 'expert'/, 'System admin must inherit expert leave review');
assert.match(secretariat, /const isManager = profile\.role === 'manager' \|\| profile\.role === 'admin'/, 'System admin must inherit manager secretariat actions');
assert.match(outgoing, /profile\.role === 'expert' \|\| profile\.role === 'admin'/, 'System admin must inherit expert outgoing-letter review');
assert.match(lineReports, /profile\.role === 'manager' \|\| profile\.role === 'admin'/, 'System admin must handle reports routed to management');
assert.match(staffApi, /allowedRoles\.includes\("manager"\) \|\| allowedRoles\.includes\("expert"\)/, 'System admin must be accepted by manager and expert staff API guards');
assert.match(adminMigration, /is_active_system_admin/, 'Database policy must verify the active approved system-admin profile');
assert.match(adminMigration, /disciplinary_committee_read_referred/, 'System admin must be allowed to read referred committee cases');
assert.match(adminMigration, /disciplinary_committee_issue_verdict/, 'System admin must be allowed to record committee verdicts');
assert.match(adminMigration, /committee_decided_by = \(SELECT auth\.uid\(\)\)/, 'Committee verdict must preserve the real authenticated actor ID');


const renewal = await readFile(new URL('../src/components/PermitRenewalLetters.tsx', import.meta.url), 'utf8');
const renewalMigration = await readFile(new URL('../supabase/migrations/20261201120000_permit_renewal_letters.sql', import.meta.url), 'utf8');
const driverDashboard = await readFile(new URL('../src/components/DriverDashboard.tsx', import.meta.url), 'utf8');

const staffMessages = await readFile(new URL('../src/components/MessageComposeModal.tsx', import.meta.url), 'utf8');

assert.match(permit, /const canApprove = profile\.role === 'manager' \|\| profile\.role === 'admin'/, 'Organization manager and system admin may sign official permits according to the database role mapping');
assert.match(migration, /public\.current_app_role\(\) = 'manager'[\s\S]*?permit_status = 'approved'/, 'Database policy must reserve final permit approval for manager role');
assert.match(migration, /ELSIF v_role = 'manager' THEN[\s\S]*?p\.role = 'manager'/, 'Permit signature trigger must reject system admins and experts');
assert.match(renewalMigration, /CREATE TABLE IF NOT EXISTS public\.permit_renewal_letters/, 'Renewal letters must be stored separately from legacy documents');
assert.match(renewalMigration, /ALTER TABLE public\.permit_renewal_letters ENABLE ROW LEVEL SECURITY/, 'Renewal letter table must enforce RLS');
assert.match(renewalMigration, /public\.current_app_role\(\) = 'expert'/, 'Only assigned experts can create and review renewal letters');
assert.match(renewalMigration, /OLD\.status = 'pending_manager' AND v_role = 'manager'/, 'Only the organization manager can sign and dispatch renewal letters');
assert.match(renewalMigration, /NEW\.manager_signature_data_url := v_signature/, 'Manager signature must be snapshotted in the signed letter');
assert.match(renewalMigration, /NEW\.sent_at := now\(\)/, 'Manager signature must dispatch the letter to the driver');
assert.match(renewalMigration, /INSERT INTO public\.driver_messages \(sender_id, recipient_driver_id, body\)/, 'Signing must create an inbox notification for the addressed driver');
assert.match(renewalMigration, /manager_signed_name text/, 'The signing manager identity must be snapshotted for the official letterhead');
assert.match(renewalMigration, /driver_id = public\.current_driver_id\(\)/, 'Drivers must only read renewal letters addressed to themselves');
assert.match(renewal, /status: 'pending_manager'/, 'Expert review must submit a renewal letter to the manager');
assert.match(renewal, /update\(\{ status: 'sent' \}\)/, 'Manager signing must send the renewal letter');
assert.match(renewal, /letter\.manager_signature_data_url/, 'Drivers must be able to print the manager-signed letter');
assert.match(renewal, /printOfficialLetter\(/, 'Renewal letters must use the official municipal letterhead print renderer');
assert.match(driverDashboard, /<PermitRenewalLetters profile=\{profile\}/, 'Driver dashboard must display signed renewal letters');
assert.match(staffMessages, /recipient_driver_id/, 'Staff must retain the ability to send a message to a specific driver');


const announcements = await readFile(new URL('../src/components/AnnouncementBoard.tsx', import.meta.url), 'utf8');
const announcementsMigration = await readFile(new URL('../supabase/migrations/20261201130000_organization_announcements.sql', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const fleetConfigSource = await readFile(new URL('../src/lib/fleetConfig.ts', import.meta.url), 'utf8');

assert.match(renewal, /isDriver \? 'مشاهده و چاپ نامه امضاشده' : 'چاپ نسخه بایگانی سازمان'/, 'Staff must have a separate organization archive print action for the same signed renewal letter');
assert.match(announcementsMigration, /CREATE TABLE IF NOT EXISTS public\.organization_announcements/, 'Organization announcements must be stored in a dedicated table');
assert.match(announcementsMigration, /announcement_read_staff_or_published_driver/, 'Staff and drivers must have scoped announcement read access');
assert.match(announcementsMigration, /current_app_role\(\) IN \('manager','admin'\)/, 'Only manager and system admin may publish, delete or upload announcement files');
assert.match(announcementsMigration, /organization-announcements/, 'Announcement attachments must use a dedicated private storage bucket');
assert.match(announcementsMigration, /file_size_limit/, 'Announcement attachment size must be bounded');
assert.match(announcements, /status: 'published'/, 'The announcement form must publish immediately');
assert.match(announcements, /CATEGORIES = \['بخشنامه', 'مصوبه', 'لیست کرایه', 'اطلاعیه', 'سایر'\]/, 'Announcement categories must include circulars, resolutions and fare lists');
assert.match(announcements, /\.upload\(attachmentPath, file/, 'Staff must be able to attach a document to an announcement');
assert.match(announcements, /\.delete\(\)\.eq\('id', item\.id\)/, 'Managers must be able to delete published announcements');
assert.match(appSource, /<AnnouncementBoard profile=\{profile\} onNotify=\{showToast\} \/>/, 'Announcements must be accessible in the main inbox and driver view');
assert.match(fleetConfigSource, /label: 'پیام‌ها و اعلان‌ها'/, 'Navigation must expose messages and announcements');
console.log('Permit, renewal, organization announcements and archive printing regression checks passed.');

const citizenPanel = await readFile(new URL('../src/components/CitizenReportsPanel.tsx', import.meta.url), 'utf8');
const citizenWorkflow = await readFile(new URL('../supabase/migrations/20261201140000_citizen_report_audited_workflow.sql', import.meta.url), 'utf8');
assert.match(citizenPanel, /transition_citizen_violation_report/, 'Citizen report status changes must use the guarded database workflow');
assert.doesNotMatch(citizenPanel, /\.from\('citizen_violation_reports'\)\.update/, 'Citizen report UI must not update workflow rows directly');
assert.match(citizenPanel, /شرح اقدام \/ نتیجه بررسی/, 'Staff must provide a recorded reason for each citizen report transition');
assert.match(citizenWorkflow, /REVOKE UPDATE, DELETE ON public\.citizen_violation_reports FROM authenticated/, 'Direct citizen report updates must be revoked');
assert.match(citizenWorkflow, /citizen_violation_report_events/, 'Citizen report transitions must create an audit trail');
assert.match(citizenWorkflow, /v_role = 'manager'/, 'Final citizen report closure must be manager-only');
assert.ok(citizenWorkflow.includes("COALESCE(p.is_disciplinary_committee, false) = true"), 'Disciplinary committee-only experts must not process citizen reports');
assert.match(citizenWorkflow, /Invalid or unauthorized citizen report transition/, 'Invalid citizen report transitions must be rejected');
console.log('Citizen report workflow regression checks passed.');


const taxiLinesPage = await readFile(new URL('../src/components/TaxiLinesPage.tsx', import.meta.url), 'utf8');
const taxiLinesMigration = await readFile(new URL('../supabase/migrations/20261201150000_taxi_lines_and_stations.sql', import.meta.url), 'utf8');
const taxiFleetConfigSource = await readFile(new URL('../src/lib/fleetConfig.ts', import.meta.url), 'utf8');
const taxiAppSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(taxiLinesPage, /taxi_line_stations/, 'Taxi line screen must manage ordered stations');
assert.match(taxiLinesPage, /is_active/, 'Taxi lines and stations must support deactivation without deletion');
assert.doesNotMatch(taxiLinesPage, /\.from\('taxi_lines'\)\.delete|\.from\('taxi_line_stations'\)\.delete/, 'Route history must not be destructively deleted from the UI');
assert.ok(taxiLinesMigration.includes('is_disciplinary_committee'), 'Committee-only staff must not manage taxi lines or stations');
assert.ok(taxiLinesPage.includes('!profile.is_disciplinary_committee'), 'Committee-only staff must not see taxi line management controls');
assert.ok(taxiLinesPage.includes('(canManage || profile.role === \'driver\') && <TaxiLineAssignments'), 'Committee-only staff must not see driver/vehicle line assignment history');
assert.doesNotMatch(taxiLinesMigration, /GRANT INSERT, UPDATE, DELETE/, 'Taxi line tables must not grant destructive deletion');
assert.match(taxiFleetConfigSource, /key: 'lines', label: 'خطوط و ایستگاه‌ها'/, 'Taxi lines must be discoverable in role navigation');
assert.match(taxiAppSource, /page === 'lines'.*TaxiLinesPage/s, 'Taxi lines page must be integrated into the application router');
console.log('Taxi lines and stations regression checks passed.');

const taxiAssignments = await readFile(new URL('../src/components/TaxiLineAssignments.tsx', import.meta.url), 'utf8');
const taxiAssignmentMigration = await readFile(new URL('../supabase/migrations/20261201160000_taxi_line_assignment_history.sql', import.meta.url), 'utf8');
assert.match(taxiAssignments, /assign_vehicle_to_taxi_line/, 'Line assignment UI must use the guarded assignment RPC');
assert.match(taxiAssignments, /تاریخچه تخصیص‌ها/, 'Staff and drivers must be able to inspect assignment history');
assert.match(taxiAssignmentMigration, /taxi_line_assignments_one_active_driver_idx/, 'A driver may have only one current line assignment');
assert.match(taxiAssignmentMigration, /taxi_line_assignments_one_active_vehicle_idx/, 'A vehicle may have only one current line assignment');
assert.match(taxiAssignmentMigration, /driver_name_snapshot text NOT NULL[\s\S]*vehicle_plate_snapshot text NOT NULL[\s\S]*line_name_snapshot text NOT NULL/, 'Assignment history must preserve names, plates and route labels as snapshots');
assert.match(taxiAssignmentMigration, /valid_to = v_now/, 'Moving a driver or vehicle must close the previous history row');
assert.match(taxiAssignmentMigration, /ON DELETE RESTRICT/, 'Referenced driver, vehicle and line records must not erase assignment history');
assert.match(taxiAssignmentMigration, /GRANT EXECUTE ON FUNCTION public\.assign_vehicle_to_taxi_line/, 'Only the guarded RPC may create line assignments');
assert.ok(taxiAssignmentMigration.includes('v_vehicle_driver_id IS DISTINCT FROM p_driver_id'), 'Line assignment must reject a driver who is not currently linked to the selected vehicle');
assert.ok(taxiAssignmentMigration.includes('COALESCE(p.is_disciplinary_committee, false) = true'), 'Committee-only staff must not create line assignments');
assert.ok(taxiAssignments.includes('!profile.is_disciplinary_committee'), 'Committee-only staff must not see line assignment controls');
assert.ok(taxiAssignmentMigration.includes('The selected driver is already linked to another vehicle; resolve the ownership record first'), 'Line assignment must reject duplicate primary vehicle links');
assert.ok(taxiAssignmentMigration.includes('record the ownership transfer first'), 'Driver changes must go through the dedicated ownership transfer workflow');
assert.doesNotMatch(taxiAssignmentMigration, /UPDATE public\.vehicles\s+SET driver_id = NULL/, 'Line assignment must never silently detach a driver from another vehicle');
assert.ok(taxiAssignments.includes('driverMatchesVehicle') && taxiAssignments.includes('انتقال مالکیت / تغییر راننده خودرو'), 'The line assignment UI must guide staff to record ownership transfer before changing drivers');
assert.match(taxiAssignmentMigration, /driver_id = public\.current_driver_id\(\)/, 'Drivers must only read their own line assignment history');
assert.doesNotMatch(taxiAssignmentMigration, /GRANT INSERT, UPDATE, DELETE ON public\.taxi_line_assignments/, 'Direct assignment table writes must remain blocked');
console.log('Taxi line assignment history regression checks passed.');

const archivePageSource = await readFile(new URL('../src/components/ArchivePage.tsx', import.meta.url), 'utf8');
const archiveUploadSource = await readFile(new URL('../src/components/ArchiveUploadModal.tsx', import.meta.url), 'utf8');
const archiveTypeSource = await readFile(new URL('../src/lib/archive.ts', import.meta.url), 'utf8');
const archiveRestoreMigration = await readFile(new URL('../supabase/migrations/20261201170000_archive_restore_and_document_types.sql', import.meta.url), 'utf8');
assert.ok(archivePageSource.includes('restore_archive_document'), 'Archived documents must be restorable through a controlled database function');
assert.ok(archivePageSource.includes('بایگانی‌شده‌ها') && archivePageSource.includes('مدارک فعال'), 'Archive UI must expose active and archived views');
assert.ok(archivePageSource.includes('searchText'), 'Archive UI must support searching document titles and owners');
assert.ok(archiveUploadSource.includes('document_type: documentType'), 'Each uploaded document must store its classification');
assert.ok(archiveUploadSource.includes('image/webp'), 'Archive upload must accept WebP images');
assert.ok(archiveTypeSource.includes('ARCHIVE_DOCUMENT_TYPE_LABELS'), 'Archive document types must have Persian labels');
assert.ok(archiveRestoreMigration.includes("action IN ('uploaded','archived','restored')"), 'Archive audit log must distinguish restoration from upload');
assert.ok(archiveRestoreMigration.includes("ELSIF TG_OP = 'DELETE'"), 'Shared audit trigger must retain the permanent letter deletion branch');
assert.ok(archiveRestoreMigration.includes("v_action := 'permanently_deleted'"), 'Permanent letter deletion must retain its distinct audit action');
assert.ok(archiveRestoreMigration.includes('IF TG_OP = \'DELETE\' THEN\n    RETURN OLD;'), 'Shared audit trigger must return OLD for DELETE operations');
assert.ok(archiveRestoreMigration.includes('Committee-only staff may restore committee documents only'), 'Committee-only accounts must not restore other archive categories');
assert.ok(archiveRestoreMigration.includes('GRANT EXECUTE ON FUNCTION public.restore_archive_document'), 'Restoration must be performed through the guarded function');
console.log('Archive restoration and document classification regression checks passed.');

const ownershipTransferMigration = await readFile(new URL('../supabase/migrations/20261201180000_vehicle_ownership_transfer_history.sql', import.meta.url), 'utf8');
const ownershipTransferPanel = await readFile(new URL('../src/components/VehicleOwnershipTransferPanel.tsx', import.meta.url), 'utf8');
assert.ok(ownershipTransferMigration.includes('CREATE TABLE IF NOT EXISTS public.vehicle_ownership_transfers'), 'Vehicle ownership changes must be retained in a dedicated history table');
assert.ok(ownershipTransferMigration.includes('previous_driver_name_snapshot') && ownershipTransferMigration.includes('new_driver_name_snapshot'), 'Transfer history must preserve both outgoing and incoming driver names');
assert.ok(ownershipTransferMigration.includes('vehicle_plate_snapshot') && ownershipTransferMigration.includes('vehicle_model_snapshot'), 'Transfer history must preserve vehicle identity snapshots');
assert.ok(ownershipTransferMigration.includes('ON DELETE RESTRICT'), 'Vehicle and incoming driver history must not be erased by record deletion');
assert.ok(ownershipTransferMigration.includes('is_disciplinary_committee'), 'Committee-only staff must not access ownership transfer history');
assert.ok(ownershipTransferMigration.includes('The selected driver is already linked to another vehicle'), 'A transfer must not silently detach the incoming driver from another vehicle');
assert.ok(ownershipTransferMigration.includes('REVOKE ALL ON public.vehicle_ownership_transfers FROM PUBLIC, anon, authenticated'), 'Transfer history must not allow direct client writes');
assert.ok(ownershipTransferMigration.includes('record_vehicle_ownership_transfer'), 'Ownership changes must use a guarded RPC');
assert.ok(ownershipTransferMigration.includes('SET driver_id = p_new_driver_id'), 'A recorded transfer must update the current vehicle-driver link');
assert.ok(ownershipTransferPanel.includes('record_vehicle_ownership_transfer'), 'The transfer UI must call the guarded ownership transfer RPC');
assert.ok(ownershipTransferPanel.includes('تاریخچه انتقال مالکیت'), 'The archive must expose dated ownership history');
assert.ok(archiveUploadSource.includes('relatedDriverId'), 'Ownership transfer archive documents must optionally link the associated driver');
assert.ok(archivePageSource.includes('VehicleOwnershipTransferPanel'), 'Ownership transfer history must be integrated into the archive page');
console.log('Vehicle ownership transfer history regression checks passed.');

const unifiedDossierSource = await readFile(new URL('../src/components/UnifiedDriverDossier.tsx', import.meta.url), 'utf8');
assert.ok(unifiedDossierSource.includes(".from('drivers').select('*').eq('id', driverId)"), 'Unified dossier must load the selected driver record');
assert.ok(unifiedDossierSource.includes(".from('vehicles').select('*').eq('driver_id', driverId)"), 'Unified dossier must load vehicles linked to the selected driver');
assert.ok(unifiedDossierSource.includes(".from('licenses').select('*').eq('driver_id', driverId)"), 'Unified dossier must include linked licenses');
assert.ok(unifiedDossierSource.includes(".from('documents').select('*').eq('driver_id', driverId)"), 'Unified dossier must include linked supporting documents');
assert.ok(unifiedDossierSource.includes(".from('violations').select('*').eq('driver_id', driverId)"), 'Unified dossier must include linked violation records');
assert.ok(unifiedDossierSource.includes(".from('archive_documents').select('*, drivers(name), vehicles(plate, model)')") && unifiedDossierSource.includes('vehicle_id.in.('), 'Unified dossier must include archived documents linked to the driver and associated vehicles');
assert.ok(unifiedDossierSource.includes(".from('vehicle_ownership_transfers')"), 'Unified dossier must include ownership transfer history');
assert.ok(unifiedDossierSource.includes('taxi_row_no'), 'Vehicles in the dossier must be ordered by taxi row');
assert.ok(archivePageSource.includes('<UnifiedDriverDossier'), 'Unified dossier must be integrated into the organization archive');
console.log('Unified driver dossier regression checks passed.');

const vehicleDossierSource = await readFile(new URL('../src/components/VehicleDossier.tsx', import.meta.url), 'utf8');
assert.ok(vehicleDossierSource.includes("supabase.from('vehicles').select('*')"), 'Vehicle dossier must load registered vehicles');
assert.ok(vehicleDossierSource.includes('taxi_row_no'), 'Vehicle selector must expose taxi row numbers');
assert.ok(vehicleDossierSource.includes("supabase.from('drivers').select('*').eq('id', selected.driver_id)"), 'Vehicle dossier must include the current linked driver');
assert.ok(vehicleDossierSource.includes("supabase.from('taxi_line_assignments')"), 'Vehicle dossier must include line assignment history');
assert.ok(vehicleDossierSource.includes("supabase.from('vehicle_ownership_transfers')"), 'Vehicle dossier must include ownership transfer history');
assert.ok(vehicleDossierSource.includes("supabase.from('archive_documents')") && vehicleDossierSource.includes(".eq('vehicle_id', vehicleId)"), 'Vehicle dossier must include archived documents linked to the selected vehicle');
assert.ok(vehicleDossierSource.includes('insurance_expires') && vehicleDossierSource.includes('inspection_expires'), 'Vehicle dossier must display insurance and inspection expiry dates');
assert.ok(archivePageSource.includes('<VehicleDossier'), 'Vehicle dossier must be integrated into the organization archive');
console.log('Unified vehicle dossier regression checks passed.');

const assistantDriverMigration = await readFile(new URL('../supabase/migrations/20261201190000_vehicle_assistant_driver_history.sql', import.meta.url), 'utf8');
const assistantDriverPanel = await readFile(new URL('../src/components/VehicleAssistantDrivers.tsx', import.meta.url), 'utf8');
const vehicleDossierAssistant = await readFile(new URL('../src/components/VehicleDossier.tsx', import.meta.url), 'utf8');
const primaryDriverPanel = await readFile(new URL('../src/components/DriverAssistantCooperation.tsx', import.meta.url), 'utf8');
const driverDashboardAssistant = await readFile(new URL('../src/components/DriverDashboard.tsx', import.meta.url), 'utf8');
assert.ok(assistantDriverMigration.includes('CREATE TABLE IF NOT EXISTS public.vehicle_assistant_drivers'), 'Assistant drivers must have a dedicated history table');
assert.ok(assistantDriverMigration.includes('vehicle_assistant_drivers_one_active_vehicle_idx') && assistantDriverMigration.includes('vehicle_assistant_drivers_one_active_driver_idx'), 'An assistant driver and a vehicle may each have only one active assistant assignment');
assert.ok(assistantDriverMigration.includes('sync_assistant_driver_on_vehicle_transfer'), 'Ownership transfers must reconcile assistant-driver assignments');
assert.ok(assistantDriverMigration.includes("end_reason = 'تبدیل به راننده اصلی در انتقال مالکیت'"), 'An assistant who becomes primary driver must have their assistant assignment closed with an audit reason');
assert.ok(assistantDriverMigration.includes("a.vehicle_id <> NEW.vehicle_id") && assistantDriverMigration.includes('currently an assistant driver for another vehicle'), 'A driver cannot become primary while remaining an assistant driver for another vehicle');
assert.ok(assistantDriverMigration.includes('driver_name_snapshot text NOT NULL') && assistantDriverMigration.includes('vehicle_plate_snapshot text NOT NULL'), 'Assistant driver history must preserve identity snapshots');
assert.ok(assistantDriverMigration.includes('assign_vehicle_assistant_driver') && assistantDriverMigration.includes('end_vehicle_assistant_driver'), 'Assistant driver assignment and termination must use guarded RPCs');
assert.ok(assistantDriverMigration.includes('REVOKE ALL ON public.vehicle_assistant_drivers FROM PUBLIC, anon, authenticated'), 'Direct client writes to assistant driver history must remain blocked');
assert.ok(assistantDriverMigration.includes('is_disciplinary_committee'), 'Committee-only staff must not manage assistant drivers');
assert.ok(assistantDriverMigration.includes('public.current_driver_id() <> v_primary_driver_id'), 'Only the authenticated primary driver of the assigned vehicle may end cooperation as a driver');
assert.ok(assistantDriverMigration.includes('v_is_authorized_staff := COALESCE('), 'Assistant-driver termination authorization must fail closed when the role is null');
assert.ok(assistantDriverMigration.includes('end_reason text') && assistantDriverMigration.includes('end_reason = NULLIF(trim(p_end_reason)'), 'The reason for ending assistant-driver cooperation must be preserved');
assert.ok(assistantDriverMigration.includes('OR EXISTS (\n      SELECT 1 FROM public.vehicles v'), 'Primary drivers must be allowed to read assistant assignments for their own vehicle');
assert.ok(primaryDriverPanel.includes('end_vehicle_assistant_driver') && primaryDriverPanel.includes('اعلام پایان همکاری'), 'Primary driver dashboard must provide a cooperation termination action');
assert.ok(driverDashboardAssistant.includes('<DriverAssistantCooperation profile={profile} />'), 'Primary driver cooperation controls must appear on the driver dashboard');
assert.ok(assistantDriverPanel.includes('assign_vehicle_assistant_driver') && assistantDriverPanel.includes('end_vehicle_assistant_driver'), 'Assistant driver UI must use guarded RPCs');
assert.ok(vehicleDossierAssistant.includes('<VehicleAssistantDrivers'), 'Vehicle dossier must display and manage assistant drivers');
assert.ok(unifiedDossierSource.includes(".from('vehicle_assistant_drivers')"), 'Driver dossier must include assistant driver history');
console.log('Vehicle assistant driver history regression checks passed.');


const taxiLineCoverage = await readFile(new URL('../src/components/TaxiLinesPage.tsx', import.meta.url), 'utf8');
assert.ok(taxiLineCoverage.includes(".from('taxi_line_assignments').select('line_id,driver_id,vehicle_id,drivers(status),vehicles(status)').is('valid_to', null)"), 'Line coverage must count current active assignments only');
assert.ok(taxiLineCoverage.includes('رانندگان فعال تخصیص‌یافته') && taxiLineCoverage.includes('خودروهای فعال تخصیص‌یافته'), 'Route management must report active driver and vehicle counts');
assert.ok(taxiLineCoverage.includes("driver?.status === 'فعال'") && taxiLineCoverage.includes("vehicle?.status === 'فعال'"), 'Inactive drivers and vehicles must not inflate route coverage');
assert.ok(taxiLineCoverage.includes('کمبود تاکسی') && taxiLineCoverage.includes('ظرفیت هدف'), 'Route management must calculate and display taxi shortage against target capacity');
assert.ok(taxiLineCoverage.includes('assignmentError'), 'Failure to load assignment coverage must be disclosed rather than displaying misleading zero counts');
console.log('Taxi line capacity and active fleet shortage regression checks passed.');


const driverServiceMigration = await readFile(new URL('../supabase/migrations/20261201200000_driver_service_requests.sql', import.meta.url), 'utf8');
const driverServicePanel = await readFile(new URL('../src/components/DriverServiceRequests.tsx', import.meta.url), 'utf8');
const driverServiceDashboard = await readFile(new URL('../src/components/DriverDashboard.tsx', import.meta.url), 'utf8');
const driverServiceSecretariat = await readFile(new URL('../src/components/SecretariatPage.tsx', import.meta.url), 'utf8');
assert.ok(driverServiceMigration.includes('CREATE TABLE IF NOT EXISTS public.driver_service_requests'), 'Driver service requests must have a dedicated database table');
assert.ok(driverServiceMigration.includes('CREATE TABLE IF NOT EXISTS public.driver_service_request_events'), 'Driver service request status changes must be audited');
assert.ok(driverServiceMigration.includes('public.current_driver_id()') && driverServiceMigration.includes('Only an authenticated linked driver may submit'), 'Only a linked authenticated driver may create a request');
assert.ok(driverServiceMigration.includes('v_role = \'manager\''), 'Final approval or rejection of driver service requests must be manager-only');
assert.ok(driverServiceMigration.includes('REVOKE ALL ON public.driver_service_requests FROM PUBLIC, anon, authenticated'), 'Direct client writes to driver service requests must remain blocked');
assert.ok(driverServiceMigration.includes('COALESCE(p.is_disciplinary_committee,false) = true'), 'Committee-only experts must not process driver service requests');
assert.ok(driverServicePanel.includes('create_driver_service_request') && driverServicePanel.includes('transition_driver_service_request'), 'Driver and staff service request screens must use guarded RPCs');
assert.ok(driverServicePanel.includes('تعویض خودرو') && driverServicePanel.includes('نوبت مراجعه') && driverServicePanel.includes('خدمات رفاهی') && driverServicePanel.includes('گواهی'), 'Driver services must cover certificates, vehicle change, appointments and welfare');
assert.ok(driverServiceDashboard.includes('<DriverServiceRequests profile={profile} />'), 'Drivers must be able to submit and track requests from their dashboard');
assert.ok(driverServiceSecretariat.includes('<DriverServiceRequests profile={profile} />'), 'Staff must have an inbox for processing driver service requests');
console.log('Driver service request workflow regression checks passed.');


const inspectionMissionMigration = await readFile(new URL('../supabase/migrations/20261201210000_inspection_mission_workflow.sql', import.meta.url), 'utf8');
const inspectionMissionPanel = await readFile(new URL('../src/components/InspectionMissionsPanel.tsx', import.meta.url), 'utf8');
const inspectionPageSource = await readFile(new URL('../src/components/InspectionPage.tsx', import.meta.url), 'utf8');
assert.ok(inspectionMissionMigration.includes('CREATE TABLE IF NOT EXISTS public.inspection_missions'), 'Field inspection missions must have a dedicated table');
assert.ok(inspectionMissionMigration.includes('CREATE TABLE IF NOT EXISTS public.inspection_mission_events'), 'Inspection mission status changes must be audited');
assert.ok(inspectionMissionMigration.includes("public.current_app_role() IS DISTINCT FROM 'manager'"), 'Only the organization manager may assign inspection missions');
assert.ok(inspectionMissionMigration.includes("COALESCE(p.is_organization_inspector,false) = true") && inspectionMissionMigration.includes("COALESCE(p.is_disciplinary_committee,false) = false"), 'Missions may only be assigned to approved organization inspectors outside the disciplinary committee');
assert.ok(inspectionMissionMigration.includes('auth.uid() = v_inspector'), 'Only the assigned inspector or manager may update an inspection mission');
assert.ok(inspectionMissionMigration.includes("p_new_status = 'انجام شد'") && inspectionMissionMigration.includes('char_length(trim(p_note)) >= 10'), 'Mission completion must include a substantive field result');
assert.ok(inspectionMissionMigration.includes('REVOKE ALL ON public.inspection_missions FROM PUBLIC, anon, authenticated'), 'Direct client writes to inspection missions must remain blocked');
assert.ok(inspectionMissionPanel.includes('create_inspection_mission') && inspectionMissionPanel.includes('transition_inspection_mission'), 'Inspection mission UI must use guarded database functions');
assert.ok(inspectionMissionPanel.includes('تخصیص مأموریت') && inspectionMissionPanel.includes('شروع مأموریت') && inspectionMissionPanel.includes('ثبت نتیجه و اتمام'), 'Inspection mission UI must support assignment, start and completion');
assert.ok(inspectionPageSource.includes('<InspectionMissionsPanel profile={profile} />'), 'Inspection missions must be available in the inspection workspace');
console.log('Inspection mission assignment and audit regression checks passed.');


const citizenPortalMigration = await readFile(new URL('../supabase/migrations/20261201220000_citizen_portal_services.sql', import.meta.url), 'utf8');
const citizenPortalHtml = await readFile(new URL('../public/report.html', import.meta.url), 'utf8');
const citizenStaffPanel = await readFile(new URL('../src/components/CitizenReportsPanel.tsx', import.meta.url), 'utf8');
assert.ok(citizenPortalMigration.includes('tracking_code') && citizenPortalMigration.includes('lookup_citizen_report_status'), 'Citizens must receive a tracking code and retrieve their own report status');
assert.ok(citizenPortalMigration.includes('r.phone = trim(p_phone)'), 'Public report tracking must require both tracking code and registered phone');
assert.ok(citizenPortalMigration.includes('RETURNS TABLE(status text, created_at timestamptz, reviewed_at timestamptz)'), 'Public tracking must expose only non-sensitive status metadata');
assert.ok(citizenPortalMigration.includes('public.can_submit_citizen_violation_report(trim(p_phone))'), 'The public report RPC must preserve the existing phone-based rate limit');
assert.ok(citizenPortalMigration.includes('CREATE TABLE IF NOT EXISTS public.citizen_service_surveys'), 'The citizen portal must store survey responses');
assert.ok(citizenPortalMigration.includes('CREATE POLICY public_read_published_fare_lists') && citizenPortalMigration.includes("category = 'لیست کرایه' AND status = 'published'"), 'Anonymous visitors may read only published fare-list announcements');
assert.ok(citizenPortalHtml.includes('submit_citizen_violation_report') && citizenPortalHtml.includes('lookup_citizen_report_status'), 'The public portal must submit and track reports through guarded RPCs');
assert.ok(citizenPortalHtml.includes('citizen_service_surveys') && citizenPortalHtml.includes('organization_announcements'), 'The public portal must offer surveys and published fare lists');
assert.ok(citizenPortalHtml.includes('پیشنهاد شهروندی'), 'The public portal must accept citizen suggestions');
assert.ok(citizenStaffPanel.includes('tracking_code') && citizenStaffPanel.includes('کد پیگیری'), 'Staff must see the citizen tracking code when processing a report');
assert.ok(citizenStaffPanel.includes('citizen_service_surveys') && citizenStaffPanel.includes('میانگین') && citizenStaffPanel.includes('دیدگاه‌های شهروندان'), 'Staff must see survey averages and citizen feedback comments');
console.log('Citizen suggestions, tracking, surveys and public fare list regression checks passed.');


const operationsSummary = await readFile(new URL('../src/components/OrganizationOperationsSummary.tsx', import.meta.url), 'utf8');
const managementDashboard = await readFile(new URL('../src/components/Dashboard.tsx', import.meta.url), 'utf8');
const applicationRouter = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.ok(operationsSummary.includes(".from('citizen_violation_reports')") && operationsSummary.includes(".from('line_violation_reports')"), 'Manager KPIs must include citizen and inspection workloads');
assert.ok(operationsSummary.includes(".from('driver_service_requests')") && operationsSummary.includes(".from('inspection_missions')"), 'Manager KPIs must include driver service requests and active inspection missions');
assert.ok(operationsSummary.includes(".from('driver_appointments')") && operationsSummary.includes('pendingAppointments'), 'Manager KPIs must include appointments awaiting confirmation');
assert.ok(operationsSummary.includes('linesWithShortage') && operationsSummary.includes("vehicle?.status === 'فعال'"), 'Manager KPIs must include taxi line shortages based on active vehicles');
assert.ok(managementDashboard.includes('<OrganizationOperationsSummary />') && managementDashboard.includes('canViewOperations'), 'Operational KPIs must be shown only when explicitly authorized');
assert.ok(applicationRouter.includes("canViewOperations={profile.role === 'manager'}"), 'Only the organization manager should load the complete operational KPI summary');
console.log('Organization operational KPI dashboard regression checks passed.');


const defenseAppealMigration = await readFile(new URL('../supabase/migrations/20261201230000_driver_defense_and_appeal_workflow.sql', import.meta.url), 'utf8');
const driverDisciplinary = await readFile(new URL('../src/components/DriverDisciplinaryCases.tsx', import.meta.url), 'utf8');
const driverDashboardCases = await readFile(new URL('../src/components/DriverDashboard.tsx', import.meta.url), 'utf8');
const accusedAssignment = await readFile(new URL('../src/components/LineViolationDriverAssignmentPanel.tsx', import.meta.url), 'utf8');
const inspectionWorkspace = await readFile(new URL('../src/components/InspectionPage.tsx', import.meta.url), 'utf8');
assert.match(defenseAppealMigration, /assign_line_violation_accused_driver/, 'Accused driver identity must be explicitly assigned through a guarded RPC');
assert.match(defenseAppealMigration, /submit_line_violation_driver_defense/, 'Drivers must be able to submit a defense before committee verdict');
assert.match(defenseAppealMigration, /submit_line_violation_driver_appeal/, 'Drivers must be able to appeal after manager-final verdict');
assert.match(defenseAppealMigration, /review_line_violation_driver_appeal/, 'Committee must formally review driver appeals');
assert.match(defenseAppealMigration, /approve_line_violation_appeal_reconsideration/, 'Manager must approve reconsidered committee verdicts');
assert.match(driverDisciplinary, /submit_line_violation_driver_defense/, 'Driver dashboard must call the guarded defense RPC');
assert.match(driverDisciplinary, /submit_line_violation_driver_appeal/, 'Driver dashboard must call the guarded appeal RPC');
assert.match(driverDashboardCases, /<DriverDisciplinaryCases profile=\{profile\}/, 'Driver disciplinary case workspace must be integrated');
assert.match(accusedAssignment, /assign_line_violation_accused_driver/, 'Inspection staff must explicitly assign accused driver using the guarded RPC');
assert.match(inspectionWorkspace, /<LineViolationDriverAssignmentPanel profile=\{profile\}/, 'Inspection workspace must expose accused-driver assignment');
console.log('Driver defense, appeal and explicit accused-driver assignment regression checks passed.');

const committeePanelWithDefense = await readFile(new URL('../src/components/DisciplinaryCommitteePanel.tsx', import.meta.url), 'utf8');
const appealCommitteePanel = await readFile(new URL('../src/components/DriverAppealCommitteePanel.tsx', import.meta.url), 'utf8');
const appealManagerPanel = await readFile(new URL('../src/components/DriverAppealManagerApprovalPanel.tsx', import.meta.url), 'utf8');
const managerApprovalPanel = await readFile(new URL('../src/components/DisciplinaryManagerApprovalPanel.tsx', import.meta.url), 'utf8');
assert.match(committeePanelWithDefense, /driver_defense/, 'Committee must see the accused driver defense before issuing a verdict');
assert.match(committeePanelWithDefense, /DriverAppealCommitteePanel profile=\{profile\}/, 'Committee appeal review must be integrated into its workspace');
assert.match(appealCommitteePanel, /review_line_violation_driver_appeal/, 'Committee appeal review must use its guarded RPC');
assert.match(appealCommitteePanel, /record_line_violation_appeal_reconsideration/, 'Committee reconsideration must use its guarded RPC');
assert.match(appealManagerPanel, /approve_line_violation_appeal_reconsideration/, 'Manager approval of reconsidered verdict must use guarded RPC');
assert.match(managerApprovalPanel, /DriverAppealManagerApprovalPanel profile=\{profile\}/, 'Manager appeal approval must be integrated');
console.log('Committee defense display and appeal decision/manager approval regression checks passed.');

const appointmentMigration = await readFile(new URL('../supabase/migrations/20261201240000_driver_appointment_booking.sql', import.meta.url), 'utf8');
const appointmentComponent = await readFile(new URL('../src/components/DriverAppointmentBooking.tsx', import.meta.url), 'utf8');
const appointmentDriverDashboard = await readFile(new URL('../src/components/DriverDashboard.tsx', import.meta.url), 'utf8');
const appointmentSecretariatPage = await readFile(new URL('../src/components/SecretariatPage.tsx', import.meta.url), 'utf8');
assert.match(appointmentMigration, /book_driver_appointment/);
assert.match(appointmentMigration, /FOR UPDATE/);
assert.match(appointmentMigration, /driver_appointments_one_active_per_driver_uidx/);
assert.match(appointmentMigration, /Only organization management may decide appointments/);
assert.match(appointmentComponent, /book_driver_appointment/);
assert.match(appointmentComponent, /transition_driver_appointment/);
assert.match(appointmentDriverDashboard, /DriverAppointmentBooking/);
assert.match(appointmentSecretariatPage, /DriverAppointmentBooking/);
console.log('Driver appointment booking and capacity-locking regression checks passed.');


const inspectionEvidenceMigration = await readFile(new URL('../supabase/migrations/20261201250000_inspection_mission_evidence.sql', import.meta.url), 'utf8');
const inspectionMissionsPanel = await readFile(new URL('../src/components/InspectionMissionsPanel.tsx', import.meta.url), 'utf8');
assert.match(inspectionEvidenceMigration, /inspection_mission_evidence/);
assert.match(inspectionEvidenceMigration, /public = false/);
assert.match(inspectionEvidenceMigration, /inspection_mission_evidence_storage_read/);
assert.match(inspectionEvidenceMigration, /inspection_mission_evidence_storage_insert/);
assert.match(inspectionEvidenceMigration, /inspection_mission_evidence_storage_delete_orphan/);
assert.match(inspectionEvidenceMigration, /is_organization_inspector, false\) = true/);
assert.match(inspectionEvidenceMigration, /NOT EXISTS \([\s\S]*inspection_mission_evidence e/);
assert.match(inspectionEvidenceMigration, /m\.inspector_user_id = \(SELECT auth\.uid\(\)\)/);
assert.match(inspectionEvidenceMigration, /file_size <= 8388608/);
assert.match(inspectionEvidenceMigration, /file_size <= 41943040/);
assert.match(inspectionMissionsPanel, /inspection_mission_evidence/);
assert.match(inspectionMissionsPanel, /createSignedUrl/);
assert.match(inspectionMissionsPanel, /انتخاب عکس یا فیلم/);
assert.match(inspectionMissionsPanel, /MAX_EVIDENCE_FILES = 10/);
console.log('Inspection mission photo/video evidence and private storage regression checks passed.');


const staffActivityMigration = await readFile(new URL('../supabase/migrations/20261201260000_organization_staff_activity_report.sql', import.meta.url), 'utf8');
const staffActivityComponent = await readFile(new URL('../src/components/OrganizationStaffActivityReport.tsx', import.meta.url), 'utf8');
const staffActivityDashboard = await readFile(new URL('../src/components/Dashboard.tsx', import.meta.url), 'utf8');
assert.match(staffActivityMigration, /get_monthly_organization_staff_activity/);
assert.match(staffActivityMigration, /Only the organization manager may view staff activity reports/);
assert.match(staffActivityMigration, /letter_workflow_events/);
assert.match(staffActivityMigration, /inspection_mission_events/);
assert.match(staffActivityMigration, /line_violation_report_events/);
assert.match(staffActivityMigration, /citizen_violation_report_events/);
assert.match(staffActivityMigration, /driver_service_request_events/);
assert.match(staffActivityMigration, /driver_appointment_events/);
assert.match(staffActivityMigration, /line_violation_case_events/);
assert.match(staffActivityComponent, /get_monthly_organization_staff_activity/);
assert.match(staffActivityComponent, /خروجی CSV/);
assert.match(staffActivityComponent, /به‌تنهایی معیار کیفیت/);
assert.match(staffActivityDashboard, /canViewOperations && <OrganizationStaffActivityReport \/>/);
console.log('Manager-only organization staff activity report regression checks passed.');



const inspectionEvidenceHardening = await readFile(new URL('../supabase/migrations/20261201270000_tighten_inspection_evidence_access.sql', import.meta.url), 'utf8');
assert.match(inspectionEvidenceHardening, /p\.is_active = true/);
assert.match(inspectionEvidenceHardening, /p\.approval_status = 'approved'/);
assert.match(inspectionEvidenceHardening, /is_organization_inspector, false\) = true/);
assert.match(inspectionEvidenceHardening, /is_disciplinary_committee, false\) = false/);
assert.match(inspectionEvidenceHardening, /DROP POLICY IF EXISTS inspection_mission_evidence_storage_insert/);
assert.match(inspectionEvidenceHardening, /CREATE OR REPLACE FUNCTION public\.transition_inspection_mission/);
assert.match(inspectionEvidenceHardening, /auth\.uid\(\) = v_inspector AND v_is_active_inspector/);
console.log('Inspection evidence access hardening regression checks passed.');


const archiveUploadModal = await readFile(new URL('../src/components/ArchiveUploadModal.tsx', import.meta.url), 'utf8');
assert.match(archiveUploadModal, /capture="environment"/);
assert.match(archiveUploadModal, /تصویربرداری از مدرک با دوربین/);
assert.match(archiveUploadModal, /اتصال مستقیم اسکنر USB هنوز پشتیبانی نمی‌شود/);
assert.match(archiveUploadModal, /ARCHIVE_BUCKET/);
assert.match(inspectionMissionsPanel, /عکس‌برداری میدانی/);
assert.match(inspectionMissionsPanel, /capture="environment"/);
console.log('Mobile camera capture entry points regression checks passed.');


const appointmentAvailabilityMigration = await readFile(new URL('../supabase/migrations/20261201280000_authoritative_appointment_availability.sql', import.meta.url), 'utf8');
const appointmentBookingComponent = await readFile(new URL('../src/components/DriverAppointmentBooking.tsx', import.meta.url), 'utf8');
assert.match(appointmentAvailabilityMigration, /list_driver_appointment_slot_availability/);
assert.match(appointmentAvailabilityMigration, /count\(a\.id\) FILTER/);
assert.match(appointmentAvailabilityMigration, /is_disciplinary_committee, false\)/);
assert.match(appointmentBookingComponent, /rpc\('list_driver_appointment_slot_availability'\)/);
assert.match(appointmentBookingComponent, /Number\(slot\.reserved_count/);
assert.doesNotMatch(appointmentBookingComponent, /appointments\.filter\(a=>a\.slot_id===slot\.id/);
console.log('Authoritative appointment capacity availability regression checks passed.');


const approvedDriverBookingMigration = await readFile(new URL('../supabase/migrations/20261201290000_require_approved_driver_for_booking.sql', import.meta.url), 'utf8');
assert.match(approvedDriverBookingMigration, /p\.role = 'driver'/);
assert.match(approvedDriverBookingMigration, /p\.is_active = true/);
assert.match(approvedDriverBookingMigration, /p\.approval_status = 'approved'/);
assert.match(approvedDriverBookingMigration, /FOR UPDATE/);
assert.match(approvedDriverBookingMigration, /You already have an active appointment request/);
console.log('Approved-driver appointment booking authorization regression checks passed.');


const driverServiceAccessHardening = await readFile(new URL('../supabase/migrations/20261201300000_tighten_driver_service_staff_access.sql', import.meta.url), 'utf8');
assert.match(driverServiceAccessHardening, /staff_read_driver_service_requests/);
assert.match(driverServiceAccessHardening, /staff_read_driver_service_request_events/);
assert.match(driverServiceAccessHardening, /p\.is_active = true/);
assert.match(driverServiceAccessHardening, /p\.approval_status = 'approved'/);
assert.match(driverServiceAccessHardening, /is_disciplinary_committee,false\) = false/);
assert.match(driverServiceAccessHardening, /v_is_authorized_expert/);
assert.match(driverServiceAccessHardening, /p_new_status IN \('تأیید شد','رد شد'\)[\s\S]*?v_role = 'manager'/);
assert.match(driverServiceAccessHardening, /FOR UPDATE/);
console.log('Driver service request active-staff authorization hardening regression checks passed.');

assert.match(permit, /right:18\.5%;top:33%;width:15\.2%/);
assert.match(permit, /top:33%;width:15\.2%;display:grid;grid-template-columns:1fr;gap:\.4mm/);
assert.match(permit, /\.vehicle\{top:67\.4%;gap:\.4mm\}/);
assert.match(permit, /top:33%;width:15\.2%;display:grid;gap:\.2%;height:27\.5%/);
assert.match(permit, /\.permit-preview-values\.vehicle\{top:67\.4%;height:16\.4%/);
console.log('Official permit field positions are pinned to the supplied template coordinates.');
assert.match(permit, /\['تاریخ صدور', row\.issued_on \? formatPersianDate/);
assert.match(permit, /row\.issued_on \? formatPersianDate\(String\(row\.issued_on\)\) : ''/);
assert.doesNotMatch(permit, /\['شماره شناسنامه', row\.identity_number\]/);
console.log('Official permit displays issue date in place of identity-card number.');

