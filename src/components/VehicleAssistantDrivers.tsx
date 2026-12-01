import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { History, UserRoundPlus, RefreshCw, UserRoundX } from 'lucide-react';
import type { ArchiveOwnerOption } from '@/components/ArchiveUploadModal';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';

type Assignment = {
  id: string;
  driver_id: string;
  driver_name_snapshot: string;
  vehicle_plate_snapshot: string;
  valid_from: string;
  valid_to: string | null;
  reason: string | null;
  end_reason?: string | null;
};
type Props = {
  vehicleId: string;
  primaryDriverId: string | null;
  drivers: ArchiveOwnerOption[];
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

export default function VehicleAssistantDrivers({ vehicleId, primaryDriverId, drivers, profile, onNotify }: Props) {
  const canManage = ['manager', 'expert', 'admin'].includes(profile.role) && !(profile.role === 'expert' && profile.is_disciplinary_committee);
  const canEndAsPrimaryDriver = profile.role === 'driver' && Boolean(profile.driver_id) && profile.driver_id === primaryDriverId;
  const [history, setHistory] = useState<Assignment[]>([]);
  const [driverId, setDriverId] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!vehicleId) return;
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase.from('vehicle_assistant_drivers')
      .select('id,driver_id,driver_name_snapshot,vehicle_plate_snapshot,valid_from,valid_to,reason,end_reason')
      .eq('vehicle_id', vehicleId).order('valid_from', { ascending: false }).limit(100);
    setLoading(false);
    if (queryError) { setError('سوابق راننده کمکی دریافت نشد؛ مهاجرت مربوطه هنوز روی پایگاه داده اجرا نشده است.'); return; }
    setHistory((data ?? []) as Assignment[]);
  }, [vehicleId]);

  useEffect(() => { void load(); }, [load]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !driverId) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc('assign_vehicle_assistant_driver', {
      p_vehicle_id: vehicleId, p_driver_id: driverId, p_reason: reason.trim() || null,
    });
    setBusy(false);
    if (saveError) { onNotify('ثبت راننده کمکی انجام نشد؛ وضعیت راننده و دسترسی را بررسی کنید.', 'error'); return; }
    setDriverId(''); setReason('');
    onNotify('راننده کمکی ثبت شد و سابقه قبلی حفظ گردید.');
    await load();
  }

  async function end(assignmentId: string) {
    if (!window.confirm('همکاری راننده کمکی در این خودرو پایان یابد؟ سابقه حذف نخواهد شد.')) return;
    const endReason = window.prompt('علت پایان همکاری را وارد کنید (اختیاری):', '')?.trim() ?? '';
    setBusy(true);
    const { error: endError } = await supabase.rpc('end_vehicle_assistant_driver', { p_assignment_id: assignmentId, p_end_reason: endReason || null });
    setBusy(false);
    if (endError) { onNotify('پایان همکاری راننده کمکی ثبت نشد.', 'error'); return; }
    onNotify('همکاری پایان یافت؛ سابقه محفوظ است.');
    await load();
  }

  const active = history.find(item => !item.valid_to);
  const availableDrivers = drivers.filter(item => item.id !== primaryDriverId && !history.some(row => !row.valid_to && row.driver_id === item.id));

  return <section className="rounded-xl border border-ink-100 p-3 flex flex-col gap-3">
    <header className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2"><UserRoundPlus size={17}/><div><h4 className="font-semibold">راننده کمکی</h4><p className="text-xs text-ink-600">راننده کمکی مستقل از راننده اصلی ثبت می‌شود و سوابق تغییرات باقی می‌ماند.</p></div></div>
      <button type="button" className="btn-tiny" onClick={() => void load()} disabled={loading}><RefreshCw size={14}/> تازه‌سازی</button>
    </header>
    {active ? <div className="rounded-lg bg-ink-50 p-3 text-sm">
      <p className="font-semibold">{active.driver_name_snapshot}</p>
      <p className="text-xs text-ink-600">شروع همکاری: {formatPersianDate(active.valid_from)} · {active.reason || 'بدون توضیح'}</p>
      {(canManage || canEndAsPrimaryDriver) && <button type="button" className="btn-tiny btn-tiny-danger mt-2" disabled={busy} onClick={() => void end(active.id)}><UserRoundX size={14}/> پایان همکاری</button>}
    </div> : <p className="text-sm text-ink-600">راننده کمکی فعالی برای این خودرو ثبت نشده است.</p>}
    {canManage && !active && <form onSubmit={assign} className="grid gap-2 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">انتخاب راننده کمکی
        <select className="field-input" required value={driverId} onChange={event => setDriverId(event.target.value)}>
          <option value="">انتخاب راننده</option>
          {availableDrivers.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">علت / توضیح
        <input className="field-input" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="اختیاری"/>
      </label>
      <div className="md:col-span-2"><button type="submit" className="btn" disabled={busy || !driverId}><UserRoundPlus size={15}/>{busy ? 'در حال ثبت…' : 'ثبت راننده کمکی'}</button></div>
    </form>}
    <div className="flex items-center gap-2 text-sm font-semibold"><History size={16}/> تاریخچه رانندگان کمکی</div>
    {loading && <p className="text-sm text-ink-600">در حال دریافت…</p>}
    {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
    {!loading && history.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-sm">
      <thead><tr className="border-b border-ink-200 text-right"><th className="p-2">راننده</th><th className="p-2">شروع</th><th className="p-2">پایان</th><th className="p-2">توضیح تخصیص</th><th className="p-2">علت پایان همکاری</th></tr></thead>
      <tbody>{history.map(item => <tr key={item.id} className="border-b border-ink-100"><td className="p-2">{item.driver_name_snapshot}</td><td className="p-2 whitespace-nowrap">{formatPersianDate(item.valid_from)}</td><td className="p-2 whitespace-nowrap">{item.valid_to ? formatPersianDate(item.valid_to) : 'فعال'}</td><td className="p-2">{item.reason || '—'}</td><td className="p-2">{item.end_reason || '—'}</td></tr>)}</tbody>
    </table></div>}
  </section>;
}
