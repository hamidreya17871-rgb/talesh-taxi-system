import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, CheckCircle2, ClipboardList, RefreshCw, Send, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';

type RequestRow = {
  id: string;
  driver_id: string;
  request_type: string;
  title: string;
  description: string;
  desired_date: string | null;
  status: string;
  staff_note: string | null;
  created_at: string;
  drivers?: { name: string | null; phone: string | null } | { name: string | null; phone: string | null }[] | null;
};

const REQUEST_TYPES = ['گواهی', 'تعویض خودرو', 'نوبت مراجعه', 'خدمات رفاهی', 'سایر'];
const STATUS_LABELS: Record<string, string> = {
  'ثبت‌شده': 'ثبت‌شده',
  'در حال بررسی': 'در حال بررسی',
  'تأیید شد': 'تأیید نهایی',
  'رد شد': 'رد درخواست',
};

function driverLabel(row: RequestRow) {
  const driver = Array.isArray(row.drivers) ? row.drivers[0] : row.drivers;
  return driver?.name || 'راننده بدون نام';
}

export default function DriverServiceRequests({ profile }: { profile: Profile }) {
  const isDriver = profile.role === 'driver';
  const canManage = profile.role === 'manager' || profile.role === 'admin'
    || (profile.role === 'expert' && !profile.is_disciplinary_committee);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [requestType, setRequestType] = useState(REQUEST_TYPES[0]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [desiredDate, setDesiredDate] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const query = supabase.from('driver_service_requests')
      .select('id,driver_id,request_type,title,description,desired_date,status,staff_note,created_at,drivers(name,phone)')
      .order('created_at', { ascending: false });
    const { data, error: queryError } = await query;
    if (queryError) {
      setError('درخواست‌های خدمات رانندگان دریافت نشد؛ مهاجرت خدمات رانندگان باید نصب شود.');
      return;
    }
    setRows((data ?? []) as RequestRow[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isDriver) return;
    setBusy(true);
    setError('');
    const { error: submitError } = await supabase.rpc('create_driver_service_request', {
      p_request_type: requestType,
      p_title: title.trim(),
      p_description: description.trim(),
      p_desired_date: desiredDate || null,
    });
    setBusy(false);
    if (submitError) {
      setError('ثبت درخواست انجام نشد؛ اتصال حساب راننده و اطلاعات فرم را بررسی کنید.');
      return;
    }
    setTitle('');
    setDescription('');
    setDesiredDate('');
    await load();
  }

  async function transition(row: RequestRow, nextStatus: string) {
    const note = (notes[row.id] ?? '').trim();
    if (note.length < 5) {
      setError('برای ثبت اقدام، توضیح حداقل ۵ نویسه‌ای وارد کنید.');
      return;
    }
    setBusyId(row.id);
    setError('');
    const { error: updateError } = await supabase.rpc('transition_driver_service_request', {
      p_request_id: row.id,
      p_new_status: nextStatus,
      p_staff_note: note,
    });
    setBusyId(null);
    if (updateError) {
      setError('تغییر وضعیت انجام نشد؛ ممکن است درخواست هم‌زمان بررسی شده باشد یا سطح دسترسی کافی نباشد.');
      return;
    }
    setNotes(current => ({ ...current, [row.id]: '' }));
    await load();
  }

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">{isDriver ? 'درخواست خدمات راننده' : 'کارتابل درخواست‌های خدمات رانندگان'}</h3>
            <p className="text-xs text-ink-600">گواهی، تعویض خودرو، نوبت مراجعه و خدمات رفاهی</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>

      {isDriver && (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-ink-600">نوع درخواست
            <select className="field-input" value={requestType} onChange={event => setRequestType(event.target.value)}>
              {REQUEST_TYPES.map(type => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">عنوان درخواست
            <input className="field-input" required minLength={3} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">شرح و جزئیات
            <textarea className="field-input" required minLength={10} maxLength={3000} rows={3} value={description} onChange={event => setDescription(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">تاریخ پیشنهادی مراجعه (اختیاری)
            <input className="field-input" type="date" value={desiredDate} onChange={event => setDesiredDate(event.target.value)} />
          </label>
          <div className="flex items-end"><button className="btn" type="submit" disabled={busy}><Send size={15} /> {busy ? 'در حال ثبت…' : 'ثبت درخواست'}</button></div>
        </form>
      )}

      {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
      {rows.length === 0 && <p className="text-sm text-ink-600">درخواستی برای نمایش وجود ندارد.</p>}
      <div className="flex flex-col gap-3">
        {rows.map(row => (
          <article key={row.id} className="rounded-xl border border-ink-100 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{row.request_type} · {row.title}</strong>
              <span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{STATUS_LABELS[row.status] ?? row.status}</span>
            </div>
            {!isDriver && <p className="mt-1 text-xs text-ink-600">راننده: {driverLabel(row)} · {row.drivers && !Array.isArray(row.drivers) ? row.drivers.phone || 'بدون شماره تماس' : ''}</p>}
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{row.description}</p>
            <p className="mt-2 flex items-center gap-1 text-xs text-ink-500"><CalendarDays size={13} /> ثبت: {formatPersianDate(row.created_at)}{row.desired_date ? ` · تاریخ پیشنهادی: ${formatPersianDate(row.desired_date)}` : ''}</p>
            {row.staff_note && <p className="mt-2 rounded-lg bg-ink-50 p-2 text-xs text-ink-700">آخرین اقدام سازمان: {row.staff_note}</p>}
            {canManage && row.status !== 'تأیید شد' && row.status !== 'رد شد' && (
              <div className="mt-3 flex flex-col gap-2">
                <textarea className="field-input" rows={2} maxLength={2000} placeholder="شرح بررسی یا دستور مدیر (حداقل ۵ نویسه)" value={notes[row.id] ?? ''} onChange={event => setNotes(current => ({ ...current, [row.id]: event.target.value }))} />
                <div className="flex flex-wrap gap-2">
                  {row.status === 'ثبت‌شده' && <button type="button" className="btn btn-secondary" disabled={busyId === row.id} onClick={() => void transition(row, 'در حال بررسی')}><ClipboardList size={14} /> شروع بررسی</button>}
                  {row.status === 'در حال بررسی' && profile.role === 'manager' && <>
                    <button type="button" className="btn" disabled={busyId === row.id} onClick={() => void transition(row, 'تأیید شد')}><CheckCircle2 size={14} /> تأیید نهایی</button>
                    <button type="button" className="btn btn-secondary" disabled={busyId === row.id} onClick={() => void transition(row, 'رد شد')}><XCircle size={14} /> رد درخواست</button>
                  </>}
                </div>
              </div>
            )}
            {row.status === 'تأیید شد' && row.request_type === 'تعویض خودرو' && <p className="mt-2 text-xs text-gold-800">توجه: تأیید درخواست به‌تنهایی مالکیت خودرو را تغییر نمی‌دهد؛ انتقال باید جداگانه در پرونده خودرو ثبت شود.</p>}
          </article>
        ))}
      </div>
    </section>
  );
}
