import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArchiveRestore, Download, ExternalLink, FileText, Plus, Printer, RefreshCw, Search, Trash2 } from 'lucide-react';
import ArchiveUploadModal, { type ArchiveOwnerOption } from '@/components/ArchiveUploadModal';
import {
  ARCHIVE_BUCKET,
  ARCHIVE_CATEGORIES,
  ARCHIVE_CATEGORY_LABELS,
  ARCHIVE_DOCUMENT_TYPE_LABELS,
  type ArchiveCategory,
  type ArchiveDocument,
} from '@/lib/archive';
import { formatPersianDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type Props = {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

const SIGNED_URL_SECONDS = 300;
const LOAD_ERROR = 'اطلاعات بایگانی دریافت نشد. لطفاً دوباره تلاش کنید.';
const FILE_ERROR = 'باز کردن فایل انجام نشد. لطفاً دوباره تلاش کنید.';
const DELETE_ERROR = 'حذف مدرک انجام نشد. لطفاً دوباره تلاش کنید.';
const POPUP_BLOCKED = 'پنجره فایل باز نشد. لطفاً اجازه باز شدن پنجره را بدهید.';

type ArchivedFileCopy = {
  id: string;
  source_bucket_id: string;
  archive_bucket_id: string;
  archive_path: string;
  file_name: string;
  mime_type: string | null;
  file_size: number | null;
  status: 'pending' | 'processing' | 'completed' | 'failed';
};
type ArchivedSnapshot = {
  id: number;
  source_table: string;
  source_record_id: string;
  snapshot_version: number;
  final_status: string;
  record_snapshot: Record<string, unknown>;
  related_files_snapshot: Record<string, unknown>[];
  archived_at: string;
};
type VehicleOwner = { id: string; plate: string | null; model: string | null };
type DriverOwner = { id: string; name: string | null };

function ownerLabel(doc: ArchiveDocument): string {
  if (doc.category === 'driver') return doc.drivers?.name ?? 'راننده';
  if (doc.category === 'vehicle' || doc.category === 'ownership_transfer') return [doc.vehicles?.plate, doc.vehicles?.model].filter(Boolean).join(' · ') || 'خودرو';
  return '—';
}

export default function ArchivePage({ profile, onNotify }: Props) {
  const hasSecretariatAccess = profile.role === 'manager' || profile.role === 'admin'
    || (profile.role === 'expert' && profile.is_secretariat_expert === true);
  const committeeOnly = profile.role === 'expert' && profile.is_disciplinary_committee === true && !hasSecretariatAccess;
  const hasArchiveAccess = hasSecretariatAccess || committeeOnly;
  const allowedCategories = committeeOnly ? (['committee'] as ArchiveCategory[]) : hasSecretariatAccess ? [...ARCHIVE_CATEGORIES] : [];
  const [category, setCategory] = useState<ArchiveCategory>(committeeOnly ? 'committee' : 'driver');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [archivedView, setArchivedView] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [documents, setDocuments] = useState<ArchiveDocument[] | null>(null);
  const [drivers, setDrivers] = useState<DriverOwner[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOwner[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [archiveMode, setArchiveMode] = useState<'documents' | 'completed'>('documents');
  const [snapshots, setSnapshots] = useState<ArchivedSnapshot[]>([]);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [expandedSnapshot, setExpandedSnapshot] = useState<number | null>(null);
  const [snapshotFiles, setSnapshotFiles] = useState<Record<number, ArchivedFileCopy[]>>({});
  const canViewCompleted = profile.role === 'manager' || profile.role === 'admin';

  const loadSnapshots = useCallback(async () => {
    if (!canViewCompleted) return;
    setSnapshotError(null);
    // Process a small batch of pending binary copies whenever an authorized manager opens the archive.
    // The Edge Function verifies the session and role again; a failure never blocks record browsing.
    await supabase.functions.invoke('archive-record-files', { body: { limit: 25 } });
    const { data, error } = await supabase.from('record_archive_snapshots')
      .select('id, source_table, source_record_id, snapshot_version, final_status, record_snapshot, related_files_snapshot, archived_at')
      .order('archived_at', { ascending: false }).limit(300);
    if (error) {
      setSnapshotError('بایگانی پرونده‌های نهایی دریافت نشد. ابتدا باید به‌روزرسانی پایگاه داده اجرا شده باشد.');
      return;
    }
    setSnapshots((data ?? []) as ArchivedSnapshot[]);
  }, [canViewCompleted]);

  useEffect(() => {
    if (archiveMode === 'completed') void loadSnapshots();
  }, [archiveMode, loadSnapshots]);

  async function loadSnapshotFiles(snapshotId: number) {
    const { data, error } = await supabase.from('record_archive_file_copies')
      .select('id, source_bucket_id, archive_bucket_id, archive_path, file_name, mime_type, file_size, status')
      .eq('snapshot_id', snapshotId).order('created_at', { ascending: true });
    if (!error) setSnapshotFiles(current => ({ ...current, [snapshotId]: (data ?? []) as ArchivedFileCopy[] }));
  }

  async function openArchivedCopy(file: ArchivedFileCopy, mode: 'view' | 'print' | 'download') {
    if (file.status !== 'completed') return;
    const options = mode === 'download' ? { download: file.file_name } : undefined;
    const { data, error } = await supabase.storage.from(file.archive_bucket_id)
      .createSignedUrl(file.archive_path, 300, options);
    if (error || !data?.signedUrl) {
      onNotify('بازکردن نسخه مستقل بایگانی‌شده انجام نشد.', 'error');
      return;
    }
    const win = window.open(data.signedUrl, '_blank');
    if (!win) {
      onNotify(POPUP_BLOCKED, 'error');
      return;
    }
    if (mode === 'print') win.addEventListener('load', () => win.print(), { once: true });
  }

  const visibleSnapshots = useMemo(() => {
    const normalizeSearch = (value: unknown) => String(value ?? '')
      .toLocaleLowerCase()
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[\s\-_/]+/g, '');
    const needle = normalizeSearch(searchText);
    if (!needle) return snapshots;
    return snapshots.filter(item => {
      const record = item.record_snapshot ?? {};
      const letterNumber = item.source_table === 'letters'
        ? (record.letter_no ?? record.letter_number ?? record.incoming_letter_no ?? record.outgoing_letter_no)
        : '';
      const searchable = [
        item.source_table,
        item.source_record_id,
        item.final_status,
        letterNumber,
        record.subject,
        record.correspondent,
        JSON.stringify(record),
        JSON.stringify(item.related_files_snapshot),
      ].map(normalizeSearch).join(' ');
      return searchable.includes(needle);
    });
  }, [snapshots, searchText]);

  const load = useCallback(async () => {
    if (!hasArchiveAccess) { setDocuments([]); setLoadError(null); return; }
    setLoadError(null);
    let documentQuery = supabase.from('archive_documents')
      .select('*, drivers(name), vehicles(plate, model)')
      .order('created_at', { ascending: false });
    documentQuery = archivedView
      ? documentQuery.not('archived_at', 'is', null)
      : documentQuery.is('archived_at', null);
    const [documentResult, driverResult, vehicleResult] = await Promise.all([
      documentQuery,
      committeeOnly ? Promise.resolve({ data: [] as DriverOwner[], error: null }) : supabase.from('drivers').select('id, name').order('name'),
      committeeOnly ? Promise.resolve({ data: [] as VehicleOwner[], error: null }) : supabase.from('vehicles').select('id, plate, model').order('plate'),
    ]);
    if (documentResult.error || driverResult.error || vehicleResult.error) {
      setLoadError(LOAD_ERROR);
      return;
    }
    setDocuments(documentResult.data as ArchiveDocument[]);
    setDrivers(driverResult.data as DriverOwner[]);
    setVehicles(vehicleResult.data as VehicleOwner[]);
  }, [committeeOnly, hasArchiveAccess, archivedView]);

  useEffect(() => {
    void load();
  }, [load]);

  const driverOptions: ArchiveOwnerOption[] = useMemo(
    () => drivers.map(driver => ({ id: driver.id, label: driver.name ?? 'راننده' })),
    [drivers],
  );
  const vehicleOptions: ArchiveOwnerOption[] = useMemo(
    () => vehicles.map(vehicle => ({ id: vehicle.id, label: [vehicle.plate, vehicle.model].filter(Boolean).join(' · ') || 'خودرو' })),
    [vehicles],
  );
  const ownerOptions = category === 'driver' ? driverOptions : vehicleOptions;

  const visibleDocuments = useMemo(() => {
    if (!documents) return null;
    const needle = searchText.trim().toLocaleLowerCase();
    return documents.filter(doc => {
      if (doc.category !== category) return false;
      if (ownerFilter && !(doc.category === 'driver' ? doc.driver_id === ownerFilter : doc.vehicle_id === ownerFilter)) return false;
      if (!needle) return true;
      return [doc.title, doc.file_name, ownerLabel(doc), ARCHIVE_DOCUMENT_TYPE_LABELS[doc.document_type]]
        .filter(Boolean).join(' ').toLocaleLowerCase().includes(needle);
    });
  }, [documents, category, ownerFilter, searchText]);

  const showOwnerFilter = category === 'driver' || category === 'vehicle' || category === 'ownership_transfer';

  async function openFile(doc: ArchiveDocument, mode: 'view' | 'print') {
    setBusyId(doc.id);
    const { data, error } = await supabase.storage.from(ARCHIVE_BUCKET).createSignedUrl(doc.file_path, SIGNED_URL_SECONDS);
    setBusyId(null);
    if (error || !data?.signedUrl) {
      onNotify(FILE_ERROR, 'error');
      return;
    }
    const win = window.open(data.signedUrl, '_blank');
    if (!win) {
      onNotify(POPUP_BLOCKED, 'error');
      return;
    }
    if (mode === 'print') {
      win.addEventListener('load', () => win.print(), { once: true });
    }
  }

  async function downloadFile(doc: ArchiveDocument) {
    setBusyId(doc.id);
    const { data, error } = await supabase.storage
      .from(ARCHIVE_BUCKET)
      .createSignedUrl(doc.file_path, SIGNED_URL_SECONDS, { download: doc.file_name });
    setBusyId(null);
    if (error || !data?.signedUrl) {
      onNotify(FILE_ERROR, 'error');
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = data.signedUrl;
    anchor.download = doc.file_name;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function removeDocument(doc: ArchiveDocument) {
    if (!window.confirm(`مدرک «${doc.title}» به بایگانی غیرفعال منتقل شود؟ فایل اصلی حفظ خواهد شد.`)) return;
    setBusyId(doc.id);
    const { error } = await supabase.from('archive_documents').update({ archived_at: new Date().toISOString(), archived_by: (await supabase.auth.getUser()).data.user?.id ?? null }).eq('id', doc.id);
    if (error) {
      setBusyId(null);
      onNotify(DELETE_ERROR, 'error');
      return;
    }
    setBusyId(null);
    onNotify('مدرک بایگانی شد؛ فایل اصلی محفوظ است');
    void load();
  }

  async function restoreDocument(doc: ArchiveDocument) {
    if (!window.confirm(`مدرک «${doc.title}» به فهرست فعال بازگردانده شود؟`)) return;
    setBusyId(doc.id);
    const { error } = await supabase.rpc('restore_archive_document', { p_document_id: doc.id });
    setBusyId(null);
    if (error) {
      onNotify('بازگردانی مدرک انجام نشد؛ سطح دسترسی یا وضعیت مدرک را بررسی کنید.', 'error');
      return;
    }
    onNotify('مدرک با ثبت رویداد بازگردانی شد');
    void load();
  }

  if (!hasArchiveAccess) {
    return <section className="panel text-sm text-ink-600">دسترسی به بایگانی برای نقش کاربری شما تعریف نشده است.</section>;
  }

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">بایگانی مدارک</h2>
          <p className="mt-1 text-sm text-ink-600">ثبت، دسته‌بندی، جست‌وجو، چاپ و بازیابی مدارک</p>
        </div>
        <div className="flex gap-2">
          {archiveMode === 'documents' && <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            <RefreshCw size={16} />
            به‌روزرسانی
          </button>}
          {archiveMode === 'documents' && <button type="button" className="btn" onClick={() => setUploading(true)}>
            <Plus size={16} />
            افزودن مدرک
          </button>}
        </div>
      </header>

      {canViewCompleted && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={'btn-tiny ' + (archiveMode === 'documents' ? 'bg-brand-600 text-white' : '')} aria-pressed={archiveMode === 'documents'} onClick={() => setArchiveMode('documents')}>بایگانی اسناد و فایل‌ها</button>
          <button type="button" className={'btn-tiny ' + (archiveMode === 'completed' ? 'bg-brand-600 text-white' : '')} aria-pressed={archiveMode === 'completed'} onClick={() => setArchiveMode('completed')}>پرونده‌های نهایی‌شده</button>
        </div>
      )}

      <div className="flex items-center gap-2 md:max-w-[420px]">
        <Search size={16} className="text-ink-500" />
        <input className="field-input" value={searchText} onChange={event => setSearchText(event.target.value)} placeholder={archiveMode === 'completed' ? 'جست‌وجو با شماره نامه، شماره پرونده، موضوع یا وضعیت' : 'جست‌وجوی عنوان، نام فایل یا صاحب پرونده'} />
      </div>

      {archiveMode === 'completed' ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-ink-600">نسخه‌های ثبت‌شده خودکار پس از نهایی‌شدن فرایندها؛ سوابق قبلی و نسخه‌های اصلاحی حفظ می‌شوند.</p>
            <button type="button" className="btn btn-secondary" onClick={() => void loadSnapshots()}><RefreshCw size={15}/>به‌روزرسانی</button>
          </div>
          {snapshotError && <p className="panel text-sm text-error-500">{snapshotError}</p>}
          {!snapshotError && visibleSnapshots.length === 0 && <p className="py-12 text-center text-ink-600">هنوز پرونده نهایی‌شده‌ای در این بایگانی ثبت نشده است.</p>}
          {visibleSnapshots.map(item => (
            <article key={item.id} className="panel">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold">{({letters:'دبیرخانه',leave_requests:'مرخصی',licenses:'پروانه‌ها',line_violation_reports:'بازرسی و کمیته انضباطی',driver_requests:'درخواست‌های رانندگان',permit_renewal_letters:'نامه تمدید پروانه',archive_documents:'اسناد رانندگان، خودروها و سایر مدارک'} as Record<string,string>)[item.source_table] ?? item.source_table}</p>
                  <p className="mt-1 text-xs text-ink-600">{item.source_table === 'letters' && item.record_snapshot.letter_no != null ? `شماره نامه: ${item.record_snapshot.letter_no} · ` : ''}شناسه پرونده: {item.source_record_id} · وضعیت نهایی: {item.final_status} · نسخه {item.snapshot_version} · {formatPersianDate(item.archived_at)}</p>
                </div>
                <button type="button" className="btn-tiny" onClick={() => {
                  const next = expandedSnapshot === item.id ? null : item.id;
                  setExpandedSnapshot(next);
                  if (next !== null) void loadSnapshotFiles(item.id);
                }}>{expandedSnapshot === item.id ? 'بستن جزئیات' : 'مشاهده نسخه بایگانی'}</button>
              </div>
              {expandedSnapshot === item.id && (
                <div className="mt-3 border-t border-ink-200 pt-3">
                  <p className="mb-2 text-sm font-bold">اطلاعات کامل ثبت‌شده</p>
                  <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-ink-50 p-3 text-xs leading-6" dir="ltr">{JSON.stringify(item.record_snapshot, null, 2)}</pre>
                  {item.related_files_snapshot.length > 0 && <>
                    <p className="mb-2 mt-3 text-sm font-bold">مشخصات پیوست‌های پرونده</p>
                    <pre className="max-h-[180px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-ink-50 p-3 text-xs leading-6" dir="ltr">{JSON.stringify(item.related_files_snapshot, null, 2)}</pre>
                  </>}
                  <div className="mt-3 border-t border-ink-200 pt-3">
                    <p className="mb-2 text-sm font-bold">نسخه‌های مستقل فایل در بایگانی</p>
                    {!snapshotFiles[item.id] && <p className="text-xs text-ink-600">برای مشاهده وضعیت فایل‌ها، دوباره «مشاهده نسخه بایگانی» را بزنید.</p>}
                    {(snapshotFiles[item.id] ?? []).length === 0 && snapshotFiles[item.id] && <p className="text-xs text-ink-600">برای این پرونده فایل پیوست ثبت نشده است.</p>}
                    {(snapshotFiles[item.id] ?? []).map(file => (
                      <div key={file.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm">{file.file_name}</p>
                          <p className="text-xs text-ink-600">{file.status === 'completed' ? 'کپی مستقل آماده است' : file.status === 'failed' ? 'کپی ناموفق؛ نیازمند تلاش مجدد' : 'در صف کپی خودکار'}</p>
                        </div>
                        {file.status === 'completed' && <div className="flex flex-wrap gap-1">
                          <button type="button" className="btn-tiny" onClick={() => void openArchivedCopy(file, 'view')}><ExternalLink size={14}/>مشاهده</button>
                          <button type="button" className="btn-tiny" onClick={() => void openArchivedCopy(file, 'print')}><Printer size={14}/>چاپ</button>
                          <button type="button" className="btn-tiny" onClick={() => void openArchivedCopy(file, 'download')}><Download size={14}/>دریافت</button>
                        </div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={'btn-tiny ' + (!archivedView ? 'bg-brand-600 text-white' : '')} aria-pressed={!archivedView} onClick={() => setArchivedView(false)}>مدارک فعال</button>
        <button type="button" className={'btn-tiny ' + (archivedView ? 'bg-brand-600 text-white' : '')} aria-pressed={archivedView} onClick={() => setArchivedView(true)}>بایگانی‌شده‌ها</button>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="بخش‌های بایگانی">
        {allowedCategories.map(item => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={category === item}
            onClick={() => {
              setCategory(item);
              setOwnerFilter('');
            }}
            className={`rounded-full px-4 py-2 text-sm transition-colors ${category === item ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-700 hover:bg-ink-200'}`}
          >
            {ARCHIVE_CATEGORY_LABELS[item]}
          </button>
        ))}
      </div>

      {showOwnerFilter && (
        <div className="flex flex-col gap-[7px] md:max-w-[320px]">
          <label htmlFor="archive-filter-owner" className="text-xs text-ink-600">
            {category === 'driver' ? 'راننده' : 'خودرو'}
          </label>
          <select id="archive-filter-owner" value={ownerFilter} onChange={e => setOwnerFilter(e.target.value)} className="field-input">
            <option value="">همه</option>
            {ownerOptions.map(option => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </div>
      )}

      {documents === null && !loadError && <p className="py-16 text-center text-ink-600">در حال بارگذاری…</p>}

      {loadError && (
        <div className="panel text-center">
          <p className="mb-4 text-error-500">{loadError}</p>
          <button type="button" className="btn" onClick={() => void load()}>
            تلاش دوباره
          </button>
        </div>
      )}

      {visibleDocuments && visibleDocuments.length === 0 && (
        <p className="py-16 text-center text-ink-600">مدرکی در این بخش ثبت نشده است.</p>
      )}

      {visibleDocuments && visibleDocuments.length > 0 && (
        <ul className="flex flex-col gap-3">
          {visibleDocuments.map(doc => (
            <li key={doc.id} className="panel flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileText size={20} className="shrink-0 text-brand-600" />
                <div className="min-w-0">
                  <p className="truncate font-bold">{doc.title}</p>
                  <p className="mt-1 truncate text-xs text-ink-600">
                    {ownerLabel(doc)} · {ARCHIVE_DOCUMENT_TYPE_LABELS[doc.document_type]} · {formatPersianDate(doc.created_at)} · {doc.file_name}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-tiny" disabled={busyId === doc.id} onClick={() => void openFile(doc, 'view')}>
                  <ExternalLink size={13} />
                  مشاهده
                </button>
                <button type="button" className="btn-tiny" disabled={busyId === doc.id} onClick={() => void downloadFile(doc)}>
                  <Download size={13} />
                  ذخیره فایل
                </button>
                <button type="button" className="btn-tiny" disabled={busyId === doc.id} onClick={() => void openFile(doc, 'print')}>
                  <Printer size={13} />
                  چاپ
                </button>
                {archivedView ? (
                  <button type="button" className="btn-tiny" disabled={busyId === doc.id} onClick={() => void restoreDocument(doc)}>
                    <ArchiveRestore size={13} />
                    بازگردانی
                  </button>
                ) : (
                  <button type="button" className="btn-tiny btn-tiny-danger" disabled={busyId === doc.id} onClick={() => void removeDocument(doc)}>
                    <Trash2 size={13} />
                    انتقال به بایگانی
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {uploading && (
        <ArchiveUploadModal
          defaultCategory={category}
          allowedCategories={allowedCategories}
          drivers={driverOptions}
          vehicles={vehicleOptions}
          onClose={() => setUploading(false)}
          onSaved={() => {
            setUploading(false);
            onNotify('مدرک ثبت شد');
            void load();
          }}
        />
      )}
      </>
      )}
    </section>
  );
}
