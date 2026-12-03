import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Save } from 'lucide-react';
import TaxiLineAssignments from '@/components/TaxiLineAssignments';
import type { Profile } from '@/lib/staff';
import { supabase } from '@/lib/supabase';

type Line = {
  id: string; code: string; name: string; origin: string; destination: string;
  operating_type: 'خطی' | 'گردشی' | 'ویژه'; capacity: number | null;
  is_active: boolean; notes: string | null;
  taxi_line_stations?: Station[];
};
type Station = { id: string; line_id: string; name: string; sequence_no: number; is_active: boolean };
type LineRow = Omit<Line, 'taxi_line_stations'> & { taxi_line_stations: Station[] | null };

type LineDraft = { code: string; name: string; origin: string; destination: string; operating_type: 'خطی' | 'گردشی' | 'ویژه'; capacity: string; notes: string };
const EMPTY: LineDraft = { code: '', name: '', origin: '', destination: '', operating_type: 'خطی', capacity: '', notes: '' };

export default function TaxiLinesPage({ profile, onNotify }: { profile: Profile; onNotify: (message: string, kind?: 'success' | 'error') => void }) {
  const canManage = profile.role === 'manager' || profile.role === 'admin' || (profile.role === 'expert' && !profile.is_disciplinary_committee);
  const [lines, setLines] = useState<Line[]>([]);
  const [assignmentCounts, setAssignmentCounts] = useState<Record<string, { drivers: number; vehicles: number }>>({});
  const [assignmentError, setAssignmentError] = useState('');
  const [draft, setDraft] = useState(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [stationDraft, setStationDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const [lineResult, assignmentResult] = await Promise.all([
      supabase.from('taxi_lines')
        .select('id,code,name,origin,destination,operating_type,capacity,is_active,notes,taxi_line_stations(id,line_id,name,sequence_no,is_active)')
        .order('code'),
      canManage
        ? supabase.from('taxi_line_assignments').select('line_id,driver_id,vehicle_id,drivers(status),vehicles(status)').is('valid_to', null)
        : Promise.resolve({ data: [], error: null }),
    ]);
    setLoading(false);
    if (lineResult.error) { setError('اطلاعات خطوط دریافت نشد. ابتدا مهاجرت مدیریت خطوط باید روی پایگاه داده اجرا شود.'); return; }
    setLines(((lineResult.data ?? []) as LineRow[]).map(line => ({ ...line, taxi_line_stations: [...(line.taxi_line_stations ?? [])].sort((a, b) => a.sequence_no - b.sequence_no) })));
    if (assignmentResult.error) {
      setAssignmentError('آمار رانندگان و خودروهای تخصیص‌یافته دریافت نشد. سطح دسترسی یا مهاجرت تخصیص خطوط را بررسی کنید.');
      setAssignmentCounts({});
    } else {
      setAssignmentError('');
      const counts: Record<string, { drivers: number; vehicles: number }> = {};
      for (const assignment of assignmentResult.data ?? []) {
        const driver = Array.isArray(assignment.drivers) ? assignment.drivers[0] : assignment.drivers;
        const vehicle = Array.isArray(assignment.vehicles) ? assignment.vehicles[0] : assignment.vehicles;
        const current = counts[assignment.line_id] ?? { drivers: 0, vehicles: 0 };
        if (driver?.status === 'فعال') current.drivers += 1;
        if (vehicle?.status === 'فعال') current.vehicles += 1;
        counts[assignment.line_id] = current;
      }
      setAssignmentCounts(counts);
    }
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  async function saveLine(event: FormEvent) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    const payload = { code: draft.code.trim(), name: draft.name.trim(), origin: draft.origin.trim(), destination: draft.destination.trim(), operating_type: draft.operating_type, capacity: draft.capacity ? Number(draft.capacity) : null, notes: draft.notes.trim() || null };
    const result = editing
      ? await supabase.from('taxi_lines').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', editing)
      : await supabase.from('taxi_lines').insert(payload);
    setBusy(false);
    if (result.error) { onNotify(result.error.code === '23505' ? 'کد خط تکراری است.' : 'ذخیره خط انجام نشد؛ اطلاعات و دسترسی را بررسی کنید.', 'error'); return; }
    setDraft(EMPTY); setEditing(null); onNotify('اطلاعات خط ذخیره شد'); await load();
  }

  function editLine(line: Line) {
    setEditing(line.id);
    setDraft({ code: line.code, name: line.name, origin: line.origin, destination: line.destination, operating_type: line.operating_type, capacity: line.capacity == null ? '' : String(line.capacity), notes: line.notes ?? '' });
  }

  async function addStation(line: Line) {
    const name = (stationDraft[line.id] ?? '').trim();
    if (!name || !canManage) return;
    const sequence_no = (line.taxi_line_stations?.reduce((max, station) => Math.max(max, station.sequence_no), 0) ?? 0) + 1;
    setBusy(true);
    const { error: insertError } = await supabase.from('taxi_line_stations').insert({ line_id: line.id, name, sequence_no });
    setBusy(false);
    if (insertError) { onNotify('ثبت ایستگاه انجام نشد؛ نام یا ترتیب آن تکراری است.', 'error'); return; }
    setStationDraft(current => ({ ...current, [line.id]: '' })); onNotify('ایستگاه ثبت شد'); await load();
  }

  async function toggleLine(line: Line) {
    if (!canManage) return;
    const { error: updateError } = await supabase.from('taxi_lines').update({ is_active: !line.is_active, updated_at: new Date().toISOString() }).eq('id', line.id);
    if (updateError) { onNotify('تغییر وضعیت خط انجام نشد.', 'error'); return; }
    await load();
  }


  async function toggleStation(station: Station) {
    const { error: updateError } = await supabase.from('taxi_line_stations').update({ is_active: !station.is_active }).eq('id', station.id);
    if (updateError) { onNotify('تغییر وضعیت ایستگاه انجام نشد.', 'error'); return; }
    await load();
  }

  return <section className="flex flex-col gap-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">خطوط و ایستگاه‌های تاکسی</h2><p className="mt-1 text-sm text-ink-600">تعریف مسیر، ظرفیت و ترتیب ایستگاه‌ها؛ اطلاعات فعال برای رانندگان قابل مشاهده است.</p></div><button type="button" className="btn btn-secondary" onClick={()=>void load()}><RefreshCw size={16}/> تازه‌سازی</button></header>
    {error && <p role="alert" className="panel text-sm text-error-600">{error}</p>}
    {canManage && assignmentError && <p role="status" className="rounded-lg border border-gold-200 bg-gold-50 p-3 text-xs text-gold-800">{assignmentError}</p>}
    {(canManage || profile.role === 'driver') && <TaxiLineAssignments profile={profile} onNotify={onNotify} />}
    {canManage && <form onSubmit={saveLine} className="panel grid gap-3 md:grid-cols-2">
      <h3 className="font-bold md:col-span-2">{editing ? 'ویرایش خط' : 'تعریف خط جدید'}</h3>
      <input className="field-input" required maxLength={20} placeholder="کد خط" value={draft.code} onChange={e=>setDraft({...draft,code:e.target.value})}/>
      <input className="field-input" required maxLength={120} placeholder="عنوان خط" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>
      <input className="field-input" required maxLength={160} placeholder="مبدأ" value={draft.origin} onChange={e=>setDraft({...draft,origin:e.target.value})}/>
      <input className="field-input" required maxLength={160} placeholder="مقصد" value={draft.destination} onChange={e=>setDraft({...draft,destination:e.target.value})}/>
      <select className="field-input" value={draft.operating_type} onChange={e=>setDraft({...draft,operating_type:e.target.value as typeof draft.operating_type})}><option>خطی</option><option>گردشی</option><option>ویژه</option></select>
      <input className="field-input" type="number" min="0" placeholder="ظرفیت پیش‌بینی‌شده" value={draft.capacity} onChange={e=>setDraft({...draft,capacity:e.target.value})}/>
      <textarea className="field-input md:col-span-2" rows={2} placeholder="توضیحات" value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/>
      <div className="flex gap-2 md:col-span-2"><button className="btn" type="submit" disabled={busy}><Save size={16}/>{busy?'در حال ذخیره…':'ذخیره خط'}</button>{editing&&<button type="button" className="btn btn-secondary" onClick={()=>{setEditing(null);setDraft(EMPTY)}}>انصراف</button>}</div>
    </form>}
    {loading && <p className="py-8 text-center text-ink-600">در حال دریافت خطوط…</p>}
    {!loading && !error && lines.length===0 && <div className="panel text-center text-ink-600">هنوز خطی ثبت نشده است.</div>}
    <div className="grid gap-4 lg:grid-cols-2">{lines.map(line=><article key={line.id} className="panel flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2"><div><h3 className="font-bold">{line.name}</h3><p className="text-xs text-ink-600">کد {line.code} · {line.operating_type}</p><p className="mt-1 text-sm">{line.origin} ← {line.destination}</p></div><span className={line.is_active?'rounded-full bg-green-100 px-3 py-1 text-xs text-green-800':'rounded-full bg-ink-100 px-3 py-1 text-xs'}>{line.is_active?'فعال':'غیرفعال'}</span></div>
      {canManage && (() => {
        const assigned = assignmentCounts[line.id] ?? { drivers: 0, vehicles: 0 };
        const shortage = line.capacity === null ? null : Math.max(0, line.capacity - assigned.vehicles);
        return <div className="rounded-lg border border-ink-100 bg-white p-3">
          <h4 className="mb-2 text-sm font-bold">وضعیت تأمین ناوگان خط</h4>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <p className="rounded-md bg-ink-50 p-2">رانندگان فعال تخصیص‌یافته: <strong>{assigned.drivers.toLocaleString('fa-IR')}</strong></p>
            <p className="rounded-md bg-ink-50 p-2">خودروهای فعال تخصیص‌یافته: <strong>{assigned.vehicles.toLocaleString('fa-IR')}</strong></p>
            <p className="rounded-md bg-ink-50 p-2">ظرفیت هدف: <strong>{line.capacity === null ? 'تعیین نشده' : line.capacity.toLocaleString('fa-IR')}</strong></p>
            <p className={`rounded-md p-2 ${shortage !== null && shortage > 0 && line.is_active ? 'bg-gold-100 text-gold-800' : 'bg-brand-50 text-brand-800'}`}>
              کمبود تاکسی: <strong>{shortage === null ? 'نامشخص' : (line.is_active ? shortage : 0).toLocaleString('fa-IR')}</strong>
            </p>
          </div>
          {shortage !== null && shortage > 0 && line.is_active && <p className="mt-2 text-xs font-semibold text-gold-800">این خط برای رسیدن به ظرفیت هدف به {shortage.toLocaleString('fa-IR')} تاکسی دیگر نیاز دارد.</p>}
        </div>;
      })()}
      <div className="rounded-lg bg-ink-50 p-3"><h4 className="mb-2 text-sm font-bold">ایستگاه‌ها</h4>{line.taxi_line_stations?.length?line.taxi_line_stations.map(st=><div key={st.id} className="flex items-center justify-between border-t border-ink-200 py-2 first:border-0"><span className="text-sm">{st.sequence_no}. {st.name}</span><button type="button" className="text-xs text-brand-700" disabled={!canManage} onClick={()=>void toggleStation(st)}>{st.is_active?'فعال':'غیرفعال'}</button></div>):<p className="text-xs text-ink-600">ایستگاهی ثبت نشده است.</p>}
      {canManage&&<div className="flex gap-2"><input className="field-input min-w-0 flex-1" placeholder="نام ایستگاه جدید" maxLength={160} value={stationDraft[line.id]??''} onChange={e=>setStationDraft(cur=>({...cur,[line.id]:e.target.value}))}/><button type="button" className="btn" disabled={busy||!(stationDraft[line.id]??'').trim()} onClick={()=>void addStation(line)}><Plus size={15}/></button></div>}</div>
      {canManage&&<div className="flex flex-wrap gap-2"><button type="button" className="btn btn-secondary" onClick={()=>editLine(line)}>ویرایش</button><button type="button" className="btn btn-secondary" onClick={()=>void toggleLine(line)}>{line.is_active?'غیرفعال‌سازی':'فعال‌سازی'}</button></div>}
    </article>)}</div>
  </section>;
}
