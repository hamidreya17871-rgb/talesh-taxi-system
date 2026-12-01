import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type Slot = { id: string; starts_at: string; ends_at: string; capacity: number; note: string | null };
type Appointment = { id: string; slot_id: string; driver_id: string; status: string; driver_note: string | null; staff_note: string | null; created_at: string; slot?: Slot | Slot[] | null };
const tehran = (value: string) => new Date(value).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });
const tehranIso = (date: string, time: string) => new Date(`${date}T${time}:00+03:30`).toISOString();

export default function DriverAppointmentBooking({ profile }: { profile: Profile }) {
  const isDriver = profile.role === 'driver';
  const canManage = profile.role === 'manager' || profile.role === 'admin'
    || (profile.role === 'expert' && !profile.is_disciplinary_committee);
  const canDecide = profile.role === 'manager' || profile.role === 'admin';
  const [slots, setSlots] = useState<Slot[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('09:30');
  const [capacity, setCapacity] = useState('1');
  const [slotNote, setSlotNote] = useState('');
  const [driverNote, setDriverNote] = useState('');
  const [staffNotes, setStaffNotes] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [slotResult, appointmentResult] = await Promise.all([
      supabase.from('driver_appointment_slots').select('id,starts_at,ends_at,capacity,note').eq('is_active',true).gte('starts_at',new Date(Date.now()-86400000).toISOString()).order('starts_at'),
      supabase.from('driver_appointments').select('id,slot_id,driver_id,status,driver_note,staff_note,created_at,slot:slot_id(id,starts_at,ends_at,capacity,note)').order('created_at',{ascending:false}).limit(150),
    ]);
    if (slotResult.error || appointmentResult.error) {
      setError('نوبت‌دهی دریافت نشد؛ مهاجرت نوبت‌دهی باید نصب شده باشد و دسترسی حساب بررسی شود.');
      return;
    }
    setSlots((slotResult.data ?? []) as Slot[]);
    setAppointments((appointmentResult.data ?? []) as unknown as Appointment[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !date) return;
    setBusy(true); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('create_driver_appointment_slot', {
      p_starts_at: tehranIso(date,startTime), p_ends_at: tehranIso(date,endTime),
      p_capacity: Number(capacity), p_note: slotNote.trim() || null,
    });
    setBusy(false);
    if (rpcError) { setError('تعریف بازه نوبت انجام نشد؛ زمان، ظرفیت و مجوز کاربر را بررسی کنید.'); return; }
    setNotice('بازه نوبت با موفقیت تعریف شد.'); setSlotNote(''); await load();
  }

  async function book(slot: Slot) {
    setBusy(true); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('book_driver_appointment', { p_slot_id: slot.id, p_driver_note: driverNote.trim() || null });
    setBusy(false);
    if (rpcError) { setError('رزرو انجام نشد؛ ممکن است ظرفیت تکمیل شده یا درخواست تکراری باشد.'); return; }
    setDriverNote(''); setNotice('درخواست نوبت ثبت شد و در انتظار تأیید سازمان است.'); await load();
  }

  async function transition(row: Appointment, status: string) {
    const note = (staffNotes[row.id] ?? '').trim();
    if (note.length < 5) { setError('برای تصمیم درباره نوبت، توضیح حداقل ۵ نویسه‌ای لازم است.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('transition_driver_appointment', {
      p_appointment_id: row.id, p_new_status: status, p_staff_note: note,
    });
    setBusy(false);
    if (rpcError) { setError('تغییر وضعیت نوبت انجام نشد؛ وضعیت یا سطح دسترسی را بررسی کنید.'); return; }
    setStaffNotes(current => ({ ...current, [row.id]: '' })); setNotice('وضعیت نوبت ثبت شد.'); await load();
  }

  return <section className="panel flex flex-col gap-4">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2"><CalendarClock size={19} className="text-brand-600"/><div><h3 className="font-bold">{isDriver ? 'نوبت‌دهی مراجعه حضوری' : 'مدیریت نوبت‌های مراجعه رانندگان'}</h3><p className="text-xs text-ink-600">همه زمان‌ها بر اساس ساعت رسمی تهران نمایش داده می‌شوند.</p></div></div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={14}/> تازه‌سازی</button>
    </div>
    {canManage && <form onSubmit={createSlot} className="grid gap-2 rounded-xl border border-ink-100 p-3 sm:grid-cols-2 lg:grid-cols-5">
      <label className="flex flex-col gap-1 text-xs">تاریخ (شمسی/میلادی ورودی دستگاه)<input required type="date" className="field-input" value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label className="flex flex-col gap-1 text-xs">از ساعت<input required type="time" className="field-input" value={startTime} onChange={e=>setStartTime(e.target.value)}/></label>
      <label className="flex flex-col gap-1 text-xs">تا ساعت<input required type="time" className="field-input" value={endTime} onChange={e=>setEndTime(e.target.value)}/></label>
      <label className="flex flex-col gap-1 text-xs">ظرفیت<input required type="number" min="1" max="50" className="field-input" value={capacity} onChange={e=>setCapacity(e.target.value)}/></label>
      <label className="flex flex-col gap-1 text-xs">توضیح<input className="field-input" maxLength={500} value={slotNote} onChange={e=>setSlotNote(e.target.value)}/></label>
      <div className="sm:col-span-2 lg:col-span-5"><button className="btn" disabled={busy}>تعریف بازه نوبت</button></div>
    </form>}
    {isDriver && <label className="flex flex-col gap-1 text-xs text-ink-600">توضیح درخواست (اختیاری)<input className="field-input" maxLength={1000} value={driverNote} onChange={e=>setDriverNote(e.target.value)}/></label>}
    {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
    {notice && <p role="status" className="text-sm text-success-700">{notice}</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      {slots.map(slot => {
        const reserved = appointments.filter(a=>a.slot_id===slot.id && ['در انتظار تأیید','تأیید شد'].includes(a.status)).length;
        const available = Math.max(0,slot.capacity-reserved);
        return <article key={slot.id} className="rounded-xl border border-ink-100 p-3">
          <strong className="text-sm">{tehran(slot.starts_at)} تا {tehran(slot.ends_at)}</strong>
          <p className="mt-1 text-xs text-ink-600">ظرفیت باقی‌مانده: {available.toLocaleString('fa-IR')} از {slot.capacity.toLocaleString('fa-IR')}</p>
          {slot.note && <p className="mt-1 text-xs">{slot.note}</p>}
          {isDriver && <button type="button" className="btn mt-2" disabled={busy || available===0 || new Date(slot.starts_at)<=new Date()} onClick={()=>void book(slot)}>درخواست این نوبت</button>}
        </article>;
      })}
    </div>
    <div className="flex flex-col gap-2">
      <h4 className="font-bold">سوابق و درخواست‌های نوبت</h4>
      {appointments.length===0 && <p className="text-sm text-ink-500">درخواستی ثبت نشده است.</p>}
      {appointments.map(row => {
        const slot = Array.isArray(row.slot) ? row.slot[0] : row.slot;
        return <article key={row.id} className="rounded-xl border border-ink-100 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{slot ? tehran(slot.starts_at) : 'زمان نوبت'}</strong><span className="rounded-full bg-ink-100 px-2 py-1 text-xs">{row.status}</span></div>
          {!isDriver && <p className="mt-1 text-xs text-ink-600">شناسه راننده: {row.driver_id}</p>}
          {row.driver_note && <p className="mt-1 text-sm">توضیح راننده: {row.driver_note}</p>}
          {row.staff_note && <p className="mt-1 text-sm">پاسخ سازمان: {row.staff_note}</p>}
          {canDecide && ['در انتظار تأیید','تأیید شد'].includes(row.status) && <div className="mt-2 flex flex-col gap-2">
            <textarea className="field-input" rows={2} maxLength={1000} placeholder="علت یا توضیح تصمیم (حداقل ۵ نویسه)" value={staffNotes[row.id]??''} onChange={e=>setStaffNotes(current=>({...current,[row.id]:e.target.value}))}/>
            <div className="flex flex-wrap gap-2">
              {row.status==='در انتظار تأیید' && <><button type="button" className="btn" disabled={busy} onClick={()=>void transition(row,'تأیید شد')}><CheckCircle2 size={14}/> تأیید نوبت</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void transition(row,'رد شد')}><XCircle size={14}/> رد درخواست</button></>}
              {row.status==='تأیید شد' && profile.role!=='expert' && <><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void transition(row,'انجام شد')}>ثبت مراجعه انجام‌شده</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void transition(row,'لغو شد')}>لغو نوبت</button></>}
            </div>
          </div>}
        </article>;
      })}
    </div>
  </section>;
}
