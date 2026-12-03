import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FilePlus2, Printer, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';
import { printLetter as printOfficialLetter } from '@/lib/letterhead';

type Props = {
  profile: Profile;
  onNotify?: (message: string, kind?: 'success' | 'error') => void;
};
type Permit = {
  id: string; driver_id: string; owner: string | null; number: string | null;
  expires_on: string; permit_status: string; driver?: { name: string | null } | null;
};
type Renewal = {
  id: string; permit_id: string; driver_id: string; letter_number: string | null; previous_permit_number: string | null; previous_expires_on: string; sent_at: string | null;
  renewed_permit_number: string; renewed_expires_on: string | null; subject: string; body: string;
  status: 'draft' | 'pending_manager' | 'sent'; created_at: string;
  manager_signed_at: string | null; manager_signed_name: string | null; manager_signature_data_url: string | null;
  drivers?: { name: string | null }[] | null;
};

const today = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
};
const noopNotify = () => undefined;
const initialBody = (driver: string, permitNo: string, newNo: string, expiry: string) =>
  `با سلام؛\n\nبا توجه به پایان اعتبار پروانه فعالیت شماره ${permitNo} متعلق به آقای/خانم ${driver}، تمدید پروانه با شماره ${newNo} تا تاریخ ${expiry} مورد بررسی قرار گرفت. این نامه پس از تأیید کارشناسی و امضای نهایی مدیر سازمان صادر و به حساب راننده ابلاغ می‌شود.\n\nبا احترام\nسازمان حمل‌ونقل و تاکسیرانی شهرداری تالش`;

