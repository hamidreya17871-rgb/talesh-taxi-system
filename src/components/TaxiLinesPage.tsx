import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Trash2, Users, MapPin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type TaxiLine = { id: string; name: string; code: string | null; description: string | null; is_active: boolean };
type TaxiStation = { id: string; line_id: string; line_name: string; name: string; address: string | null; description: string | null; display_order: number; is_active: boolean };
type Driver = { id: string; name: string };
type Assignment = { id: string; driver_id: string; line_id: string; drivers?: { name: string }[] | null };

export default function TaxiLinesPage({ profile }: { profile: Profile }) {
  const canManage = profile.role === 'manager' || profile.role === 'admin';
  const canAssign = canManage || profile.role === 'expert';
  const [lines, setLines] = useState<TaxiLine[]>([]);
  const [stations, setStations] = useState<TaxiStation[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [lineName, setLineName] = useState('');
  const [lineCode, setLineCode] = useState('');
  const [lineDescription, setLineDescription] = useState('');
  const [stationLine, setStationLine] = useState('');
  const [stationName, setStationName] = useState('');
  const [stationAddress, setStationAddress] = useState('');
  const [stationDescription, setStationDescription] = useState('');
  const [stationOrder, setStationOrder] = useState('1');
  const [assignDriver, setAssignDriver] = useState('');
  const [driverPickerOpen, setDriverPickerOpen] = useState(false);
  const [driverSearch, setDriverSearch] = useState('');
  const [assignLine, setAssignLine] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const lineQuery = supabase.from('taxi_lines').select('id,name,code,description,is_active').order('name');
    const stationQuery = supabase.from('taxi_stations').select('id,line_id,line_name,name,address,description,display_order,is_active').order('display_order');
    const [lineResult, stationResult] = await Promise.all([lineQuery, stationQuery]);
    if (lineResult.error || stationResult.error) { setError('دریافت اطلاعات خطوط و ایستگاه‌ها ممکن نشد.'); setLoading(false); return; }
    setLines((lineResult.data ?? []) as TaxiLine[]);
    setStations((stationResult.data ?? []) as TaxiStation[]);
    if (canAssign) {
      const [driverResult, assignmentResult] = await Promise.all([
        supabase.from('drivers').select('id,name').order('name'),
        supabase.from('driver_line_assignments').select('id,driver_id,line_id,drivers(name)').eq('is_active', true),
      ]);
      if (driverResult.error || assignmentResult.error) setError('دریافت فهرست رانندگان یا تخصیص‌ها ممکن نشد.');
      setDrivers((driverResult.data ?? []) as Driver[]);
      setAssignments((assignmentResult.data ?? []) as Assignment[]);
    } else if (profile.role === 'driver' && profile.driver_id) {
      const { data: ownAssignments, error: assignmentError } = await supabase.from('driver_line_assignments')
        .select('id,driver_id,line_id').eq('driver_id', profile.driver_id).eq('is_active', true);
      if (assignmentError) setError('دریافت خطوط اختصاص‌یافته ممکن نشد.');
      setAssignments((ownAssignments ?? []) as Assignment[]);
    }
    setLoading(false);
  }, [canAssign, profile.driver_id, profile.role]);

  useEffect(() => { void load(); }, [load]);

  async function addLine(event: FormEvent) {
    event.preventDefault(); setNotice(''); setError('');
    const { error: saveError } = await supabase.from('taxi_lines').insert({ name: lineName.trim(), code: lineCode.trim() || null, description: lineDescription.trim() || null });
    if (saveError) { setError('ثبت خط انجام نشد.'); return; }
    setLineName(''); setLineCode(''); setLineDescription(''); setNotice('خط جدید ثبت شد.'); await load();
  }
  async function addStation(event: React.FormEvent) {
    event.preventDefault(); setNotice(''); setError('');
    const selected = lines.find(line => line.id === stationLine);
    if (!selected) return;
    const { error: saveError } = await supabase.from('taxi_stations').insert({ line_id: selected.id, line_name: selected.name, name: stationName.trim(), address: stationAddress.trim() || null, description: stationDescription.trim() || null, display_order: Math.max(0, Number(stationOrder) || 0) });
    if (saveError) { setError('ثبت ایستگاه انجام نشد.'); return; }
    setStationName(''); setStationAddress(''); setStationDescription(''); setNotice('ایستگاه ثبت شد.'); await load();
  }
  async function assign() {
    setNotice(''); setError('');
    if (!assignDriver || !assignLine) return;
    const { error: saveError } = await supabase.from('driver_line_assignments').upsert({ driver_id: assignDriver, line_id: assignLine, is_active: true, assigned_by: profile.user_id }, { onConflict: 'driver_id,line_id' });
    if (saveError) { setError('تخصیص خط انجام نشد.'); return; }
    setNotice('خط به راننده اختصاص یافت.'); await load();
  }
  async function removeAssignment(id: string) {
    const { error: saveError } = await supabase.from('driver_line_assignments').update({ is_active: false }).eq('id', id);
    if (saveError) { setError('لغو تخصیص انجام نشد.'); return; }
    setNotice('تخصیص خط غیرفعال شد.'); await load();
  }
  async function editLine(line: TaxiLine) {
    const name = window.prompt('نام خط', line.name); if (name === null || !name.trim()) return;
    const code = window.prompt('کد خط', line.code ?? ''); if (code === null) return;
    const description = window.prompt('توضیحات خط', line.description ?? ''); if (description === null) return;
    const { error: saveError } = await supabase.from('taxi_lines').update({ name: name.trim(), code: code.trim() || null, description: description.trim() || null }).eq('id', line.id);
    if (saveError) { setError('ویرایش خط انجام نشد.'); return; }
    const { error: stationError } = await supabase.from('taxi_stations').update({ line_name: name.trim() }).eq('line_id', line.id);
    if (stationError) setError('نام خط تغییر کرد اما بروزرسانی نام خط در بعضی ایستگاه‌ها ناموفق بود.'); else setNotice('اطلاعات خط ویرایش شد.');
    await load();
  }
  async function removeLine(line: TaxiLine) {
    if (!window.confirm(`خط «${line.name}» غیرفعال شود؟ اطلاعات و سوابق آن حفظ می‌شود.`)) return;
    const { error: lineError } = await supabase.from('taxi_lines').update({ is_active: false }).eq('id', line.id);
    if (lineError) { setError('غیرفعال‌سازی خط انجام نشد.'); return; }
    await supabase.from('taxi_stations').update({ is_active: false }).eq('line_id', line.id);
    await supabase.from('driver_line_assignments').update({ is_active: false }).eq('line_id', line.id);
    await load();
  }
  async function editStation(station: TaxiStation) {
    const name = window.prompt('نام ایستگاه', station.name); if (name === null || !name.trim()) return;
    const address = window.prompt('نشانی ایستگاه', station.address ?? ''); if (address === null) return;
    const description = window.prompt('توضیحات عمومی', station.description ?? ''); if (description === null) return;
    const { error: saveError } = await supabase.from('taxi_stations').update({ name: name.trim(), address: address.trim() || null, description: description.trim() || null }).eq('id', station.id);
    if (saveError) setError('ویرایش ایستگاه انجام نشد.'); else { setNotice('ایستگاه ویرایش شد.'); await load(); }
  }
  async function removeStation(id: string) {
    if (!window.confirm('این ایستگاه غیرفعال شود؟ سوابق آن حفظ می‌شود.')) return;
    const { error: saveError } = await supabase.from('taxi_stations').update({ is_active: false }).eq('id', id);
    if (saveError) setError('حذف ایستگاه انجام نشد.'); else await load();
  }

  if (loading) return <p className="panel text-center">در حال دریافت اطلاعات خطوط…</p>;
  const driverLines = lines.filter(line => assignments.some(item => item.line_id === line.id && item.driver_id === profile.driver_id));
  const visibleLines = canManage ? lines : profile.role === 'driver' ? driverLines : lines.filter(line => line.is_active);
  return <section dir="rtl" className="flex flex-col gap-4">
    <header className="panel flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">خطوط و ایستگاه‌های تاکسی</h2><p className="mt-1 text-sm text-ink-600">{canManage ? 'مدیریت خطوط، ایستگاه‌ها و تخصیص رانندگان' : profile.role === 'driver' ? 'خطوط اختصاص‌یافته به حساب راننده' : 'مشاهده اطلاعات عمومی خطوط و ایستگاه‌ها'}</p></div><button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={16}/>بروزرسانی</button></header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}
    {canManage && <>
      <form onSubmit={addLine} className="panel grid gap-3 sm:grid-cols-3"><h3 className="font-bold sm:col-span-3">ثبت خط جدید</h3><input required className="field-input" placeholder="نام خط" value={lineName} onChange={e=>setLineName(e.target.value)}/><input className="field-input" placeholder="کد خط (اختیاری)" value={lineCode} onChange={e=>setLineCode(e.target.value)}/><input className="field-input" placeholder="توضیحات" value={lineDescription} onChange={e=>setLineDescription(e.target.value)}/><button className="btn sm:col-span-3" type="submit"><Plus size={16}/>ثبت خط</button></form>
      <form onSubmit={addStation} className="panel grid gap-3 sm:grid-cols-2"><h3 className="font-bold sm:col-span-2">افزودن ایستگاه</h3><select required className="field-input" value={stationLine} onChange={e=>setStationLine(e.target.value)}><option value="">انتخاب خط</option>{lines.map(line=><option key={line.id} value={line.id}>{line.name}</option>)}</select><input required className="field-input" placeholder="نام ایستگاه" value={stationName} onChange={e=>setStationName(e.target.value)}/><input className="field-input" placeholder="نشانی" value={stationAddress} onChange={e=>setStationAddress(e.target.value)}/><input className="field-input" placeholder="توضیحات عمومی" value={stationDescription} onChange={e=>setStationDescription(e.target.value)}/><input type="number" min="0" className="field-input" placeholder="ترتیب نمایش" value={stationOrder} onChange={e=>setStationOrder(e.target.value)}/><button className="btn sm:col-span-2" type="submit"><MapPin size={16}/>ثبت ایستگاه</button></form>
      
    </>}
    {canAssign && !canManage && <section className="panel flex flex-col gap-3"><h3 className="font-bold">اختصاص خط به راننده</h3><div className="relative"><button type="button" className="field-input w-full text-right" onClick={() => setDriverPickerOpen(value => !value)}>{drivers.find(driver => driver.id === assignDriver)?.name ?? 'انتخاب راننده'}</button>{driverPickerOpen && <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-ink-200 bg-white p-2 shadow-xl"><input autoFocus type="search" className="field-input mb-2 w-full" placeholder="جست‌وجوی نام راننده…" value={driverSearch} onChange={event => setDriverSearch(event.target.value)}/><div className="max-h-56 overflow-y-auto">{drivers.filter(driver => driver.name.toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa'))).map(driver => <button key={driver.id} type="button" className="block w-full rounded-lg px-3 py-2 text-right text-sm hover:bg-brand-50" onClick={() => { setAssignDriver(driver.id); setDriverPickerOpen(false); setDriverSearch(''); }}>{driver.name}</button>)}{drivers.filter(driver => driver.name.toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa'))).length === 0 && <p className="p-3 text-sm text-ink-500">راننده‌ای پیدا نشد.</p>}</div></div>}</div><select className="field-input" value={assignLine} onChange={event => setAssignLine(event.target.value)}><option value="">انتخاب خط</option>{lines.filter(line => line.is_active).map(line => <option key={line.id} value={line.id}>{line.name}</option>)}</select><button type="button" className="btn self-start" onClick={() => void assign()}><Users size={16}/>اختصاص خط</button></section>}
    {canAssign && <section className="panel flex flex-col gap-3"><h3 className="font-bold">تخصیص خط به راننده</h3><div className="grid gap-2 sm:grid-cols-2"><div className="relative"><button type="button" className="field-input w-full text-right" onClick={() => setDriverPickerOpen(value => !value)}>{drivers.find(driver => driver.id === assignDriver)?.name ?? 'انتخاب راننده'}</button>{driverPickerOpen && <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-ink-200 bg-white p-2 shadow-xl"><input autoFocus type="search" className="field-input mb-2 w-full" placeholder="جست‌وجوی نام راننده…" value={driverSearch} onChange={event => setDriverSearch(event.target.value)}/><div className="max-h-56 overflow-y-auto">{drivers.filter(driver => driver.name.toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa'))).map(driver => <button key={driver.id} type="button" className="block w-full rounded-lg px-3 py-2 text-right text-sm hover:bg-brand-50" onClick={() => { setAssignDriver(driver.id); setDriverPickerOpen(false); setDriverSearch(''); }}>{driver.name}</button>)}{drivers.filter(driver => driver.name.toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa'))).length === 0 && <p className="p-3 text-sm text-ink-500">راننده‌ای پیدا نشد.</p>}</div></div>}</div><select className="field-input" value={assignLine} onChange={event => setAssignLine(event.target.value)}><option value="">انتخاب خط</option>{lines.filter(line => line.is_active).map(line => <option key={line.id} value={line.id}>{line.name}</option>)}</select></div><button type="button" className="btn self-start" onClick={() => void assign()}><Users size={16}/>اختصاص خط</button>{assignments.map(item=><div key={item.id} className="flex items-center justify-between gap-3 border-t border-ink-100 pt-2 text-sm"><span>{item.drivers?.[0]?.name ?? 'راننده'} — {lines.find(line=>line.id===item.line_id)?.name ?? 'خط'}</span>{canManage && <button type="button" className="text-red-600" onClick={()=>void removeAssignment(item.id)}>لغو تخصیص</button>}</div>)}</section>}
    <section className="grid gap-3">{visibleLines.map(line=><article key={line.id} className="panel"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{line.name}{line.code ? ` · ${line.code}` : ''}</h3>{line.description && <p className="mt-1 text-sm text-ink-600">{line.description}</p>}</div>{canManage && <div className="flex gap-2"><button type="button" className="text-brand-700 text-sm" onClick={()=>void editLine(line)}>ویرایش</button><button type="button" aria-label="غیرفعال‌سازی خط" className="text-red-600" onClick={()=>void removeLine(line)}><Trash2 size={17}/></button></div>}</div><div className="mt-3 grid gap-2 sm:grid-cols-2">{stations.filter(station=>station.line_id===line.id && station.is_active).map(station=><div key={station.id} className="rounded-lg border border-ink-100 p-3"><div className="flex justify-between gap-2"><p className="font-semibold">{station.name}</p>{canManage && <div className="flex gap-2"><button type="button" className="text-xs text-brand-700" onClick={()=>void editStation(station)}>ویرایش</button><button type="button" onClick={()=>void removeStation(station.id)} aria-label="غیرفعال‌سازی ایستگاه" className="text-red-600"><Trash2 size={15}/></button></div>}</div>{station.address && <p className="mt-1 text-xs text-ink-600">{station.address}</p>}{station.description && <p className="mt-1 text-xs text-ink-500">{station.description}</p>}</div>)}</div></article>)}{visibleLines.length===0 && <p className="panel text-sm text-ink-600">{profile.role==='driver' ? 'خطی به حساب شما اختصاص داده نشده است.' : 'هنوز خطی ثبت نشده است.'}</p>}</section>
  </section>;
}
