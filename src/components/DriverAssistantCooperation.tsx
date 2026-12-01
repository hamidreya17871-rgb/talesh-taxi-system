import { useCallback, useEffect, useState } from 'react';
import { UserRoundX, RefreshCw, Users } from 'lucide-react';
import { formatPersianDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type Vehicle = { id: string; plate: string | null; model: string | null };
type Assignment = {
  id: string; vehicle_id: string; driver_name_snapshot: string; vehicle_plate_snapshot: string;
  valid_from: string; reason: string | null;
};

export default function DriverAssistantCooperation({ profile }: { profile: Profile }) {
  const [rows, setRows] = useState<Array<{ vehicle: Vehicle; assignment: Assignment }>>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!profile.driver_id) { setRows([]); setLoading(false); return; }
    setLoading(true); setError('');
    const { data: vehicles, error: vehicleError } = await supabase
      .from('vehicles').select('id,plate,model').eq('driver_id', profile.driver_id);
    if (vehicleError) { setError('خودروی ثبت‌شده برای حساب شما دریافت نشد.'); setLoading(false); return; }
    const list = (vehicles ?? []) as Vehicle[];
    if (!list.length) { setRows([]); setLoading(false); return; }
    const { data: assignments, error: assignmentError } = await supabase
      .from('vehicle_assistant_drivers')
      .select('id,vehicle_id,driver_name_snapshot,vehicle_plate_snapshot,valid_from,reason')
      .in('vehicle_id', list.map(vehicle => vehicle.id)).is('valid_to', null);
    if (assignmentError) { setError('اطلاعات راننده کمکی دریافت نشد؛ ممکن است به‌روزرسانی پایگاه داده هنوز اجرا نشده باشد.'); setLoading(false); return; }
    const byId = new Map(list.map(vehicle => [vehicle.id, vehicle]));
    setRows((assignments ?? []).flatMap(item => {
      const vehicle = byId.get(item.vehicle_id);
      return vehicle ? [{ vehicle, assignment: item as Assignment }] : [];
    }));
    setLoading(false);
  }, [profile.driver_id]);

  useEffect(() => { void load(); }, [load]);

  async function end(assignment: Assignment) {
    if (!window.confirm('آیا از پایان همکاری این راننده کمکی با خودروی خود اطمینان دارید؟ سابقه همکاری حذف نمی‌شود.')) return;
    const reason = window.prompt('علت پایان همکاری را وارد کنید (اختیاری):', '')?.trim() ?? '';
    setBusyId(assignment.id); setNotice('');
    const { error: rpcError } = await supabase.rpc('end_vehicle_assistant_driver', {
      p_assignment_id: assignment.id, p_end_reason: reason || null,
    });
    setBusyId('');
    if (rpcError) { setError('ثبت پایان همکاری انجام نشد. لطفاً اتصال و دسترسی حساب را بررسی کنید.'); return; }
    setNotice('پایان همکاری ثبت شد و در سوابق سازمان باقی می‌ماند.');
    await load();
  }

  return <section className="panel flex flex-col gap-3">
    <header className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2"><Users size={19}/><div><h3 className="font-bold">راننده کمکی خودروی من</h3><p className="text-xs text-ink-600">راننده اصلی می‌تواند پایان همکاری را ثبت کند؛ سوابق حذف نمی‌شوند.</p></div></div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={14}/> تازه‌سازی</button>
    </header>
    {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-brand-50 p-2 text-sm text-brand-800">{notice}</p>}
    {loading && <p className="text-sm text-ink-600">در حال دریافت اطلاعات…</p>}
    {!loading && !error && rows.length === 0 && <p className="text-sm text-ink-600">برای خودروی شما راننده کمکی فعالی ثبت نشده است.</p>}
    {rows.map(({ vehicle, assignment }) => <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink-100 p-3">
      <div className="text-sm">
        <p className="font-semibold">{vehicle.plate ?? assignment.vehicle_plate_snapshot} · {vehicle.model ?? '—'}</p>
        <p>راننده کمکی: {assignment.driver_name_snapshot}</p>
        <p className="text-xs text-ink-600">شروع همکاری: {formatPersianDate(assignment.valid_from)}</p>
      </div>
      <button type="button" className="btn btn-secondary" disabled={busyId === assignment.id} onClick={() => void end(assignment)}>
        <UserRoundX size={15}/>{busyId === assignment.id ? 'در حال ثبت…' : 'اعلام پایان همکاری'}
      </button>
    </div>)}
  </section>;
}
