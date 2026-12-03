import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CarFront, FileText, RefreshCw } from 'lucide-react';
import { ARCHIVE_BUCKET, ARCHIVE_DOCUMENT_TYPE_LABELS, type ArchiveDocument } from '@/lib/archive';
import { formatPersianDate } from '@/lib/format';
import VehicleAssistantDrivers from '@/components/VehicleAssistantDrivers';
import type { ArchiveOwnerOption } from '@/components/ArchiveUploadModal';
import type { Profile } from '@/lib/staff';
import { supabase } from '@/lib/supabase';

type Row = Record<string, unknown> & { id: string };
type Vehicle = Row & { plate: string | null; model: string | null; taxi_row_no: string | null; driver_id: string | null };
type Props = { drivers: ArchiveOwnerOption[]; profile: Profile; onNotify: (message: string, kind?: 'success' | 'error') => void };

function show(value: unknown): string {
  return value === null || value === undefined || value === '' ? '—' : String(value);
}
function rowNumber(value: unknown): number {
  const normalized = String(value ?? '').replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[^0-9.-]/g, '');
  const parsed = Number(normalized);
  return normalized && Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}
function date(value: unknown): string {
  return typeof value === 'string' && value ? formatPersianDate(value) : '—';
}

export default function VehicleDossier({ drivers, profile, onNotify }: Props) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleId, setVehicleId] = useState('');
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [driver, setDriver] = useState<Row | null>(null);
  const [assignments, setAssignments] = useState<Row[]>([]);
  const [transfers, setTransfers] = useState<Row[]>([]);
  const [documents, setDocuments] = useState<ArchiveDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadWarning, setLoadWarning] = useState('');

  const loadVehicles = useCallback(async () => {
    const { data, error } = await supabase.from('vehicles').select('*');
    if (error) {
      onNotify('فهرست خودروها دریافت نشد.', 'error');
      return;
    }
    const ordered = ((data ?? []) as Vehicle[]).sort((a, b) => rowNumber(a.taxi_row_no) - rowNumber(b.taxi_row_no));
    setVehicles(ordered);
  }, [onNotify]);

  useEffect(() => { void loadVehicles(); }, [loadVehicles]);

  const load = useCallback(async () => {
    if (!vehicleId) {
      setVehicle(null); setDriver(null); setAssignments([]); setTransfers([]); setDocuments([]);
      return;
    }
    setLoading(true);
    setLoadError('');
    setLoadWarning('');
    try {
      const vehicleResult = await supabase.from('vehicles').select('*').eq('id', vehicleId).maybeSingle();
      if (vehicleResult.error) throw vehicleResult.error;
      if (!vehicleResult.data) throw new Error('vehicle not found');
      const selected = vehicleResult.data as Vehicle;
      const [driverResult, assignmentResult, transferResult, archiveResult] = await Promise.all([
        selected.driver_id
          ? supabase.from('drivers').select('*').eq('id', selected.driver_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase.from('taxi_line_assignments').select('*').eq('vehicle_id', vehicleId).order('valid_from', { ascending: false }).limit(100),
        supabase.from('vehicle_ownership_transfers').select('*').eq('vehicle_id', vehicleId).order('effective_on', { ascending: false }).order('created_at', { ascending: false }).limit(100),
        supabase.from('archive_documents').select('*, drivers(name), vehicles(plate, model)').eq('vehicle_id', vehicleId).is('archived_at', null).order('created_at', { ascending: false }),
      ]);
      const optionalResults = [
        ['اطلاعات راننده', driverResult], ['سوابق خطوط', assignmentResult],
        ['سوابق انتقال مالکیت', transferResult], ['اسناد بایگانی', archiveResult],
      ] as const;
      const unavailable = optionalResults.filter(([, result]) => result.error).map(([label]) => label);
      setVehicle(selected);
      setDriver((driverResult.data as Row | null) ?? null);
      setAssignments((assignmentResult.data ?? []) as Row[]);
      setTransfers((transferResult.data ?? []) as Row[]);
      setDocuments((archiveResult.data ?? []) as ArchiveDocument[]);
      if (unavailable.length) setLoadWarning('برخی بخش‌های پرونده در دسترس نیستند: ' + unavailable.join('، ') + '. مشخصات اصلی خودرو نمایش داده شده است.');
    } catch {
      setLoadError('پرونده خودرو کامل دریافت نشد. دسترسی یا اجرای مهاجرت‌های خطوط، انتقال مالکیت و بایگانی را بررسی کنید.');
      onNotify('دریافت پرونده خودرو کامل نشد.', 'error');
    } finally {
      setLoading(false);
    }
  }, [vehicleId, onNotify]);

  useEffect(() => { void load(); }, [load]);

  const selectedLabel = useMemo(() => vehicle ? [vehicle.plate, vehicle.model].filter(Boolean).join(' · ') : '', [vehicle]);

  async function openDocument(doc: ArchiveDocument) {
    const { data, error } = await supabase.storage.from(ARCHIVE_BUCKET).createSignedUrl(doc.file_path, 300);
    if (error || !data?.signedUrl) { onNotify('باز کردن مدرک خودرو انجام نشد.', 'error'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <section className="panel flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CarFront size={19} className="text-brand-600"/>
          <div><h3 className="font-bold">پرونده یکپارچه خودرو</h3><p className="text-xs text-ink-600">مشخصات خودرو، راننده فعلی، خطوط، انتقال مالکیت و اسناد</p></div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { void loadVehicles(); void load(); }} disabled={!vehicleId || loading}><RefreshCw size={15}/> تازه‌سازی</button>
      </header>
      <label className="flex flex-col gap-1 text-sm md:max-w-md">انتخاب خودرو
        <select className="field-input" value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
          <option value="">انتخاب خودرو برای مشاهده پرونده</option>
          {vehicles.map(item => <option key={item.id} value={item.id}>ردیف {show(item.taxi_row_no)} · {item.plate ?? 'بدون پلاک'} · {item.model ?? 'بدون مدل'}</option>)}
        </select>
      </label>
      {!vehicleId && <p className="text-sm text-ink-600">خودروها بر اساس ردیف تاکسی از کم به زیاد مرتب شده‌اند.</p>}
      {loading && <p className="text-sm text-ink-600">در حال گردآوری پرونده…</p>}
      {loadError && <p role="alert" className="text-sm text-error-600">{loadError}</p>}
      {loadWarning && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{loadWarning}</p>}
      {vehicleId && !loading && !loadError && vehicle && <>
        <div className="rounded-xl border border-ink-100 p-3">
          <h4 className="mb-3 font-semibold">مشخصات خودرو · {selectedLabel}</h4>
          <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Info label="ردیف تاکسی" value={show(vehicle.taxi_row_no)}/>
            <Info label="پلاک" value={show(vehicle.plate)}/>
            <Info label="نوع / مدل خودرو" value={show(vehicle.model)}/>
            <Info label="سال ساخت" value={show(vehicle.year)}/>
            <Info label="وضعیت" value={show(vehicle.status)}/>
            <Info label="بیمه تا" value={date(vehicle.insurance_expires)}/>
            <Info label="معاینه فنی تا" value={date(vehicle.inspection_expires)}/>
            <Info label="توضیحات" value={show(vehicle.notes)}/>
          </div>
        </div>
        <div className="rounded-xl border border-ink-100 p-3">
          <h4 className="mb-2 font-semibold">راننده فعلی</h4>
          {driver ? <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Info label="نام راننده" value={show(driver.name)}/>
            <Info label="کد ملی" value={show(driver.national_code)}/>
            <Info label="شماره تماس" value={show(driver.phone)}/>
            <Info label="شماره گواهینامه" value={show(driver.license_number)}/>
            <Info label="وضعیت راننده" value={show(driver.status)}/>
          </div> : <p className="text-sm text-ink-600">راننده‌ای به این خودرو متصل نیست.</p>}
        </div>
        <VehicleAssistantDrivers vehicleId={vehicle.id} primaryDriverId={vehicle.driver_id} drivers={drivers} profile={profile} onNotify={onNotify} />
        <Records title="سوابق خطوط و ایستگاه‌ها" count={assignments.length}>
          {assignments.map(row => <Record key={row.id} title={show(row.line_name_snapshot)} detail={'کد خط: ' + show(row.line_code_snapshot) + ' · راننده: ' + show(row.driver_name_snapshot)} dateText={date(row.valid_from) + ' تا ' + (row.valid_to ? date(row.valid_to) : 'اکنون')}/>)}
        </Records>
        <Records title="سوابق انتقال مالکیت و راننده" count={transfers.length}>
          {transfers.map(row => <Record key={row.id} title={show(row.vehicle_plate_snapshot) + ' · ' + show(row.vehicle_model_snapshot)} detail={'راننده قبلی: ' + show(row.previous_driver_name_snapshot) + ' · راننده جدید: ' + show(row.new_driver_name_snapshot) + ' · سند: ' + show(row.document_reference)} dateText={date(row.effective_on)}/>)}
        </Records>
        <Records title="اسناد و مدارک خودرو" count={documents.length}>
          {documents.map(doc => <Record key={doc.id} title={doc.title} detail={ARCHIVE_DOCUMENT_TYPE_LABELS[doc.document_type] + ' · ' + doc.file_name} dateText={date(doc.created_at)} action={<button className="btn-tiny" type="button" onClick={() => void openDocument(doc)}>مشاهده فایل</button>}/>)}
        </Records>
      </>}
      {vehicleId && !loading && !loadError && !vehicle && <p className="text-sm text-ink-600">پرونده خودرو پیدا نشد.</p>}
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
