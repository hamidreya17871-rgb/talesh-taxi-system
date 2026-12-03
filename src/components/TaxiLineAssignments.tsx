import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { History, RefreshCw, Route, Send } from 'lucide-react';
import type { Profile } from '@/lib/staff';
import { supabase } from '@/lib/supabase';

type DriverOption = { id: string; name: string };
type VehicleOption = { id: string; plate: string; model: string | null; driver_id: string | null };
type LineOption = { id: string; name: string; code: string };
type Assignment = {
  id: string; driver_id: string; vehicle_id: string; line_id: string;
  valid_from: string; valid_to: string | null; reason: string | null;
  driver_name_snapshot: string; vehicle_plate_snapshot: string; vehicle_model_snapshot: string | null;
  line_code_snapshot: string; line_name_snapshot: string;
};

export default function TaxiLineAssignments({ profile, onNotify }: {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}) {
  const canManage = profile.role === 'manager' || profile.role === 'admin' || (profile.role === 'expert' && !profile.is_disciplinary_committee);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [lines, setLines] = useState<LineOption[]>([]);
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [lineId, setLineId] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const historyRequest = supabase.from('taxi_line_assignments')
      .select('id,driver_id,vehicle_id,line_id,valid_from,valid_to,reason,driver_name_snapshot,vehicle_plate_snapshot,vehicle_model_snapshot,line_code_snapshot,line_name_snapshot')
      .order('valid_from', { ascending: false });
    const [history, driverOptions, vehicleOptions, lineOptions] = await Promise.all([
      historyRequest,
      canManage ? supabase.from('drivers').select('id,name').order('name') : Promise.resolve({ data: [], error: null }),
      canManage ? supabase.from('vehicles').select('id,plate,model,driver_id').order('plate') : Promise.resolve({ data: [], error: null }),
      canManage ? supabase.from('taxi_lines').select('id,name,code').eq('is_active', true).order('code') : Promise.resolve({ data: [], error: null }),
    ]);
    setLoading(false);
    // Keep the driver/vehicle/line selectors independent from assignment history.
    // A missing history migration must not blank the driver dropdown.
    setDrivers((driverOptions.data ?? []) as DriverOption[]);
    setVehicles((vehicleOptions.data ?? []) as VehicleOption[]);
    setLines((lineOptions.data ?? []) as LineOption[]);
    setAssignments((history.data ?? []) as Assignment[]);
    const problems: string[] = [];
    if (driverOptions.error) problems.push('فهرست رانندگان: سطح دسترسی یا سیاست خواندن جدول رانندگان');
    if (vehicleOptions.error) problems.push('فهرست خودروها: سطح دسترسی یا سیاست خواندن جدول خودروها');
    if (lineOptions.error) problems.push('فهرست خطوط: مهاجرت مدیریت خطوط یا سطح دسترسی');
    if (history.error) problems.push('تاریخچه تخصیص: مهاجرت تخصیص خطوط هنوز روی پایگاه داده اجرا نشده است');
    setError(problems.length ? 'بعضی اطلاعات بارگذاری نشدند؛ ' + problems.join('؛ ') + '. فهرست‌هایی که با موفقیت دریافت شده‌اند همچنان قابل انتخاب هستند.' : '');
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !driverId || !vehicleId || !lineId || !selectedVehicle || selectedVehicle.driver_id !== driverId) return;
    setBusy(true);
    const { error: assignError } = await supabase.rpc('assign_vehicle_to_taxi_line', {
      p_driver_id: driverId,
      p_vehicle_id: vehicleId,
      p_line_id: lineId,
      p_reason: reason.trim() || null,
    });
    setBusy(false);
    if (assignError) {
      onNotify(assignError.message.includes('current assignment') ? 'تخصیص قبلی معتبر نیست؛ با مدیر سامانه تماس بگیرید.' : 'تخصیص خط ثبت نشد؛ ارتباط راننده، خودرو و خط را بررسی کنید.', 'error');
      return;
    }
    setReason('');
    onNotify('تخصیص جدید ثبت شد و سابقه قبلی حفظ گردید.');
    await load();
  }

  const selectedVehicle = vehicles.find(vehicle => vehicle.id === vehicleId);
  const driverMatchesVehicle = Boolean(selectedVehicle?.driver_id && selectedVehicle.driver_id === driverId);

  return <section className="panel flex flex-col gap-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2"><Route size={19}/><div><h2 className="font-bold">تخصیص راننده و خودرو به خط</h2><p className="text-xs text-ink-600">تغییر خط یا راننده، سابقه قبلی را حذف نمی‌کند.</p></div></div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15}/> تازه‌سازی سوابق</button>
    </header>
    {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
    {canManage && <form onSubmit={assign} className="grid gap-3 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">راننده
        <select className="field-input" required value={driverId} onChange={event => setDriverId(event.target.value)}>
          <option value="">انتخاب راننده</option>
          {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">خودرو
        <select className="field-input" required value={vehicleId} onChange={event => {
          const id = event.target.value;
          setVehicleId(id);
          const linked = vehicles.find(vehicle => vehicle.id === id)?.driver_id;
          if (linked) setDriverId(linked);
        }}>
          <option value="">انتخاب خودرو</option>
          {vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.plate}{vehicle.model ? ` · ${vehicle.model}` : ''}</option>)}
        </select>
      </label>
      {selectedVehicle && (driverMatchesVehicle
        ? <p className="text-xs text-ink-600 md:col-span-2">راننده ثبت‌شده خودرو انتخاب شده است. برای تغییر راننده، ابتدا از بخش «انتقال مالکیت / تغییر راننده خودرو» انتقال را ثبت کنید.</p>
        : <p role="alert" className="text-xs text-error-600 md:col-span-2">راننده انتخابی با راننده ثبت‌شده خودرو مطابقت ندارد. ابتدا انتقال مالکیت یا تغییر راننده را در بخش مربوط ثبت کنید؛ سپس تخصیص خط را انجام دهید.</p>)}
      <label className="flex flex-col gap-1 text-sm">خط فعال
        <select className="field-input" required value={lineId} onChange={event => setLineId(event.target.value)}>
          <option value="">انتخاب خط</option>
          {lines.map(line => <option key={line.id} value={line.id}>{line.code} · {line.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">علت تخصیص یا جابه‌جایی
        <input className="field-input" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="اختیاری"/>
      </label>
      <div className="md:col-span-2"><button type="submit" className="btn" disabled={busy || !driverId || !vehicleId || !lineId || !driverMatchesVehicle}><Send size={15}/>{busy ? 'در حال ثبت…' : 'ثبت تخصیص جدید و نگهداری سابقه'}</button></div>
    </form>}
    <div className="flex items-center gap-2 font-semibold"><History size={17}/> تاریخچه تخصیص‌ها</div>
    {loading && <p className="text-sm text-ink-600">در حال دریافت سوابق…</p>}
    {!loading && assignments.length === 0 && <p className="text-sm text-ink-600">هنوز تخصیصی ثبت نشده است.</p>}
    {!loading && assignments.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm">
      <thead><tr className="border-b border-ink-200 text-right"><th className="p-2">راننده</th><th className="p-2">خودرو</th><th className="p-2">خط</th><th className="p-2">شروع</th><th className="p-2">پایان</th><th className="p-2">علت</th></tr></thead>
      <tbody>{assignments.map(item => <tr key={item.id} className="border-b border-ink-100">
        <td className="p-2">{item.driver_name_snapshot}</td>
        <td className="p-2">{item.vehicle_plate_snapshot}{item.vehicle_model_snapshot ? ` · ${item.vehicle_model_snapshot}` : ''}</td>
        <td className="p-2">{item.line_code_snapshot} · {item.line_name_snapshot}</td>
        <td className="p-2 whitespace-nowrap">{new Date(item.valid_from).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</td>
        <td className="p-2 whitespace-nowrap">{item.valid_to ? new Date(item.valid_to).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }) : <span className="font-semibold text-green-700">فعال</span>}</td>
        <td className="p-2">{item.reason || '—'}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
