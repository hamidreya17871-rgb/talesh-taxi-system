import { useEffect, useState } from 'react';
import Dashboard from '@/components/Dashboard';
import EntertainmentPage from '@/components/EntertainmentPage';
import NewsPage from '@/components/NewsPage';
import InspectionPage from '@/components/InspectionPage';
import DisciplinaryCommitteePanel from '@/components/DisciplinaryCommitteePanel';
import DisciplinaryManagerApprovalPanel from '@/components/DisciplinaryManagerApprovalPanel';
import DriverDashboard from '@/components/DriverDashboard';
import DriverLicensesPage from '@/components/DriverLicensesPage';
import DriverRenewalDocuments from '@/components/DriverRenewalDocuments';
import TaxiPermitPage from '@/components/TaxiPermitPage';
import DriverViolationsPage from '@/components/DriverViolationsPage';
import ObjectionReviewModal from '@/components/ObjectionReviewModal';
import LoginPage from '@/components/LoginPage';
import MobileNav from '@/components/MobileNav';
import MobileDrawer from '@/components/MobileDrawer';
import QuickMenuDrawer from '@/components/QuickMenuDrawer';
import TaxiLinesPage from '@/components/TaxiLinesPage';
import CitizenPortal from '@/components/CitizenPortal';
import RecordFormModal from '@/components/RecordFormModal';
import RecordsPage from '@/components/RecordsPage';
import RegistrationsPage from '@/components/RegistrationsPage';
import SingleDriverModal from '@/components/SingleDriverModal';
import ArchiveUploadModal from '@/components/ArchiveUploadModal';
import LeavePage from '@/components/LeavePage';
import SecretariatPage from '@/components/SecretariatPage';
import NotificationsPage from '@/components/NotificationsPage';
import CorrespondencePage from '@/components/CorrespondencePage';
import ArchivePage from '@/components/ArchivePage';
import UsersPage from '@/components/UsersPage';
import SystemActivityAuditPage from '@/components/SystemActivityAuditPage';
import SettingsPage from '@/components/SettingsPage';
import ProfilePage from '@/components/ProfilePage';
import Sidebar from '@/components/Sidebar';
import Toast from '@/components/Toast';
import TopBar from '@/components/TopBar';
import { useFleetData } from '@/hooks/useFleetData';
import { useSession } from '@/hooks/useSession';
import { useToast } from '@/hooks/useToast';
import {
  ENTITY_KEYS,
  defaultPageForRole,
  navItemsForRole,
  navItems,
  type EntityKey,
  type FleetRecord,
  type PageKey,
  type RecordPayload,
} from '@/lib/fleetConfig';
import { buildBackup, buildCsv, downloadFile, parseBackup } from '@/lib/fileExport';
import { todayIso } from '@/lib/format';
import { LICENSE_APPROVED_STATUS } from '@/lib/reviews';
import { LICENSE_PENDING_STATUS } from '@/lib/driverLicenses';
import type { Profile } from '@/lib/staff';
import { isSupabaseConfigured } from '@/lib/supabase';
import { uploadDriverPhoto } from '@/lib/driverPhotos';

const GENERIC_ERROR = 'عملیات انجام نشد. لطفاً دوباره تلاش کنید.';

type EditorState = { entity: EntityKey; record: FleetRecord | null };

// Keep public QR entry completely separate from staff authentication.
export default function App() {
  if (new URLSearchParams(window.location.search).get('citizens') === '1') return <CitizenPortalRoute />;
  if (new URLSearchParams(window.location.search).get('report') === '1') {
    return <PublicReportRedirect />;
  }
  return <AuthenticatedApp />;
}

