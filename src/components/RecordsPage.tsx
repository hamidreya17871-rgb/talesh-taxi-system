import { useEffect, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import StatusBadge from '@/components/StatusBadge';
import { effectiveLicenseStatus } from '@/lib/driverLicenses';
import { entityConfigs, type EntityKey, type FleetRecord } from '@/lib/fleetConfig';
import { formatNumber, formatPersianDate } from '@/lib/format';
import { reviewLabelFor } from '@/lib/reviews';
import { supabase } from '@/lib/supabase';
import ImageLightbox from '@/components/ImageLightbox';
import { toStorageProxyUrl } from '@/lib/storageProxy';

type RecordsPageProps = {
  entity: EntityKey;
  records: FleetRecord[];
  readOnly?: boolean;
  onCreate: () => void;
  onEdit: (record: FleetRecord) => void;
  onDelete: (record: FleetRecord) => void;
  onReview: (record: FleetRecord) => void;
  onExport: () => void;
};

const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
const taxiRowCollator = new Intl.Collator('fa', { numeric: true, sensitivity: 'base' });

function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, digit => {
    const persianIndex = persianDigits.indexOf(digit);
    return String(persianIndex >= 0 ? persianIndex : arabicDigits.indexOf(digit));
  });
}

function compareTaxiRows(a: FleetRecord, b: FleetRecord): number {
  const aRaw = String(a.taxi_row_no ?? '').trim();
  const bRaw = String(b.taxi_row_no ?? '').trim();
  if (!aRaw && !bRaw) return taxiRowCollator.compare(String(a.plate ?? ''), String(b.plate ?? ''));
  if (!aRaw) return 1;
  if (!bRaw) return -1;

  const aNormalized = normalizeDigits(aRaw);
  const bNormalized = normalizeDigits(bRaw);
  const aNumeric = /^\d+$/.test(aNormalized) ? Number(aNormalized) : null;
  const bNumeric = /^\d+$/.test(bNormalized) ? Number(bNormalized) : null;

  if (aNumeric !== null && bNumeric !== null && aNumeric !== bNumeric) return aNumeric - bNumeric;
  if (aNumeric !== null && bNumeric === null) return -1;
  if (aNumeric === null && bNumeric !== null) return 1;

  return taxiRowCollator.compare(aNormalized, bNormalized)
    || taxiRowCollator.compare(String(a.plate ?? ''), String(b.plate ?? ''));
}

