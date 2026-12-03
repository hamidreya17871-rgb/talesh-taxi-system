import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CarFront, FileText, RefreshCw, UserRound } from 'lucide-react';
import type { ArchiveOwnerOption } from '@/components/ArchiveUploadModal';
import { ARCHIVE_BUCKET, ARCHIVE_DOCUMENT_TYPE_LABELS, type ArchiveDocument } from '@/lib/archive';
import { formatPersianDate } from '@/lib/format';
import { LICENSE_FILES_BUCKET } from '@/lib/driverLicenses';
import { supabase } from '@/lib/supabase';

type Row = Record<string, unknown> & { id: string };
type Props = { drivers: ArchiveOwnerOption[]; onNotify: (message: string, kind?: 'success' | 'error') => void };

function value(row: Row | null, key: string): string {
  const item = row?.[key];
  return item === null || item === undefined || item === '' ? '—' : String(item);
}
function date(value: unknown): string {
  return typeof value === 'string' && value ? formatPersianDate(value) : '—';
}
function rowNumber(value: unknown): number {
  const normalized = String(value ?? '').replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[^0-9.-]/g, '');
  const parsed = Number(normalized);
  return normalized && Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export default function UnifiedDriverDossier({ drivers, onNotify }: Props) {
  const [driverId, setDriverId] = useState('');
  const [driver, setDriver] = useState<Row | null>(null);
  const [vehicles, setVehicles] = useState<Row[]>([]);
  const [licenses, setLicenses] = useState<Row[]>([]);
  const [documents, setDocuments] = useState<Row[]>([]);
  const [violations, setViolations] = useState<Row[]>([]);
  const [archiveDocs, setArchiveDocs] = useState<ArchiveDocument[]>([]);
  const [transfers, setTransfers] = useState<Row[]>([]);
  const [assistantAssignments, setAssistantAssignments] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadWarning, setLoadWarning] = useState('');

  const load = useCallback(async () => {
    if (!driverId) {
      setDriver(null); setVehicles([]); setLicenses([]); setDocuments([]);
      setViolations([]); setArchiveDocs([]); setTransfers([]); setAssistantAssignments([]);
      return;
    }
    setLoading(true);
    setLoadError('');
    setLoadWarning('');
    try {
      const [driverResult, vehicleResult] = await Promise.all([
        supabase.from('drivers').select('*').eq('id', driverId).maybeSingle(),
        supabase.from('vehicles').select('*').eq('driver_id', driverId),
      ]);
      if (driverResult.error || vehicleResult.error) throw driverResult.error ?? vehicleResult.error;
      const linkedVehicles = (vehicleResult.data ?? []) as Row[];
      const vehicleIds = linkedVehicles.map(vehicle => vehicle.id);
      let archiveQuery = supabase.from('archive_documents').select('*, drivers(name), vehicles(plate, model)');
      archiveQuery = vehicleIds.length
        ? archiveQuery.or('driver_id.eq.' + driverId + ',vehicle_id.in.(' + vehicleIds.join(',') + ')')
        : archiveQuery.eq('driver_id', driverId);
      if (!driverResult.data) throw new Error('driver not found');
      const [licenseResult, documentResult, violationResult, archiveResult, transferResult, assistantResult] = await Promise.all([
        supabase.from('licenses').select('*').eq('driver_id', driverId).order('created_at', { ascending: false }),
        supabase.from('documents').select('*').eq('driver_id', driverId).order('created_at', { ascending: false }),
        supabase.from('violations').select('*').eq('driver_id', driverId).order('created_at', { ascending: false }),
        archiveQuery.order('created_at', { ascending: false }),
        supabase.from('vehicle_ownership_transfers').select('*').or('previous_driver_id.eq.' + driverId + ',new_driver_id.eq.' + driverId).order('effective_on', { ascending: false }).limit(100),
        supabase.from('vehicle_assistant_drivers').select('*').eq('driver_id', driverId).order('valid_from', { ascending: false }).limit(100),
      ]);
      const optionalResults = [
        ['پروانه‌ها', licenseResult], ['مدارک تکمیلی', documentResult], ['تخلفات', violationResult],
        ['اسناد بایگانی', archiveResult], ['سوابق انتقال مالکیت', transferResult], ['سوابق راننده کمکی', assistantResult],
      ] as const;
      const unavailable = optionalResults.filter(([, result]) => result.error).map(([label]) => label);
      setDriver((driverResult.data as Row | null) ?? null);
      setVehicles(linkedVehicles.sort((a, b) => rowNumber(a.taxi_row_no) - rowNumber(b.taxi_row_no)));
      setLicenses((licenseResult.data ?? []) as Row[]);
      setDocuments((documentResult.data ?? []) as Row[]);
      setViolations((violationResult.data ?? []) as Row[]);
      setArchiveDocs((archiveResult.data ?? []) as ArchiveDocument[]);
      setTransfers((transferResult.data ?? []) as Row[]);
      setAssistantAssignments((assistantResult.data ?? []) as Row[]);
      if (unavailable.length) setLoadWarning('برخی سوابق جانبی در دسترس نیستند: ' + unavailable.join('، ') + '. اطلاعات اصلی راننده و خودرو نمایش داده شده است.');
    } catch {
      setLoadError('دریافت پرونده کامل انجام نشد. ممکن است مهاجرت‌های بایگانی یا سطح دسترسی هنوز اعمال نشده باشد.');
      onNotify('دریافت پرونده راننده کامل نشد.', 'error');
    } finally {
      setLoading(false);
    }
  }, [driverId, onNotify]);

  useEffect(() => { void load(); }, [load]);

  const selectedLabel = useMemo(() => drivers.find(item => item.id === driverId)?.label ?? '', [drivers, driverId]);

  async function openArchiveFile(doc: ArchiveDocument) {
    const { data, error } = await supabase.storage.from(ARCHIVE_BUCKET).createSignedUrl(doc.file_path, 300);
    if (error || !data?.signedUrl) { onNotify('باز کردن مدرک انجام نشد.', 'error'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function openLicenseFile(row: Row) {
    const path = row.file_path;
    if (typeof path !== 'string' || !path) return;
    const { data, error } = await supabase.storage.from(LICENSE_FILES_BUCKET).createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { onNotify('باز کردن فایل پروانه انجام نشد.', 'error'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <section className="panel flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserRound size={19} className="text-brand-600"/>
          <div><h3 className="font-bold">پرونده یکپارچه راننده و خودرو</h3><p className="text-xs text-ink-600">اطلاعات هویتی، خودروها، پروانه‌ها، تخلفات و مدارک در یک نمای واحد</p></div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={!driverId || loading}><RefreshCw size={15}/> تازه‌سازی</button>
      </header>
      <label className="flex flex-col gap-1 text-sm md:max-w-md">انتخاب راننده
        <select className="field-input" value={driverId} onChange={event => setDriverId(event.target.value)}>
          <option value="">انتخاب راننده برای مشاهده پرونده</option>
          {drivers.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      {!driverId && <p className="text-sm text-ink-600">برای مشاهده سوابق، یک راننده را انتخاب کنید.</p>}
      {loading && <p className="text-sm text-ink-600">در حال گردآوری پرونده…</p>}
      {loadError && <p role="alert" className="text-sm text-error-600">{loadError}</p>}
      {loadWarning && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{loadWarning}</p>}
      {driverId && !loading && !loadError && driver && (
        <>
          <div className="rounded-xl border border-ink-100 p-3">
            <h4 className="mb-3 font-semibold">مشخصات راننده · {selectedLabel}</h4>
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <Info label="کد ملی" value={value(driver, 'national_code')}/>
              <Info label="شماره تماس" value={value(driver, 'phone')}/>
              <Info label="شماره گواهینامه" value={value(driver, 'license_number')}/>
              <Info label="خط / مسیر" value={value(driver, 'route')}/>
              <Info label="وضعیت پرونده" value={value(driver, 'status')}/>
              <Info label="نشانی" value={value(driver, 'address')}/>
            </div>
          </div>

          <div className="rounded-xl border border-ink-100 p-3">
            <h4 className="mb-3 flex items-center gap-2 font-semibold"><CarFront size={17}/> خودروهای مرتبط ({vehicles.length})</h4>
            {vehicles.length === 0 ? <p className="text-sm text-ink-600">خودروی فعالی به این راننده متصل نیست.</p> : <div className="grid gap-2 md:grid-cols-2">
              {vehicles.map(vehicle => <div key={vehicle.id} className="rounded-lg bg-ink-50 p-3 text-sm">
                <p className="font-semibold">{value(vehicle, 'plate')} · {value(vehicle, 'model')}</p>
                <p className="mt-1 text-ink-600">ردیف تاکسی: {value(vehicle, 'taxi_row_no')} · وضعیت: {value(vehicle, 'status')}</p>
                <p className="text-ink-600">بیمه تا: {date(vehicle.insurance_expires)} · معاینه فنی تا: {date(vehicle.inspection_expires)}</p>
              </div>)}
            </div>}
          </div>

          <Records title="پروانه‌ها" count={licenses.length}>
            {licenses.map(row => <Record key={row.id} title={String(row.kind ?? 'پروانه')} detail={'شماره: ' + value(row, 'number') + ' · وضعیت: ' + value(row, 'status')} dateText={'انقضا: ' + date(row.expires_on)} action={typeof row.file_path === 'string' && row.file_path ? <button className="btn-tiny" type="button" onClick={() => void openLicenseFile(row)}>مشاهده فایل</button> : null}/>)}
          </Records>
          <Records title="مدارک تکمیلی" count={documents.length}>
            {documents.map(row => <Record key={row.id} title={String(row.title ?? 'مدرک')} detail={'شماره: ' + value(row, 'number') + ' · وضعیت: ' + value(row, 'status')} dateText={'انقضا: ' + date(row.expires_on)}/>)}
          </Records>
          <Records title="تخلفات و رسیدگی‌ها" count={violations.length}>
            {violations.map(row => <Record key={row.id} title={String(row.kind ?? 'تخلف')} detail={'پلاک: ' + value(row, 'plate') + ' · وضعیت: ' + value(row, 'status')} dateText={date(row.recorded_on)}/>)}
          </Records>
          <Records title="اسناد بایگانی" count={archiveDocs.length}>
            {archiveDocs.map(doc => <Record key={doc.id} title={doc.title} detail={ARCHIVE_DOCUMENT_TYPE_LABELS[doc.document_type] + ' · ' + doc.file_name} dateText={date(doc.created_at)} action={<button className="btn-tiny" type="button" onClick={() => void openArchiveFile(doc)}>مشاهده فایل</button>}/>)}
          </Records>
          <Records title="سوابق راننده کمکی" count={assistantAssignments.length}>
            {assistantAssignments.map(row => <Record key={row.id} title={String(row.vehicle_plate_snapshot ?? 'خودرو')} detail={String(row.reason ?? 'راننده کمکی')} dateText={date(row.valid_from) + ' تا ' + (row.valid_to ? date(row.valid_to) : 'اکنون')}/>)}
          </Records>
          <Records title="سوابق انتقال مالکیت" count={transfers.length}>
            {transfers.map(row => <Record key={row.id} title={String(row.vehicle_plate_snapshot ?? 'خودرو')} detail={'راننده قبلی: ' + value(row, 'previous_driver_name_snapshot') + ' · راننده جدید: ' + value(row, 'new_driver_name_snapshot')} dateText={date(row.effective_on)}/>)}
          </Records>
        </>
      )}
      {driverId && !loading && !loadError && !driver && <p className="text-sm text-ink-600">پرونده راننده پیدا نشد.</p>}
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-ink-500">{label}</p><p className="mt-1 break-words">{value}</p></div>;
}
function Records({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return <div className="rounded-xl border border-ink-100 p-3"><h4 className="mb-2 flex items-center gap-2 font-semibold"><FileText size={16}/>{title}<span className="text-xs text-ink-500">({count})</span></h4>{count ? <div className="flex flex-col divide-y divide-ink-100">{children}</div> : <p className="text-sm text-ink-600">موردی ثبت نشده است.</p>}</div>;
}
function Record({ title, detail, dateText, action }: { title: string; detail: string; dateText: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><div className="min-w-0"><p className="font-medium">{title}</p><p className="text-xs text-ink-600">{detail} · {dateText}</p></div>{action}</div>;
}