function CitizenPortalRoute() {
  const { status, profile } = useSession();
  if (status === 'loading') return <p className="py-24 text-center text-ink-600">در حال بررسی دسترسی…</p>;
  if (status !== 'signed-out' && status !== 'ready') {
    return <p dir="rtl" className="py-24 text-center text-ink-600">بررسی دسترسی به بخش شهروندان ممکن نشد. لطفاً به صفحه اصلی بازگردید و دوباره تلاش کنید.</p>;
  }
  if (status === 'ready' && profile?.role === 'driver') {
    return (
      <main dir="rtl" className="grid min-h-screen place-items-center bg-ink-100 p-5">
        <section className="panel max-w-md text-center">
          <h1 className="mb-3 font-bold">دسترسی به بخش شهروندان مجاز نیست</h1>
          <p className="mb-4 text-sm leading-7 text-ink-600">این بخش برای استفاده شهروندان در نظر گرفته شده و حساب راننده اجازه ثبت امتیاز یا نظر درباره رانندگان را ندارد.</p>
          <a className="btn" href="/">بازگشت به پنل راننده</a>
        </section>
      </main>
    );
  }
  return <CitizenPortal />;
}

function AuthenticatedApp() {
  const { status: sessionStatus, profile, signOut } = useSession();

  if (!isSupabaseConfigured) {
    return (
      <div className="grid min-h-screen place-items-center p-5" dir="rtl">
        <section className="panel w-full max-w-lg text-center">
          <h1 className="mb-3 text-lg font-bold">سامانه تاکسیرانی تالش</h1>
          <p className="mb-3 font-semibold text-error-500">تنظیمات اتصال به پایگاه داده کامل نیست</p>
          <p className="mb-4 text-sm leading-7 text-ink-600">
            نسخه وب ساخته شده، اما متغیرهای عمومی اتصال Supabase در تنظیمات انتشار ثبت نشده‌اند.
            مدیر فنی باید VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY را در تنظیمات محیط انتشار وارد و دوباره Build کند.
          </p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>بررسی دوباره</button>
        </section>
      </div>
    );
  }

  if (sessionStatus === 'loading') {
    return <p className="py-24 text-center text-ink-600">در حال بارگذاری…</p>;
  }
  if (sessionStatus === 'signed-out') return <LoginPage />;
  if (sessionStatus === 'pending') {
    return (
      <AccountMessage
        title="ثبت‌نام شما دریافت شد"
        detail="اطلاعات شما در انتظار بررسی و تأیید مدیر یا کارشناس است. پس از تأیید می‌توانید وارد سامانه شوید."
        onSignOut={() => void signOut()}
      />
    );
  }
  if (sessionStatus === 'rejected') {
    return (
      <AccountMessage
        title="درخواست دسترسی تأیید نشده است"
        detail="درخواست حساب شما رد شده است. برای بررسی علت و پیگیری، با مدیر سازمان تماس بگیرید."
        onSignOut={() => void signOut()}
      />
    );
  }
  if (sessionStatus === 'inactive') {
    return (
      <AccountMessage
        title="حساب کاربری فعال نیست"
        detail="حساب شما غیرفعال است یا هنوز به سامانه متصل نشده است. با مدیر سازمان تماس بگیرید."
        onSignOut={() => void signOut()}
      />
    );
  }
  if (sessionStatus === 'error' || !profile) {
    return (
      <AccountMessage
        title="اطلاعات دریافت نشد"
        detail="اتصال به سرور برقرار نشد. لطفاً دوباره تلاش کنید."
        onSignOut={() => void signOut()}
      />
    );
  }
  return <Workspace profile={profile} onSignOut={() => void signOut()} />;
}

function AccountMessage({ title, detail, onSignOut }: { title: string; detail: string; onSignOut: () => void }) {
  return (
    <div className="grid min-h-screen place-items-center p-[18px]">
      <div className="panel w-full max-w-md text-center">
        <p className="mb-4 font-bold">{title}</p>
        <p className="mb-5 text-ink-600">{detail}</p>
        <div className="flex justify-center gap-2">
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            تلاش دوباره
          </button>
          <button type="button" className="btn btn-secondary" onClick={onSignOut}>
            خروج از حساب
          </button>
        </div>
      </div>
    </div>
  );
}

