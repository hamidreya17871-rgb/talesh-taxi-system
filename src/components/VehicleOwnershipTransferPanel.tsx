import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeftRight, History, RefreshCw, Save } from 'lucide-react';
import { formatPersianDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { ArchiveOwnerOption } from '@/components/ArchiveUploadModal';

type Transfer = {
  id: string;
  vehicle_id: string;
  vehicle_plate_snapshot: string;
  vehicle_model_snapshot: string | null;
  previous_driver_name_snapshot: string | null;
  new_driver_name_snapshot: string;
  effective_on: string;
  document_reference: string | null;
  reason: string | null;
  created_at: string;
};

type Props = {
  drivers: ArchiveOwnerOption[];
  vehicles: ArchiveOwnerOption[];
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

function localToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

export default function VehicleOwnershipTransferPanel({ drivers, vehicles, onNotify }: Props) {
  const [vehicleId, setVehicleId] = useState('');
  const [newDriverId, setNewDriverId] = useState('');
  const [effectiveOn, setEffectiveOn] = useState(localToday);
  const [documentReference, setDocumentReference] = useState('');
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase
      .from('vehicle_ownership_transfers')
      .select('id,vehicle_id,vehicle_plate_snapshot,vehicle_model_snapshot,previous_driver_name_snapshot,new_driver_name_snapshot,effective_on,document_reference,reason,created_at')
      .order('effective_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(300);
    setLoading(false);
    if (queryError) {
      setError('تاریخچه انتقال دریافت نشد؛ مهاجرت ثبت انتقال مالکیت باید روی پایگاه داده اجرا شود.');
      return;
    }
    setHistory((data ?? []) as Transfer[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!vehicleId || !newDriverId || !effectiveOn) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc('record_vehicle_ownership_transfer', {
      p_vehicle_id: vehicleId,
      p_new_driver_id: newDriverId,
      p_effective_on: effectiveOn,
      p_document_reference: documentReference.trim() || null,
      p_reason: reason.trim() || null,
    });
    setBusy(false);
    if (saveError) {
      onNotify(saveError.message.includes('already linked') ? 'این راننده هم‌اکنون به همین خودرو متصل است.' : 'ثبت انتقال انجام نشد؛ اطلاعات خودرو، راننده و سطح دسترسی را بررسی کنید.', 'error');
      return;
    }
    setVehicleId('');
    setNewDriverId('');
    setEffectiveOn(localToday());
    setDocumentReference('');
    setReason('');
    onNotify('انتقال ثبت شد؛ مالک قبلی و سابقه خطوط حفظ شده‌اند.');
    await load();
  }

  return (
    <section className="panel flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowLeftRight size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">ثبت انتقال مالکیت / تغییر راننده خودرو</h3>
            <p className="text-xs text-ink-600">اطلاعات قبلی حذف نمی‌شود؛ نام راننده قبلی و جدید در تاریخچه ثابت می‌ماند.</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15}/> تازه‌سازی</button>
      </header>

      <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">خودرو
          <select className="field-input" required value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
            <option value="">انتخاب خودرو</option>
            {vehicles.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">راننده / مالک جدید
          <select className="field-input" required value={newDriverId} onChange={event => setNewDriverId(event.target.value)}>
            <option value="">انتخاب راننده جدید</option>
            {drivers.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">تاریخ مؤثر انتقال
          <input className="field-input" type="date" required value={effectiveOn} onChange={event => setEffectiveOn(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">شماره سند / نامه انتقال (اختیاری)
          <input className="field-input" maxLength={100} value={documentReference} onChange={event => setDocumentReference(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm md:col-span-2">علت یا توضیحات (اختیاری)
          <textarea className="field-input" rows={2} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />
        </label>
        <div className="md:col-span-2">
          <button type="submit" className="btn" disabled={busy || !vehicleId || !newDriverId || !effectiveOn}><Save size={15}/>{busy ? 'در حال ثبت…' : 'ثبت انتقال و نگهداری سوابق'}</button>
        </div>
      </form>

      <div className="flex items-center gap-2 font-semibold"><History size={17}/> تاریخچه انتقال مالکیت</div>
      {loading && <p className="text-sm text-ink-600">در حال دریافت سوابق…</p>}
      {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
      {!loading && !error && history.length === 0 && <p className="text-sm text-ink-600">هنوز انتقالی ثبت نشده است.</p>}
      {!loading && history.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead><tr className="border-b border-ink-200 text-right"><th className="p-2">خودرو</th><th className="p-2">راننده قبلی</th><th className="p-2">راننده جدید</th><th className="p-2">تاریخ انتقال</th><th className="p-2">شماره سند</th><th className="p-2">توضیحات</th></tr></thead>
            <tbody>{history.map(item => (
              <tr key={item.id} className="border-b border-ink-100">
                <td className="p-2">{item.vehicle_plate_snapshot}{item.vehicle_model_snapshot ? ' · ' + item.vehicle_model_snapshot : ''}</td>
                <td className="p-2">{item.previous_driver_name_snapshot || 'ثبت نشده'}</td>
                <td className="p-2">{item.new_driver_name_snapshot}</td>
                <td className="p-2 whitespace-nowrap">{formatPersianDate(item.effective_on)}</td>
                <td className="p-2">{item.document_reference || '—'}</td>
                <td className="p-2">{item.reason || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
