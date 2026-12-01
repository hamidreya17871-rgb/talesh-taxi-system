import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { History, RefreshCw, UserRoundPlus } from 'lucide-react';
import type { Profile } from '@/lib/staff';
import { supabase } from '@/lib/supabase';

type Driver = { id: string; name: string | null };
type Vehicle = { id: string; plate: string | null; model: string | null; driver_id: string | null };
type Assignment = {
  id: string; vehicle_id: string; driver_id: string; valid_from: string; valid_to: string | null;
  reason: string | null; vehicle_plate_snapshot: string; vehicle_model_snapshot: string | null; driver_name_snapshot: string;
};

export default function AssistantDriversPanel({ profile, onNotify }: {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}) {
  const canManage = profile.role === 'manager' || profile.role === 'expert' || profile.role === 'admin';
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [history, setHistory] = useState<Assignment[]>([]);
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const [h, d, v] = await Promise.all([
      supabase.from('vehicle_assistant_driver_history')
        .select('id,vehicle_id,driver_id,valid_from,valid_to,reason,vehicle_plate_snapshot,vehicle_model_snapshot,driver_name_snapshot')
        .order('valid_from', { ascending: false }).limit(500),
      canManage ? supabase.from('drivers').select('id,name').order('name') : Promise.resolve({ data: [], error: null }),
      canManage ? supabase.from('vehicles').select('id,plate,model,driver_id').order('plate') : Promise.resolve({ data: [], error: null }),
    ]);
    setLoading(false);
    if (h.error || d.error || v.error) {
      setError('سوابق راننده کمکی دریافت نشد؛ مهاجرت این بخش باید روی پایگاه داده اجرا شود.');
      return;
    }
    setHistory((h.data ?? []) as Assignment[]);
    setDrivers((d.data ?? []) as Driver[]);
    setVehicles((v.data ?? []) as Vehicle[]);
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !vehicleId || !driverId) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc('set_vehicle_assistant_driver', {
      p_vehicle_id: vehicleId, p_driver_id: driverId, p_reason: reason.trim() || null,
    });
    setBusy(false);
    if (saveError) {
      const message = saveError.message.includes('primary driver') ? 'راننده اصلی خودرو یا راننده اصلی خودروی دیگری را نمی‌توان به‌عنوان راننده کمکی انتخاب کرد.'
        : saveError.message.includes('already assigned') ? 'این راننده کمکی در حال حاضر به خودروی دیگری تخصیص دارد.'
        : 'ثبت راننده کمکی انجام نشد؛ خودرو، راننده و سطح دسترسی را بررسی کنید.';
      onNotify(message, 'error'); return;
    }
    setDriverId(''); setReason('');
    onNotify('راننده کمکی ثبت شد و سوابق قبلی حفظ گردید.');
    await load();
  }

  async function closeCurrent(vehicle: Vehicle) {
    if (!window.confirm('تخصیص راننده کمکی این خودرو پایان یابد؟ سابقه حذف نخواهد شد.')) return;
    setBusy(true);
    const { error: closeError } = await supabase.rpc('set_vehicle_assistant_driver', {
      p_vehicle_id: vehicle.id, p_driver_id: null, p_reason: 'پایان تخصیص توسط کارشناس سازمان',
    });
    setBusy(false);
    if (closeError) { onNotify('پایان تخصیص انجام نشد.', 'error'); return; }
    onNotify('تخصیص پایان یافت؛ تاریخچه محفوظ است.');
    await load();
  }

  const activeByVehicle = new Map<string, Assignment>();
  for (const item of history) if (!item.valid_to && !activeByVehicle.has(item.vehicle_id)) activeByVehicle.set(item.vehicle_id, item);

  return <section className="panel flex flex-col gap-4">
    <header className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2"><UserRoundPlus size={19}/><div><h3 className="font-bold">مدیریت راننده کمکی</h3><p className="text-xs text-ink-600">تخصیص راننده دوم به خودرو، مستقل از راننده اصلی و همراه با تاریخچه</p></div></div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15}/> تازه‌سازی</button>
    </header>
    {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
    {canManage && <form onSubmit={save} className="grid gap-3 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">خودرو
        <select className="field-input" required value={vehicleId} onChange={e => setVehicleId(e.target.value)}>
          <option value="">انتخاب خودرو</option>
          {vehicles.map(v => <option key={v.id} value={v.id}>{v.plate ?? 'بدون پلاک'}{v.model ? ' · ' + v.model : ''}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">راننده کمکی
        <select className="field-input" required value={driverId} onChange={e => setDriverId(e.target.value)}>
          <option value="">انتخاب راننده کمکی</option>
          {drivers.filter(d => d.id !== vehicles.find(v => v.id === vehicleId)?.driver_id).map(d => <option key={d.id} value={d.id}>{d.name ?? 'بدون نام'}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm md:col-span-2">علت یا توضیح (اختیاری)
        <input className="field-input" maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      <div className="md:col-span-2"><button type="submit" className="btn" disabled={busy || !vehicleId || !driverId}>ثبت راننده کمکی</button></div>
    </form>}
    <div className="flex items-center gap-2 font-semibold"><History size={17}/> وضعیت فعلی و سوابق</div>
    {loading && <p className="text-sm text-ink-600">در حال دریافت سوابق…</p>}
    {!loading && history.length === 0 && !error && <p className="text-sm text-ink-600">هنوز راننده کمکی ثبت نشده است.</p>}
    {!loading && vehicles.map(vehicle => {
      const active = activeByVehicle.get(vehicle.id);
      if (!active && !canManage) return null;
      return <div key={vehicle.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-100 p-3 text-sm">
        <div><p className="font-semibold">{vehicle.plate ?? 'خودرو بدون پلاک'} · {vehicle.model ?? '—'}</p>
          <p className="text-ink-600">{active ? 'راننده کمکی: ' + active.driver_name_snapshot : 'راننده کمکی فعال ندارد'}</p>
          {active && <p className="text-xs text-ink-500">شروع: {new Date(active.valid_from).toLocaleDateString('fa-IR')}</p>}
        </div>
        {canManage && active && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void closeCurrent(vehicle)}>پایان تخصیص</button>}
      </div>;
    })}
    {!loading && history.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
      <thead><tr className="border-b border-ink-200 text-right"><th className="p-2">خودرو</th><th className="p-2">راننده کمکی</th><th className="p-2">شروع</th><th className="p-2">پایان</th><th className="p-2">توضیح</th></tr></thead>
      <tbody>{history.map(item => <tr key={item.id} className="border-b border-ink-100"><td className="p-2">{item.vehicle_plate_snapshot}</td><td className="p-2">{item.driver_name_snapshot}</td><td className="p-2 whitespace-nowrap">{new Date(item.valid_from).toLocaleDateString('fa-IR')}</td><td className="p-2 whitespace-nowrap">{item.valid_to ? new Date(item.valid_to).toLocaleDateString('fa-IR') : 'فعال'}</td><td className="p-2">{item.reason || '—'}</td></tr>)}</tbody>
    </table></div>}
  </section>;
}