function Workspace({ profile, onSignOut }: { profile: Profile; onSignOut: () => void }) {
  const [page, setPage] = useState<PageKey>(() => defaultPageForRole());
  const [signatureInboxRequest, setSignatureInboxRequest] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [licenseSection, setLicenseSection] = useState<'licenses' | 'documents' | 'review'>('licenses');
  const [renewalUploadDriverId, setRenewalUploadDriverId] = useState('');
  const [renewalUploadOpen, setRenewalUploadOpen] = useState(false);
  const [ownerSection, setOwnerSection] = useState<'owners' | 'vehicles' | 'registrations'>('owners');
  const [singleDriverOpen, setSingleDriverOpen] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [objectionReview, setObjectionReview] = useState<FleetRecord | null>(null);
  const { data, status, reload, saveRecord, removeRecord, restoreBackup } = useFleetData();
  const { toast, showToast } = useToast();

  const roleItems = [
    ...navItemsForRole(profile.role),
    ...(profile.role === 'expert' && profile.is_administrative_affairs ? [navItems.find(item => item.key === 'vehicles')!] : []),
    ...(profile.role === 'expert' && (
      !profile.is_disciplinary_committee ||
      profile.is_secretariat_expert ||
      profile.is_organization_inspector ||
      profile.is_license_expert ||
      profile.is_line_station_expert
    )
      ? [{
          ...navItems.find(item => item.key === 'drivers')!,
          key: 'requests' as PageKey,
          label: 'بررسی ثبت‌نام‌های جدید',
        }]
      : []),
  ].filter(item =>
    (item.key !== 'inspection' || profile.role !== 'expert' || profile.is_organization_inspector === true) &&
    (item.key !== 'disciplinary' || profile.role === 'admin' || profile.role === 'manager' || profile.is_disciplinary_committee === true)
  );
  const hasSpecialty = profile.role === 'expert' && (
    profile.is_organization_inspector ||
    profile.is_license_expert ||
    profile.is_secretariat_expert ||
    profile.is_line_station_expert ||
    profile.is_administrative_affairs ||
    profile.is_archivist ||
    profile.is_legal_expert
  );
  const specialistKeys = new Set<PageKey>([
    'dashboard', 'entertainment', 'profile',
    ...((profile.is_disciplinary_committee || profile.is_organization_inspector || profile.is_license_expert || profile.is_secretariat_expert || profile.is_line_station_expert)
      ? ['leave' as PageKey, 'messages' as PageKey, 'correspondence' as PageKey, 'requests' as PageKey]
      : []),
    ...(profile.is_organization_inspector ? ['inspection' as PageKey] : []),
    ...(profile.is_license_expert ? ['licenses' as PageKey] : []),
    ...(profile.is_secretariat_expert ? ['secretariat' as PageKey, 'archive' as PageKey] : []),
    ...(profile.is_line_station_expert ? ['lines' as PageKey] : []),
    ...(profile.is_disciplinary_committee ? ['disciplinary' as PageKey] : []),
    ...(profile.is_administrative_affairs ? ['drivers' as PageKey, 'vehicles' as PageKey, 'leave' as PageKey] : []),
    ...(profile.is_archivist ? ['archive' as PageKey] : []),
    ...(profile.is_legal_expert ? ['secretariat' as PageKey] : []),
  ]);
  // Keep the primary navigation focused on the five sections requested by the organization.
  // Existing role and specialty permissions still determine which of these sections are available.
  const primaryNavigationKeys = new Set<PageKey>([
    'dashboard',
    'requests',
    'audit',
    'lines',
    'profile',
    'drivers',
    'vehicles',
    'licenses',
    'inspection',
    'disciplinary',
    'leave',
    'secretariat',
    'archive',
    'messages',
    'correspondence',
  ]);
  const items = profile.role === 'admin' ? roleItems : roleItems.filter(item =>
    primaryNavigationKeys.has(item.key) &&
    (!hasSpecialty || specialistKeys.has(item.key))
  );
  const mobileKeys: PageKey[] = items.map(item => item.key);
  const pageLabel = page === 'news' ? 'اخبار' : page === 'correspondence' && profile.role !== 'driver' ? 'دبیرخانه' : navItems.find(item => item.key === page)?.label ?? '';
  const readOnly = profile.role === 'driver';

  async function handleSave(entity: EntityKey, id: string | null, payload: RecordPayload, photoFile?: File | null): Promise<boolean> {
    try {
      const saved = await saveRecord(entity, id, payload);
      if (entity === 'drivers' && photoFile) await uploadDriverPhoto(saved.id, photoFile);
      showToast('اطلاعات با موفقیت ذخیره شد');
      setEditor(null);
      return true;
    } catch {
      showToast(GENERIC_ERROR, 'error');
      return false;
    }
  }

  async function handleDelete(entity: EntityKey, record: FleetRecord) {
    if (!window.confirm('این مورد حذف شود؟')) return;
    try {
      await removeRecord(entity, record.id);
      showToast('مورد حذف شد');
    } catch {
      showToast(GENERIC_ERROR, 'error');
    }
  }

  async function handleReview(entity: EntityKey, record: FleetRecord) {
    if (entity === 'violations') {
      setObjectionReview(record);
      return;
    }
    try {
      await saveRecord(entity, record.id, { status: LICENSE_APPROVED_STATUS });
      showToast('پروانه تأیید شد');
    } catch {
      showToast(GENERIC_ERROR, 'error');
    }
  }

  async function handleObjectionDecision(decision: string): Promise<boolean> {
    if (!objectionReview) return false;
    try {
      await saveRecord('violations', objectionReview.id, { objection_decision: decision });
      showToast('نتیجه اعتراض ثبت شد');
      setObjectionReview(null);
      return true;
    } catch {
      showToast(GENERIC_ERROR, 'error');
      return false;
    }
  }

  function handleExport(entity: EntityKey) {
    downloadFile(buildCsv(entity, data[entity]), `${entity}-talesh.csv`, 'text/csv;charset=utf-8');
  }

  function handleBackup() {
    downloadFile(buildBackup(data), `talesh-taxi-backup-${todayIso()}.json`, 'application/json');
    showToast('نسخه پشتیبان آماده شد');
  }

  async function handleRestore(file: File) {
    let backup;
    try {
      backup = parseBackup(await file.text());
    } catch {
      showToast('فایل پشتیبان معتبر نیست', 'error');
      return;
    }
    if (Object.keys(backup).length === 0) {
      showToast('فایل پشتیبان معتبر نیست', 'error');
      return;
    }
    if (!window.confirm('فقط ردیف‌های جدید از فایل به سامانه اضافه می‌شوند؛ ردیف‌های فعلی نه بازنویسی و نه حذف خواهند شد. ادامه می‌دهید؟')) return;
    try {
      await restoreBackup(backup);
      showToast('بازیابی انجام شد');
    } catch {
      showToast(GENERIC_ERROR, 'error');
    }
  }

  function renderPage() {
    if (status === 'loading') {
      return <p className="py-24 text-center text-ink-600">در حال بارگذاری اطلاعات…</p>;
    }
    if (status === 'error') {
      return (
        <div className="panel mx-auto max-w-md text-center">
          <p className="mb-4 font-bold">اطلاعات دریافت نشد</p>
          <p className="mb-5 text-ink-600">اتصال به سرور برقرار نشد. لطفاً دوباره تلاش کنید.</p>
          <button type="button" className="btn" onClick={() => void reload()}>
            تلاش دوباره
          </button>
        </div>
      );
    }
    if (page === 'entertainment') return <EntertainmentPage canManage={profile.role === 'admin'} />;
    if (page === 'lines') return <TaxiLinesPage profile={profile} />;
    if (page === 'news') return <NewsPage />;
    if (page === 'dashboard') {
      return profile.role === 'driver' ? (
        <DriverDashboard data={data} profile={profile} onNavigate={setPage} />
      ) : (
        <Dashboard data={data} profile={profile} isManager={profile.role === 'manager' || profile.role === 'admin'} canManageNews={profile.role === 'admin'} canInspect={profile.role === 'manager' || profile.role === 'admin' || profile.is_organization_inspector === true} onNavigate={setPage} />
      );
    }
    if (page === 'disciplinary') {
      if (profile.role === 'admin') {
        return (
          <section className="flex flex-col gap-5">
            <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900">
              مدیر کل سامانه به تمام مراحل پرونده‌های تخلف دسترسی مدیریتی دارد؛ همه اقدامات با حساب کاربری شما در سوابق پرونده ثبت می‌شود.
            </div>
            <DisciplinaryManagerApprovalPanel profile={profile} />
            <DisciplinaryCommitteePanel profile={profile} />
          </section>
        );
      }
      if (profile.is_disciplinary_committee) {
        return <DisciplinaryCommitteePanel profile={profile} />;
      }
      if (profile.role === 'manager') {
        return (
          <section className="flex flex-col gap-5">
            <DisciplinaryCommitteePanel profile={profile} />
            <DisciplinaryManagerApprovalPanel profile={profile} />
          </section>
        );
      }
      return <p className="panel text-sm text-ink-600">دسترسی به کارتابل کمیته انضباطی برای حساب شما تعریف نشده است.</p>;
    }
    if (page === 'inspection') {
      if (profile.role === 'admin' || profile.role === 'manager' || profile.is_organization_inspector) {
        return <InspectionPage profile={profile} />;
      }
      return <p className="panel text-sm text-ink-600">دسترسی به این بخش برای حساب شما تعریف نشده است.</p>;
    }

    if ((page === 'drivers' || page === 'vehicles' || page === 'requests') && profile.role !== 'driver') {
      const activeSection = page === 'vehicles' ? 'vehicles' : page === 'requests' ? 'registrations' : ownerSection;
      return (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">رانندگان</h2>
              <p className="mt-1 text-sm text-ink-600">مدیریت رانندگان، خودروها و درخواست‌های ثبت‌نام در یک بخش</p>
            </div>
            <div className="inline-flex flex-wrap rounded-xl border border-ink-200 bg-white p-1">
              <button type="button" onClick={() => { setOwnerSection('owners'); setPage('drivers'); }} className={`rounded-lg px-3 py-2 text-sm ${activeSection === 'owners' ? 'bg-brand-700 font-bold text-white' : 'text-ink-600'}`}>رانندگان</button>
              <button type="button" onClick={() => { setOwnerSection('vehicles'); setPage('drivers'); }} className={`rounded-lg px-3 py-2 text-sm ${activeSection === 'vehicles' ? 'bg-brand-700 font-bold text-white' : 'text-ink-600'}`}>خودروها</button>
              <button type="button" onClick={() => { setOwnerSection('registrations'); setPage('drivers'); }} className={`rounded-lg px-3 py-2 text-sm ${activeSection === 'registrations' ? 'bg-brand-700 font-bold text-white' : 'text-ink-600'}`}>ثبت‌نام‌های جدید</button>
            </div>
          </div>
          {activeSection === 'registrations' ? (
            <RegistrationsPage onNotify={showToast} canImport={profile.role === 'manager' || profile.role === 'admin'} canUploadDocuments={profile.role === 'manager' || profile.role === 'admin' || (profile.role === 'expert' && profile.is_secretariat_expert === true)} />
          ) : (
            <RecordsPage
              key={activeSection}
              entity={activeSection === 'owners' ? 'drivers' : 'vehicles'}
              records={data[activeSection === 'owners' ? 'drivers' : 'vehicles']}
              readOnly={readOnly}
              onCreate={() => {
                if (activeSection === 'owners' && (profile.role === 'manager' || profile.role === 'admin')) {
                  setSingleDriverOpen(true);
                } else {
                  setEditor({ entity: activeSection === 'owners' ? 'drivers' : 'vehicles', record: null });
                }
              }}
              onEdit={record => setEditor({ entity: activeSection === 'owners' ? 'drivers' : 'vehicles', record })}
              onDelete={record => void handleDelete(activeSection === 'owners' ? 'drivers' : 'vehicles', record)}
              onReview={record => void handleReview(activeSection === 'owners' ? 'drivers' : 'vehicles', record)}
              onExport={() => handleExport(activeSection === 'owners' ? 'drivers' : 'vehicles')}
            />
          )}
        </section>
      );
    }
    if (page === 'licenses' && licenseSection === 'licenses' && (profile.role === 'manager' || profile.role === 'admin' || (profile.role === 'expert' && profile.is_license_expert === true))) {
      return <TaxiPermitPage profile={profile} onNotify={showToast} />;
    }
    if (page === 'licenses' || page === 'documents') {
      const activeSection = page === 'documents' ? 'documents' : licenseSection;
      return (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">پروانه‌ها و مدارک تمدید</h2>
              <p className="mt-1 text-sm text-ink-600">مدیریت یکپارچه مجوزها و مدارک موردنیاز برای تمدید</p>
            </div>
            <div className="inline-flex rounded-xl border border-ink-200 bg-white p-1">
              <button type="button" onClick={() => { setLicenseSection('licenses'); setPage('licenses'); }} className={`rounded-lg px-4 py-2 text-sm ${activeSection === 'licenses' ? 'bg-brand-700 font-bold text-white' : 'text-ink-600'}`}>پروانه‌ها</button>
              <button type="button" onClick={() => { setLicenseSection('documents'); setPage('licenses'); }} className={`rounded-lg px-4 py-2 text-sm ${activeSection === 'documents' ? 'bg-brand-700 font-bold text-white' : 'text-ink-600'}`}>مدارک تمدید</button>
              {profile.role !== 'driver' && <button type="button" onClick={() => { setLicenseSection('review'); setPage('licenses'); }} className={`rounded-lg px-4 py-2 text-sm ${activeSection === 'review' ? 'bg-brand-700 font-bold text-white' : 'text-ink-600'}`}>کارتابل ثبت پروانه ({data.licenses.filter(item => item.status === LICENSE_PENDING_STATUS).length})</button>}
            </div>
          </div>
          {activeSection === 'documents' && profile.role !== 'driver' && (
            <section className="panel flex flex-wrap items-end gap-3 p-4">
              <div className="min-w-[220px] flex-1">
                <h3 className="font-bold">بارگذاری مدارک تمدید راننده</h3>
                <p className="mt-1 text-xs leading-6 text-ink-600">فایل‌های PDF و تصویر در پرونده راننده و بایگانی اسناد ثبت می‌شوند؛ سوابق موجود تغییر نمی‌کنند.</p>
                <label className="field-wrap mt-2"><span>راننده</span><select className="field-input" value={renewalUploadDriverId} onChange={event => setRenewalUploadDriverId(event.target.value)}><option value="">انتخاب راننده</option>{data.drivers.map(driver => <option key={driver.id} value={driver.id}>{String(driver.name ?? 'راننده')}</option>)}</select></label>
              </div>
              <button type="button" className="btn" disabled={!renewalUploadDriverId} onClick={() => setRenewalUploadOpen(true)}>بارگذاری مدرک</button>
            </section>
          )}
          {activeSection === 'licenses' && profile.role === 'driver' ? (
            <DriverLicensesPage licenses={data.licenses} driverId={profile.driver_id} driverName={profile.full_name} onNotify={showToast} onUploaded={() => void reload()} />
          ) : activeSection === 'documents' && profile.role === 'driver' ? (
            <DriverRenewalDocuments documents={data.documents} driverId={profile.driver_id} driverName={profile.full_name} onNotify={showToast} onUploaded={() => void reload()} />
          ) : (
            <RecordsPage
              key={activeSection}
              entity={activeSection === 'review' ? 'licenses' : activeSection}
              records={activeSection === 'review' ? data.licenses.filter(item => item.status === 'در انتظار بررسی') : data[activeSection]}
              readOnly={readOnly}
              onCreate={() => setEditor({ entity: activeSection === 'review' ? 'licenses' : activeSection, record: null })}
              onEdit={record => setEditor({ entity: activeSection === 'review' ? 'licenses' : activeSection, record })}
              onDelete={record => void handleDelete(activeSection === 'review' ? 'licenses' : activeSection, record)}
              onReview={record => void handleReview(activeSection === 'review' ? 'licenses' : activeSection, record)}
              onExport={() => handleExport(activeSection === 'review' ? 'licenses' : activeSection)}
            />
          )}
          {renewalUploadOpen && activeSection === 'documents' && (() => {
            const selected = data.drivers.find(driver => driver.id === renewalUploadDriverId);
            return selected ? (
              <ArchiveUploadModal
                defaultCategory="driver"
                defaultDocumentType="license"
                allowedCategories={["driver"]}
                drivers={[{ id: selected.id, label: String(selected.name ?? 'راننده') }]}
                vehicles={[]}
                onClose={() => setRenewalUploadOpen(false)}
                onSaved={() => { setRenewalUploadOpen(false); showToast('مدرک تمدید به پرونده راننده و بایگانی افزوده شد.'); }}
              />
            ) : null;
          })()}
        </section>
      );
    }
    if (page === 'violations' && profile.role === 'driver') {
      return <DriverViolationsPage violations={data.violations} onSubmitted={() => void reload()} />;
    }
    if (page === 'audit' && profile.role === 'admin') return <SystemActivityAuditPage />;
    if (page === 'users') return <UsersPage onNotify={showToast} />;
    if (page === 'leave') return <LeavePage profile={profile} onNotify={showToast} />;
    if (page === 'secretariat') return <SecretariatPage profile={profile} onNotify={showToast} managerInboxRequest={signatureInboxRequest} />;
    if (page === 'archive') return <ArchivePage profile={profile} onNotify={showToast} />;
    if (page === 'correspondence') return profile.role === 'driver' ? <CorrespondencePage profile={profile} drivers={data.drivers} onNotify={showToast} /> : <SecretariatPage profile={profile} onNotify={showToast} />;
    if (page === 'messages') {
      return <NotificationsPage
        profile={profile}
        drivers={data.drivers}
        reminders={data.reminders}
        onCreateReminder={() => setEditor({ entity: 'reminders', record: null })}
        onEditReminder={record => setEditor({ entity: 'reminders', record })}
        onDeleteReminder={record => void handleDelete('reminders', record)}
        onReviewReminder={record => void handleReview('reminders', record)}
        onExportReminders={() => handleExport('reminders')}
        onNotify={showToast}
        onSignatureInboxClick={() => { setSignatureInboxRequest(value => value + 1); setPage('secretariat'); }}
      />;
    }
    if (page === 'profile') return <ProfilePage profile={profile} />;
    if (page === 'settings') {
      return <SettingsPage onBackup={handleBackup} onRestore={file => void handleRestore(file)} />;
    }
    if (!(ENTITY_KEYS as readonly string[]).includes(page)) {
      return <p className="py-24 text-center text-ink-600">این بخش به‌زودی فعال می‌شود.</p>;
    }
    const entity = page as EntityKey;
    return (
      <RecordsPage
        key={entity}
        entity={entity}
        records={data[entity]}
        readOnly={readOnly}
        onCreate={() => setEditor({ entity, record: null })}
        onEdit={record => setEditor({ entity, record })}
        onDelete={record => void handleDelete(entity, record)}
        onReview={record => void handleReview(entity, record)}
        onExport={() => handleExport(entity)}
      />
    );
  }

  return (
    <div className="app-shell flex min-h-screen bg-ink-100">
      <Sidebar items={items} page={page} onNavigate={setPage} />
      <main className="flex min-h-screen min-w-0 flex-1 flex-col">
        <IOSInstallGuide />
        <TopBar title={pageLabel} profile={profile} onSignOut={onSignOut} onMenuClick={() => { setQuickMenuOpen(false); setDrawerOpen(true); }} onQuickMenuClick={() => { setDrawerOpen(false); setQuickMenuOpen(true); }} onMessagesClick={() => setPage('messages')} onSecretariatClick={() => setPage('secretariat')} onSignatureInboxClick={() => { setSignatureInboxRequest(value => value + 1); setPage('secretariat'); }} />
        <div className="mx-auto w-full max-w-[1560px] flex-1 p-7 max-[1000px]:p-[18px] max-[650px]:px-3 max-[650px]:pb-[85px] max-[650px]:pt-[15px]">
          {renderPage()}
        </div>
        <footer className="border-t border-ink-200/70 bg-white/60 px-4 py-4 text-center text-[11px] text-ink-600 max-[650px]:pb-[85px]">
          سامانه مدیریت حمل‌ونقل و تاکسیرانی تالش
        </footer>
      </main>
      <MobileNav items={items} keys={mobileKeys} page={page} onNavigate={setPage} />
      <MobileDrawer items={items} page={page} profileName={profile.full_name} open={drawerOpen} onNavigate={setPage} onSignOut={onSignOut} onClose={() => setDrawerOpen(false)} />
      <QuickMenuDrawer page={page} profileName={profile.full_name} isDriver={profile.role === 'driver'} open={quickMenuOpen} onNavigate={setPage} onSignOut={onSignOut} onClose={() => setQuickMenuOpen(false)} />
      {singleDriverOpen && (
        <SingleDriverModal
          onClose={() => setSingleDriverOpen(false)}
          onCreated={() => void reload()}
          onNotify={showToast}
        />
      )}
      {editor && (
        <RecordFormModal
          entity={editor.entity}
          record={editor.record}
          drivers={data.drivers}
          onSave={(payload, photoFile) => handleSave(editor.entity, editor.record?.id ?? null, payload, photoFile)}
          onClose={() => setEditor(null)}
        />
      )}
      {objectionReview && (
        <ObjectionReviewModal
          violation={objectionReview}
          onDecide={handleObjectionDecision}
          onClose={() => setObjectionReview(null)}
        />
      )}
      <Toast toast={toast} />
    </div>
  );
}


