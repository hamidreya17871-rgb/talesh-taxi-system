import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, UserRoundCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type ReportRow = { id: string; taxi_identifier: string; accused_driver_name: string | null; violation_type: string; status: string };
type DriverRow = { id: string; name: string | null; phone: string | null };

export default function LineViolationDriverAssignmentPanel({ profile }: { profile: Profile }) {
  const canAssign = profile.role === 'manager' || profile.role === 'admin'
    || (profile.role === 'expert' && profile.is_active && profile.approval_status === 'approved' && !profile.is_disciplinary_committee);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!canAssign) return;
    const [reportResult, driverResult] = await Promise.all([
      supabase.from('line_violation_reports').select('id,taxi_identifier,accused_driver_name,violation_type,status')
        .is('accused_driver_id', null).not('status', 'in', '("رأی صادر شد - در انتظار تأیید مدیر","تأیید نهایی رأی","مختومه")')
        .order('created_at', { ascending: false }).limit(200),
      supabase.from('drivers').select('id,name,phone').order('name', { ascending: true }).limit(1000),
    ]);
    if (reportResult.error || driverResult.error) { setError('دریافت گزارش‌ها یا فهرست رانندگان انجام نشد.'); return; }
    setError(''); setReports((reportResult.data ?? []) as ReportRow[]); setDrivers((driverResult.data ?? []) as DriverRow[]);
  }, [canAssign]);
  useEffect(() => { void load(); }, [load]);

  async function assign(row: ReportRow) {
    const driverId = selected[row.id];
    const note = (notes[row.id] ?? '').trim();
    if (!driverId) { setError('راننده را انتخاب کنید.'); return; }
    if (note.length < 5) { setError('مبنای شناسایی راننده حداقل ۵ نویسه باشد.'); return; }
    setBusy(row.id); setError('');
    const { error: rpcError } = await supabase.rpc('assign_line_violation_accused_driver', {
      p_case_id: row.id, p_driver_id: driverId, p_assignment_note: note,
    });
    setBusy(null);
    if (rpcError) { setError('انتساب راننده انجام نشد؛ حساب راننده باید فعال و تأییدشده باشد.'); return; }
    await load();
  }
  if (!canAssign) return null;
  return (
    <section className="panel flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><UserRoundCheck size={19} className="text-brand-600" /><div><h3 className="font-bold">تعیین راننده پرونده‌های تخلف</h3><p className="text-xs text-ink-600">انتساب فقط با دلیل ثبت‌شده و حساب فعال راننده انجام می‌شود</p></div></div><button className="btn btn-secondary" type="button" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button></div>
      {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
      {reports.length === 0 && <p className="text-sm text-ink-600">پرونده فاقد انتساب راننده وجود ندارد.</p>}
      {reports.map(row => <article key={row.id} className="flex flex-col gap-2 border-t border-ink-100 pt-3 first:border-0 first:pt-0"><strong className="text-sm">{row.violation_type} · تاکسی {row.taxi_identifier}</strong><p className="text-xs text-ink-600">نام درج‌شده در گزارش: {row.accused_driver_name || 'ثبت نشده'} · وضعیت: {row.status}</p><label className="text-xs text-ink-600">راننده دارای حساب فعال<select className="field-input mt-1" value={selected[row.id] ?? ''} onChange={e => setSelected(old => ({ ...old, [row.id]: e.target.value }))}><option value="">انتخاب راننده</option>{drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name || 'بدون نام'}{driver.phone ? ' · ' + driver.phone : ''}</option>)}</select></label><label className="text-xs text-ink-600">مبنای شناسایی / تطبیق با مستندات<textarea className="field-input mt-1" rows={2} maxLength={1000} value={notes[row.id] ?? ''} onChange={e => setNotes(old => ({ ...old, [row.id]: e.target.value }))} /></label><button className="btn self-start" type="button" disabled={busy === row.id} onClick={() => void assign(row)}>{busy === row.id ? 'در حال ثبت…' : 'ثبت انتساب راننده'}</button></article>)}
    </section>
  );
}