export default function RecordsPage({ entity, records, readOnly = false, onCreate, onEdit, onDelete, onReview, onExport }: RecordsPageProps) {
  const config = entityConfigs[entity];
  const dateKeys = new Set(config.fields.filter(field => field.type === 'date').map(field => field.key));
  const [query, setQuery] = useState('');
  const [driverPhotoUrls, setDriverPhotoUrls] = useState<Record<string, string>>({});
  const [driverPhotoStatus, setDriverPhotoStatus] = useState('');
  const [driverRoutes, setDriverRoutes] = useState<Record<string, string>>({});
  const [selectedPhoto, setSelectedPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);

  useEffect(() => {
    if (entity !== 'drivers') {
      setDriverPhotoUrls({});
      setDriverPhotoStatus('');
      return;
    }
    let active = true;
    let objectUrls: string[] = [];
    const loadPhotos = async () => {
      const { data, error } = await supabase.from('driver_photos').select('driver_id, storage_path');
      if (!active) return;
      if (error) {
        console.warn('Driver photo records could not be loaded:', error.message);
        setDriverPhotoUrls({});
        setDriverPhotoStatus('خطا در خواندن اطلاعات عکس رانندگان: ' + error.message);
        return;
      }
      const photos = (data ?? []).filter(item => item.driver_id && item.storage_path);
      if (photos.length === 0) {
        setDriverPhotoUrls({});
        setDriverPhotoStatus('برای این حساب کاربری، رکورد عکس راننده از پایگاه داده دریافت نشد. دسترسی نقش کارشناس یا اتصال عکس را بررسی کنید.');
        return;
      }

      const downloadedPhotos = await Promise.all(photos.map(async photo => {
        const { data: file, error: downloadError } = await supabase.storage
          .from('driver-avatars')
          .download(photo.storage_path);
        if (downloadError || !file) {
          console.warn('Driver photo could not be downloaded:', photo.driver_id, downloadError?.message);
          return { driverId: photo.driver_id, error: downloadError?.message || 'دریافت فایل عکس ناموفق بود' };
        }
        const url = URL.createObjectURL(file);
        return { driverId: photo.driver_id, url };
      }));

      if (!active) {
        for (const item of downloadedPhotos) if ('url' in item && item.url) URL.revokeObjectURL(item.url);
        return;
      }

      const urls: Record<string, string> = {};
      const nextObjectUrls: string[] = [];
      const failures: string[] = [];
      for (const item of downloadedPhotos) {
        if ('url' in item && item.url) {
          urls[item.driverId] = item.url;
          nextObjectUrls.push(item.url);
        } else if ('error' in item && item.error) {
          failures.push(item.error);
        }
      }
      for (const oldUrl of objectUrls) URL.revokeObjectURL(oldUrl);
      objectUrls = nextObjectUrls;
      setDriverPhotoUrls(urls);
      setDriverPhotoStatus(Object.keys(urls).length
        ? (failures.length ? 'برخی عکس‌ها دریافت نشدند: ' + failures[0] : '')
        : 'رکورد عکس دریافت شد، اما دریافت فایل تصویر ناموفق بود: ' + (failures[0] || 'خطای نامشخص'));
    };
    void loadPhotos();
    const refresh = () => { void loadPhotos(); };
    window.addEventListener('driver-photo-updated', refresh);
    return () => {
      active = false;
      window.removeEventListener('driver-photo-updated', refresh);
      for (const url of objectUrls) URL.revokeObjectURL(url);
    };
  }, [entity]);
  useEffect(() => {
    if (entity !== 'drivers') {
      setDriverRoutes({});
      return;
    }
    let active = true;
    void (async () => {
      const [assignmentResult, lineResult] = await Promise.all([
        supabase.rpc('list_line_assignment_records'),
        supabase.from('taxi_lines').select('id,name'),
      ]);
      if (!active || assignmentResult.error || lineResult.error) return;

      const lineNames = new Map((lineResult.data ?? []).map(line => [line.id, line.name]));
      const routes: Record<string, string[]> = {};
      for (const assignment of assignmentResult.data ?? []) {
        const lineName = lineNames.get(assignment.line_id);
        if (!assignment.driver_id || !lineName) continue;
        (routes[assignment.driver_id] ??= []).push(lineName);
      }
      if (!active) return;
      setDriverRoutes(Object.fromEntries(
        Object.entries(routes).map(([driverId, names]) => [driverId, [...new Set(names)].join('، ')])
      ));
    })();
    return () => { active = false; };
  }, [entity]);

  async function openRenewalDocument(record: FleetRecord) {
    if (entity !== 'documents' || typeof record.file_path !== 'string' || !record.file_path) return;
    setOpeningDocumentId(record.id);
    const { data, error } = await supabase.storage.from('driver-renewal-documents').createSignedUrl(record.file_path, 300);
    setOpeningDocumentId(null);
    if (error || !data?.signedUrl) {
      window.alert('فایل مدرک باز نشد. دسترسی فایل را بررسی کنید.');
      return;
    }
    const proxyUrl = toStorageProxyUrl(data.signedUrl);
    if (!proxyUrl) {
      window.alert('مسیر امن دریافت فایل در دسترس نیست.');
      return;
    }
    window.open(proxyUrl, '_blank', 'noopener,noreferrer');
  }

  const normalizedQuery = query.trim().toLowerCase();
  const orderedRecords = entity === 'vehicles' ? [...records].sort(compareTaxiRows) : records;
  const visible = normalizedQuery
    ? orderedRecords.filter(record =>
        config.fields.some(field => String(field.key === 'route' && entity === 'drivers' ? (driverRoutes[record.id] ?? record[field.key]) : record[field.key] ?? '').toLowerCase().includes(normalizedQuery))
      )
    : orderedRecords;

  return (
    <>
      <div className="page-heading">
        <div>
          <h2>{config.title}</h2>
          <p className="text-sm text-ink-600">
            ثبت و مدیریت {config.singular}‌ها · {formatNumber(records.length)} مورد
          </p>
        </div>
        {!readOnly && (
          <button type="button" className="btn max-[650px]:w-full" onClick={onCreate}>
            <Plus size={18} />
            افزودن {config.singular}
          </button>
        )}
      </div>

      <section className="panel p-5 max-[650px]:p-3">
        <div className="mb-[17px] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">فهرست {config.title}</h3>
          <div className="flex w-full flex-wrap gap-[9px] sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-600" />
              <input
                type="search"
                placeholder="جستجو در فهرست…"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="field-input rounded-[10px] ps-9 sm:w-[220px]"
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={onExport}>
              <Download size={16} />
              خروجی CSV
            </button>
          </div>
        </div>

        {entity === 'drivers' && driverPhotoStatus && (
          <div role="status" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{driverPhotoStatus}</div>
        )}
        <div className="table-wrap overflow-auto">
          <table className="w-full whitespace-nowrap border-collapse text-sm">
            <thead>
              <tr>
                {entity === 'drivers' && <th className="border-b border-ink-200 bg-ink-50 px-2.5 py-[13px] text-right text-xs font-normal text-ink-600">تصویر</th>}
                {config.columns.map(column => (
                  <th key={column.key} className="border-b border-ink-200 bg-ink-50 px-2.5 py-[13px] text-right text-xs font-normal text-ink-600">
                    {column.label}
                  </th>
                ))}
                {!readOnly && (
                  <th className="border-b border-ink-200 bg-ink-50 px-2.5 py-[13px] text-right text-xs font-normal text-ink-600">
                    عملیات
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="[&>tr:last-child>td]:border-0">
              {visible.map(record => (
                <tr key={record.id} className="transition duration-200 hover:bg-brand-50/60">
                  {entity === 'drivers' && (
                    <td className="border-b border-ink-200 px-2.5 py-2">
                      {driverPhotoUrls[record.id]
                        ? <button type="button" className="rounded-full focus:outline-none focus:ring-2 focus:ring-brand-500" title="برای مشاهده تصویر بزرگ‌تر لمس کنید" aria-label={'نمایش بزرگ تصویر ' + String(record.name ?? 'راننده')} onClick={() => setSelectedPhoto({ src: driverPhotoUrls[record.id], alt: 'تصویر ' + String(record.name ?? 'راننده') })}><img src={driverPhotoUrls[record.id]} alt={'تصویر ' + String(record.name ?? 'راننده')} onError={() => setDriverPhotoStatus('لینک عکس دریافت شد، اما مرورگر نتوانست تصویر را از پراکسی سایت بارگذاری کند. مسیر /api/storage-proxy و پاسخ Storage باید بررسی شود.')} className="h-11 w-11 rounded-full border border-ink-200 object-cover"/></button>
                        : <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-700"><span className="text-sm font-bold">{String(record.name ?? 'ر').trim().charAt(0) || 'ر'}</span></span>}
                    </td>
                  )}
                  {config.columns.map(column => {
                    const value = column.key === 'route' && entity === 'drivers' ? (driverRoutes[record.id] ?? record[column.key]) : record[column.key];
                    return (
                      <td key={column.key} className="border-b border-ink-200 px-2.5 py-[13px] text-right">
                        {column.key === 'status' ? (
                          <StatusBadge status={entity === 'licenses' ? effectiveLicenseStatus(value, record.expires_on) : value} />
                        ) : column.key === 'amount' ? (
                          formatNumber(value)
                        ) : dateKeys.has(column.key) ? (
                          formatPersianDate(typeof value === 'string' ? value : null)
                        ) : (
                          String(value ?? '') || '—'
                        )}
                      </td>
                    );
                  })}
                  {!readOnly && (
                    <td className="border-b border-ink-200 px-2.5 py-[13px] text-right">
                      <div className="flex flex-wrap gap-1.5">
                        {entity === 'documents' && typeof record.file_path === 'string' && record.file_path && (
                          <button type="button" className="btn-tiny" disabled={openingDocumentId === record.id} onClick={() => void openRenewalDocument(record)}>
                            <ExternalLink size={13} />
                            {openingDocumentId === record.id ? 'در حال باز شدن…' : 'مشاهده فایل'}
                          </button>
                        )}
                        {reviewLabelFor(entity, record) && (
                          <button type="button" className="btn-tiny" onClick={() => onReview(record)}>
                            <CheckCircle2 size={13} />
                            {reviewLabelFor(entity, record)}
                          </button>
                        )}
                        <button type="button" className="btn-tiny" onClick={() => onEdit(record)}>
                          <Pencil size={13} />
                          ویرایش
                        </button>
                        <button type="button" className="btn-tiny btn-tiny-danger" onClick={() => onDelete(record)}>
                          <Trash2 size={13} />
                          حذف
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={config.columns.length + (entity === 'drivers' ? 1 : 0) + (readOnly ? 0 : 1)} className="py-[30px] text-center text-ink-600">
                    {query.trim()
                      ? 'موردی مطابق جستجو پیدا نشد.'
                      : 'هنوز موردی ثبت نشده است. برای شروع روی «افزودن» بزنید.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {selectedPhoto && <ImageLightbox src={selectedPhoto.src} alt={selectedPhoto.alt} onClose={() => setSelectedPhoto(null)} />}
    </>
  );
}