function PublicReportRedirect() {
  useEffect(() => {
    window.location.replace('/report.html');
  }, []);
  return (
    <div className="grid min-h-screen place-items-center p-5 text-center" dir="rtl">
      <div className="panel max-w-sm">
        <img src="/talesh-taxi-logo.webp" alt="نشان تاکسیرانی تالش" className="mx-auto mb-4 h-24 w-24 object-contain" />
        <p className="mb-3 font-bold">در حال باز کردن فرم شکایت شهروندی…</p>
        <a className="text-sm font-bold text-brand-700 underline" href="/report.html">اگر صفحه باز نشد، اینجا را لمس کنید</a>
      </div>
    </div>
  );
}

function IOSInstallGuide() {
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isInstalled = window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setVisible(isIOS && !isInstalled);
  }, []);

  if (!visible) return null;

  return (
    <section className="border-b border-brand-100 bg-brand-50 px-4 py-3 text-ink-900" dir="rtl">
      <div className="mx-auto flex max-w-[1560px] items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-extrabold">نصب سامانه تاکسیرانی روی آیفون</p>
          <p className="mt-1 text-xs text-ink-600">سامانه را بدون اپ‌استور به صفحه اصلی آیفون اضافه کنید.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="btn min-h-9 px-3 py-2 text-xs" onClick={() => setExpanded(value => !value)}>
            {expanded ? 'بستن راهنما' : 'راهنمای نصب'}
          </button>
          <button type="button" aria-label="بستن راهنمای نصب" className="rounded-lg px-2 py-1 text-lg text-ink-600 hover:bg-white" onClick={() => setVisible(false)}>×</button>
        </div>
      </div>
      {expanded && (
        <ol className="mx-auto mt-3 max-w-[1560px] list-decimal space-y-2 pr-6 text-sm leading-7">
          <li>این صفحه را در مرورگر Safari آیفون باز کنید؛ نصب از داخل مرورگرهای دیگر ممکن است نمایش داده نشود.</li>
          <li>دکمه اشتراک‌گذاری Safari (مربع با فلش رو به بالا) را لمس کنید.</li>
          <li>گزینه «Add to Home Screen» یا «افزودن به صفحه اصلی» را انتخاب کنید.</li>
          <li>نام «تاکسیرانی تالش» را تأیید و گزینه Add را بزنید؛ سپس از آیکون صفحه اصلی وارد شوید.</li>
        </ol>
      )}
    </section>
  );
}
