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
import { toStorageProxyUrl } from '@/lib/storageProxy';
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
  const hasArchivistAccess = profile.role === 'expert' && profile.is_archivist === true;
  const committeeOnly = profile.role === 'expert' && profile.is_disciplinary_committee === true && !hasSecretariatAccess && !hasArchivistAccess;
  const hasArchiveAccess = hasSecretariatAccess || hasArchivistAccess || committeeOnly;
  const allowedCategories = committeeOnly ? (['committee'] as ArchiveCategory[]) : hasSecretariatAccess || hasArchivistAccess ? [...ARCHIVE_CATEGORIES] : [];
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
    const proxyUrl = toStorageProxyUrl(data.signedUrl);
    if (!proxyUrl) { onNotify(FILE_ERROR, 'error'); return; }
    const win = window.open(proxyUrl, '_blank');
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
    const proxyUrl = toStorageProxyUrl(data.signedUrl);
    if (!proxyUrl) { onNotify(FILE_ERROR, 'error'); return; }
    anchor.href = proxyUrl;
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
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            <RefreshCw size={16} />
            به‌روزرسانی
          </button>
          <button type="button" className="btn" onClick={() => setUploading(true)}>
            <Plus size={16} />
            افزودن مدرک
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={'btn-tiny ' + (!archivedView ? 'bg-brand-600 text-white' : '')} aria-pressed={!archivedView} onClick={() => setArchivedView(false)}>مدارک فعال</button>
        <button type="button" className={'btn-tiny ' + (archivedView ? 'bg-brand-600 text-white' : '')} aria-pressed={archivedView} onClick={() => setArchivedView(true)}>بایگانی‌شده‌ها</button>
      </div>

      <div className="flex items-center gap-2 md:max-w-[420px]">
        <Search size={16} className="text-ink-500" />
        <input className="field-input" value={searchText} onChange={event => setSearchText(event.target.value)} placeholder="جست‌وجوی عنوان، نام فایل یا صاحب پرونده" />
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
    </section>
  );
}