export default function PermitRenewalLetters({ profile, onNotify = noopNotify }: Props) {
  const isDriver = profile.role === 'driver';
  const canCreate = profile.role === 'expert' && profile.is_license_expert === true;
  const canSign = profile.role === 'manager';
  const [permits, setPermits] = useState<Permit[]>([]);
  const [letters, setLetters] = useState<Renewal[]>([]);
  const [selectedPermit, setSelectedPermit] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [subject, setSubject] = useState('نامه تمدید پروانه فعالیت تاکسیرانی');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    if (isDriver) {
      const { data, error } = await supabase.from('permit_renewal_letters')
        .select('id,permit_id,driver_id,letter_number,renewed_permit_number,renewed_expires_on,previous_permit_number,previous_expires_on,sent_at,subject,body,status,created_at,manager_signed_at,manager_signed_name,manager_signature_data_url')
        .eq('status', 'sent').order('sent_at', { ascending: false });
      if (error) onNotify('نامه‌های تمدید دریافت نشد؛ اتصال یا دسترسی حساب را بررسی کنید.', 'error');
      setLetters((data ?? []) as Renewal[]);
    } else {
      const [letterResult, permitResult] = await Promise.all([
        supabase.from('permit_renewal_letters')
          .select('id,permit_id,driver_id,letter_number,renewed_permit_number,renewed_expires_on,previous_permit_number,previous_expires_on,sent_at,subject,body,status,created_at,manager_signed_at,manager_signed_name,manager_signature_data_url,drivers(name)')
          .order('created_at', { ascending: false }),
        canCreate ? supabase.from('licenses')
          .select('id,driver_id,owner,number,expires_on,permit_status')
          .eq('permit_status', 'approved').not('expires_on', 'is', null)
          .lte('expires_on', today())
          .order('expires_on', { ascending: true }) : Promise.resolve({ data: [], error: null }),
      ]);
      if (letterResult.error) onNotify('کارتابل نامه‌های تمدید دریافت نشد.', 'error');
      if (permitResult.error) onNotify('فهرست پروانه‌های منقضی دریافت نشد.', 'error');
      setLetters((letterResult.data ?? []) as Renewal[]);
      const openPermits = new Set((letterResult.data ?? []).filter(item => item.status === 'draft' || item.status === 'pending_manager').map(item => item.permit_id));
      setPermits(((permitResult.data ?? []) as Permit[]).filter(p => !openPermits.has(p.id)));
    }
    setLoading(false);
  }, [isDriver, canCreate, onNotify]);

  useEffect(() => { void load(); }, [load]);

  const selected = permits.find(p => p.id === selectedPermit);
  function choosePermit(id: string) {
    setSelectedPermit(id);
    const permit = permits.find(p => p.id === id);
    if (!permit) return;
    const driverName = permit.owner ?? 'راننده';
    setBody(initialBody(driverName, permit.number ?? '—', '{{NEW_NUMBER}}', '{{NEW_EXPIRY}}'));
  }

  async function createDraft() {
    if (!canCreate || !selected || !newNumber.trim() || !subject.trim() || !body.trim()) {
      onNotify('پروانه، شماره پروانه جدید و متن نامه را کامل کنید.', 'error');
      return;
    }
    setBusy(true);
    const letterBody = body.replace('با شماره — تا تاریخ —', 'با شماره {{NEW_NUMBER}} تا تاریخ {{NEW_EXPIRY}}').replace(/\{\{NEW_NUMBER\}\}/g, newNumber.trim());
    const { error } = await supabase.rpc('create_permit_renewal_draft', {
      p_permit_id: selected.id, p_new_permit_number: newNumber.trim(),
      p_subject: subject.trim(), p_body: letterBody.trim(),
    });
    setBusy(false);
    if (error) { onNotify(error.message || 'ثبت پیش‌نویس تمدید انجام نشد.', 'error'); return; }
    onNotify('پیش‌نویس تمدید ثبت شد؛ تاریخ جدید هنگام امضای نهایی مدیر محاسبه می‌شود.');
    setSelectedPermit(''); setNewNumber(''); setBody('');
    await load();
  }

  async function review(letter: Renewal) {
    if (!canCreate || letter.status !== 'draft') return;
    if (!window.confirm('متن و شماره پروانه را بررسی کرده‌اید؟ پرونده برای امضای نهایی به مدیر سازمان ارسال شود؟')) return;
    setBusy(true);
    const { error } = await supabase.rpc('submit_permit_renewal_for_manager', { p_letter_id: letter.id });
    setBusy(false);
    if (error) { onNotify(error.message || 'ثبت تأیید کارشناسی انجام نشد.', 'error'); return; }
    onNotify('تأیید کارشناسی ثبت شد و نامه به کارتابل مدیر سازمان رفت.');
    await load();
  }

  async function signAndSend(letter: Renewal) {
    if (!canSign || letter.status !== 'pending_manager') return;
    if (!profile.signature_data_url) { onNotify('ابتدا امضای خود را در پروفایل ثبت کنید.', 'error'); return; }
    if (!window.confirm('با امضای نهایی، تاریخ اعتبار پروانه دو سال تمدید، نامه صادر و به حساب راننده ابلاغ می‌شود. این عملیات یکپارچه است. ادامه می‌دهید؟')) return;
    setBusy(true);
    const { error } = await supabase.rpc('finalize_permit_renewal', { p_letter_id: letter.id });
    setBusy(false);
    if (error) { onNotify(error.message || 'تمدید پروانه و صدور نامه انجام نشد؛ عملیات به‌صورت یکپارچه لغو شده است.', 'error'); return; }
    onNotify('تمدید پروانه، ثبت نامه امضاشده و اعلان راننده در یک تراکنش انجام شد.');
    await load();
  }

  function printLetter(letter: Renewal) {
    if (letter.status !== 'sent' || !letter.manager_signature_data_url) {
      onNotify('چاپ فقط برای نامه امضاشده و ابلاغ‌شده مجاز است.', 'error'); return;
    }
    const opened = printOfficialLetter({
      letterNo: letter.letter_number ?? letter.renewed_permit_number,
      date: letter.manager_signed_at?.slice(0, 10) ?? today(),
      subject: letter.subject,
      body: letter.body.replace(/[0-9]{4}-[0-9]{2}-[0-9]{2}/g, value => formatPersianDate(value)),
      direction: 'outgoing',
      includeLetterhead: true,
      paperSize: 'A4',
      managerApproved: true,
      managerName: letter.manager_signed_name ?? undefined,
      managerSignature: letter.manager_signature_data_url,
    });
    if (!opened) onNotify('پنجره چاپ باز نشد؛ اجازه بازشدن پنجره جدید را در مرورگر بررسی کنید.', 'error');
  }

  if (loading) return <section className="panel p-5 text-sm text-ink-600">در حال بارگذاری نامه‌های تمدید…</section>;
  return <section className="panel flex flex-col gap-4 p-4" dir="rtl">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-bold">{isDriver ? 'نامه‌های تمدید ابلاغ‌شده' : 'تمدید پروانه‌های فعالیت'}</h3>
      <p className="mt-1 text-xs text-ink-600">{isDriver ? 'نامه‌های امضاشده را مشاهده و چاپ کنید.' : 'کارشناس پرونده را بررسی می‌کند؛ با امضای مدیر، شماره و تاریخ اعتبار پروانه و نامه تمدید یکپارچه ثبت می‌شوند. پروانه‌های معتبر و منقضی در فهرست دیده می‌شوند.'}</p></div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}>به‌روزرسانی</button>
    </header>
    {canCreate && <div className="rounded-xl border border-ink-200 p-3">
      <h4 className="mb-3 flex items-center gap-2 font-bold"><FilePlus2 size={17}/> ثبت تمدید و تهیه نامه</h4>
      {permits.length === 0 ? <p className="text-sm text-ink-600">پروانه‌ای برای تمدیدِ جدید وجود ندارد یا همه پرونده‌ها درخواست باز دارند.</p> : <>
        <label className="field-wrap"><span>انتخاب پروانه معتبر یا منقضی</span><select className="field-input" value={selectedPermit} onChange={e=>choosePermit(e.target.value)}><option value="">انتخاب پرونده</option>{permits.map(p=><option key={p.id} value={p.id}>{p.owner ?? 'راننده'} · {p.number ?? 'بدون شماره'} · انقضا {formatPersianDate(p.expires_on)}</option>)}</select></label>
        {selected && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field-wrap"><span>شماره پروانه تمدیدی</span><input className="field-input" value={newNumber} onChange={e=>setNewNumber(e.target.value)} /></label>
          <p className="sm:col-span-2 rounded-lg border border-ink-200 p-3 text-sm text-ink-700">تاریخ جدید هنگام امضای مدیر محاسبه می‌شود: اگر پروانه هنوز معتبر باشد، دو سال به تاریخ انقضای فعلی اضافه می‌شود؛ اگر منقضی شده باشد، دو سال از روز تأیید مدیر محاسبه خواهد شد.</p>
          <label className="field-wrap sm:col-span-2"><span>موضوع نامه</span><input className="field-input" value={subject} onChange={e=>setSubject(e.target.value)} /></label>
          <label className="field-wrap sm:col-span-2"><span>متن نامه (قابل ویرایش تا تأیید کارشناسی)</span><textarea className="field-input min-h-40" value={body} onChange={e=>setBody(e.target.value)} /></label>
          <button type="button" className="btn sm:col-span-2" disabled={busy || !selectedPermit || !newNumber.trim() || !body.trim()} onClick={()=>void createDraft()}>{busy?'در حال ثبت…':'ثبت پیش‌نویس تمدید'}</button>
        </div>}
      </>}
    </div>}
    {letters.length === 0 ? <p className="py-6 text-center text-sm text-ink-600">{isDriver ? 'هنوز نامه تمدیدی برای شما ابلاغ نشده است.' : 'نامه تمدیدی در کارتابل وجود ندارد.'}</p> :
      <div className="grid gap-3 md:grid-cols-2">{letters.map(letter=><article key={letter.id} className="rounded-xl border border-ink-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><b>{letter.subject}</b><span className="rounded-full bg-ink-100 px-2 py-1 text-xs">{letter.status==='draft'?'پیش‌نویس':letter.status==='pending_manager'?'در انتظار امضای مدیر':'ابلاغ‌شده'}</span></div>
        {!isDriver && <p className="mt-2 text-sm text-ink-600">گیرنده: {letter.drivers?.[0]?.name ?? 'راننده'} · شماره تمدیدی: {letter.renewed_permit_number}</p>}
        <p className="mt-2 text-xs text-ink-600">{letter.renewed_expires_on ? `اعتبار جدید تا: ${formatPersianDate(letter.renewed_expires_on)}` : `اعتبار فعلی تا: ${formatPersianDate(letter.previous_expires_on)}`}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{letter.body.replace(/[0-9]{4}-[0-9]{2}-[0-9]{2}/g, value => formatPersianDate(value))}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {canCreate && letter.status==='draft' && <button className="btn" type="button" disabled={busy} onClick={()=>void review(letter)}><Send size={14}/> تأیید کارشناسی و ارسال به مدیر</button>}
          {canSign && letter.status==='pending_manager' && <button className="btn" type="button" disabled={busy} onClick={()=>void signAndSend(letter)}><CheckCircle2 size={14}/> امضای نهایی و ابلاغ به راننده</button>}
          {letter.status==='sent' && <button className="btn btn-secondary" type="button" onClick={()=>printLetter(letter)}><Printer size={14}/> {isDriver ? 'مشاهده و چاپ نامه امضاشده' : 'چاپ نسخه بایگانی سازمان'}</button>}
        </div>
      </article>)}</div>}
  </section>;
}
