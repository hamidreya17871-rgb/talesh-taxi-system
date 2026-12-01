import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FilePlus2, Printer, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';

type Props = {
  profile: Profile;
  onNotify?: (message: string, kind?: 'success' | 'error') => void;
};
type Permit = {
  id: string; driver_id: string; owner: string | null; number: string | null;
  expires_on: string; permit_status: string; driver?: { name: string | null } | null;
};
type Renewal = {
  id: string; permit_id: string; driver_id: string; letter_number: string | null;
  renewed_permit_number: string; renewed_expires_on: string; subject: string; body: string;
  status: 'draft' | 'pending_manager' | 'sent'; created_at: string;
  manager_signed_at: string | null; manager_signature_data_url: string | null;
  drivers?: { name: string | null } | null;
};

const today = () => new Date().toISOString().slice(0, 10);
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
  const [newExpiry, setNewExpiry] = useState('');
  const [subject, setSubject] = useState('نامه تمدید پروانه فعالیت تاکسیرانی');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    if (isDriver) {
      const { data, error } = await supabase.from('permit_renewal_letters')
        .select('id,permit_id,driver_id,letter_number,renewed_permit_number,renewed_expires_on,subject,body,status,created_at,manager_signed_at,manager_signature_data_url')
        .eq('status', 'sent').order('sent_at', { ascending: false });
      if (error) onNotify('نامه‌های تمدید دریافت نشد؛ اتصال یا دسترسی حساب را بررسی کنید.', 'error');
      setLetters((data ?? []) as Renewal[]);
    } else {
      const [letterResult, permitResult] = await Promise.all([
        supabase.from('permit_renewal_letters')
          .select('id,permit_id,driver_id,letter_number,renewed_permit_number,renewed_expires_on,subject,body,status,created_at,manager_signed_at,manager_signature_data_url,drivers(name)')
          .order('created_at', { ascending: false }),
        canCreate ? supabase.from('licenses')
          .select('id,driver_id,owner,number,expires_on,permit_status')
          .eq('permit_status', 'approved').lte('expires_on', today())
          .order('expires_on', { ascending: true }) : Promise.resolve({ data: [], error: null }),
      ]);
      if (letterResult.error) onNotify('کارتابل نامه‌های تمدید دریافت نشد.', 'error');
      if (permitResult.error) onNotify('فهرست پروانه‌های منقضی دریافت نشد.', 'error');
      setLetters((letterResult.data ?? []) as Renewal[]);
      const existing = new Set((letterResult.data ?? []).map((item: any) => item.permit_id));
      setPermits(((permitResult.data ?? []) as Permit[]).filter(p => !existing.has(p.id)));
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
    setBody(initialBody(driverName, permit.number ?? '—', newNumber || '—', newExpiry || '—'));
  }

  async function createDraft() {
    if (!canCreate || !selected || !newNumber.trim() || !newExpiry || newExpiry <= selected.expires_on) {
      onNotify('پروانه منقضی‌شده، شماره پروانه جدید و تاریخ اعتبار جدیدتر از تاریخ قبلی را وارد کنید.', 'error');
      return;
    }
    setBusy(true);
    const letterBody = body.replace('با شماره — تا تاریخ —', `با شماره ${newNumber.trim()} تا تاریخ ${formatPersianDate(newExpiry)}`);
    const { error } = await supabase.from('permit_renewal_letters').insert({
      permit_id: selected.id, driver_id: selected.driver_id, renewed_permit_number: newNumber.trim(),
      renewed_expires_on: newExpiry, subject: subject.trim(), body: letterBody.trim(), status: 'draft',
      created_by: profile.user_id,
    });
    setBusy(false);
    if (error) { onNotify(error.message || 'ثبت پیش‌نویس تمدید انجام نشد.', 'error'); return; }
    onNotify('پیش‌نویس نامه تمدید ثبت شد.');
    setSelectedPermit(''); setNewNumber(''); setNewExpiry(''); setBody('');
    await load();
  }

  async function review(letter: Renewal) {
    if (!canCreate || letter.status !== 'draft') return;
    if (!window.confirm('متن و مشخصات نامه را بررسی کرده‌اید؟ نامه برای امضای نهایی به مدیر سازمان ارسال شود؟')) return;
    setBusy(true);
    const { error } = await supabase.from('permit_renewal_letters')
      .update({ status: 'pending_manager' }).eq('id', letter.id).eq('status', 'draft');
    setBusy(false);
    if (error) { onNotify(error.message || 'ثبت تأیید کارشناسی انجام نشد.', 'error'); return; }
    onNotify('تأیید کارشناسی ثبت شد و نامه به کارتابل مدیر سازمان رفت.');
    await load();
  }

  async function signAndSend(letter: Renewal) {
    if (!canSign || letter.status !== 'pending_manager') return;
    if (!profile.signature_data_url) { onNotify('ابتدا امضای خود را در پروفایل ثبت کنید.', 'error'); return; }
    if (!window.confirm('با امضای نهایی، نامه به حساب راننده ارسال و متن آن قفل می‌شود. ادامه می‌دهید؟')) return;
    setBusy(true);
    const { error } = await supabase.from('permit_renewal_letters')
      .update({ status: 'sent' }).eq('id', letter.id).eq('status', 'pending_manager');
    setBusy(false);
    if (error) { onNotify(error.message || 'امضا و ارسال نامه انجام نشد.', 'error'); return; }
    onNotify('نامه با امضای مدیر سازمان صادر و به حساب راننده ارسال شد.');
    await load();
  }

  function printLetter(letter: Renewal) {
    if (letter.status !== 'sent' || !letter.manager_signature_data_url) {
      onNotify('چاپ فقط برای نامه امضاشده و ابلاغ‌شده مجاز است.', 'error'); return;
    }
    const escape = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
    const signature = escape(letter.manager_signature_data_url);
    const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${escape(letter.subject)}</title>
<style>@page{size:A4;margin:22mm}body{font-family:Tahoma,Arial,sans-serif;color:#17243a;line-height:2}.head{text-align:center;border-bottom:2px solid #173b70;padding-bottom:14px}.head h2{margin:0}.meta{display:flex;justify-content:space-between;margin:22px 0}.body{white-space:pre-wrap;min-height:180mm}.sign{margin-top:24px;text-align:left}.sign img{width:125px;height:70px;object-fit:contain}.foot{margin-top:28px;border-top:1px solid #aaa;padding-top:8px;font-size:10px}</style></head><body>
<header class="head"><h2>شهرداری تالش</h2><h3>سازمان حمل‌ونقل و تاکسیرانی</h3></header>
<div class="meta"><span>شماره: ${escape(letter.letter_number ?? letter.renewed_permit_number)}</span><span>تاریخ صدور: ${escape(letter.manager_signed_at ? formatPersianDate(letter.manager_signed_at.slice(0,10)) : '—')}</span></div>
<h3>${escape(letter.subject)}</h3><div class="body">${escape(letter.body)}</div>
<div class="sign"><p>مدیر سازمان</p><img src="${signature}" alt="امضای مدیر سازمان"/></div>
<div class="foot">این نامه به‌صورت الکترونیکی امضا و به حساب کاربری راننده ابلاغ شده است.</div>
<script>window.onload=()=>{const i=[...document.images];Promise.all(i.map(x=>x.complete?Promise.resolve():new Promise(r=>{x.onload=r;x.onerror=r}))).then(()=>window.print())}</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { onNotify('مرورگر اجازه باز کردن پنجره چاپ را نداد.', 'error'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  if (loading) return <section className="panel p-5 text-sm text-ink-600">در حال بارگذاری نامه‌های تمدید…</section>;
  return <section className="panel flex flex-col gap-4 p-4" dir="rtl">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-bold">{isDriver ? 'نامه‌های تمدید ابلاغ‌شده' : 'تمدید پروانه‌های منقضی‌شده'}</h3>
      <p className="mt-1 text-xs text-ink-600">{isDriver ? 'نامه‌های امضاشده را مشاهده و چاپ کنید.' : 'بررسی کارشناسی جدا از امضای نهایی مدیر سازمان است.'}</p></div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}>به‌روزرسانی</button>
    </header>
    {canCreate && <div className="rounded-xl border border-ink-200 p-3">
      <h4 className="mb-3 flex items-center gap-2 font-bold"><FilePlus2 size={17}/> ثبت تمدید و تهیه نامه</h4>
      {permits.length === 0 ? <p className="text-sm text-ink-600">پروانه منقضی‌نشده یا تمدید ثبت‌نشده‌ای وجود ندارد.</p> : <>
        <label className="field-wrap"><span>پروانه منقضی‌شده</span><select className="field-input" value={selectedPermit} onChange={e=>choosePermit(e.target.value)}><option value="">انتخاب پرونده</option>{permits.map(p=><option key={p.id} value={p.id}>{p.owner ?? 'راننده'} · {p.number ?? 'بدون شماره'} · انقضا {formatPersianDate(p.expires_on)}</option>)}</select></label>
        {selected && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field-wrap"><span>شماره پروانه تمدیدی</span><input className="field-input" value={newNumber} onChange={e=>setNewNumber(e.target.value)} /></label>
          <label className="field-wrap"><span>تاریخ پایان اعتبار جدید</span><input className="field-input" type="date" min={selected.expires_on} value={newExpiry} onChange={e=>setNewExpiry(e.target.value)} /></label>
          <label className="field-wrap sm:col-span-2"><span>موضوع نامه</span><input className="field-input" value={subject} onChange={e=>setSubject(e.target.value)} /></label>
          <label className="field-wrap sm:col-span-2"><span>متن نامه (قابل ویرایش تا تأیید کارشناسی)</span><textarea className="field-input min-h-40" value={body} onChange={e=>setBody(e.target.value)} /></label>
          <button type="button" className="btn sm:col-span-2" disabled={busy || !selectedPermit || !newNumber.trim() || !newExpiry || !body.trim()} onClick={()=>void createDraft()}>{busy?'در حال ثبت…':'ثبت پیش‌نویس تمدید'}</button>
        </div>}
      </>}
    </div>}
    {letters.length === 0 ? <p className="py-6 text-center text-sm text-ink-600">{isDriver ? 'هنوز نامه تمدیدی برای شما ابلاغ نشده است.' : 'نامه تمدیدی در کارتابل وجود ندارد.'}</p> :
      <div className="grid gap-3 md:grid-cols-2">{letters.map(letter=><article key={letter.id} className="rounded-xl border border-ink-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><b>{letter.subject}</b><span className="rounded-full bg-ink-100 px-2 py-1 text-xs">{letter.status==='draft'?'پیش‌نویس':letter.status==='pending_manager'?'در انتظار امضای مدیر':'ابلاغ‌شده'}</span></div>
        {!isDriver && <p className="mt-2 text-sm text-ink-600">گیرنده: {letter.drivers?.name ?? 'راننده'} · شماره تمدیدی: {letter.renewed_permit_number}</p>}
        <p className="mt-2 text-xs text-ink-600">اعتبار جدید تا: {formatPersianDate(letter.renewed_expires_on)}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{letter.body}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {canCreate && letter.status==='draft' && <button className="btn" type="button" disabled={busy} onClick={()=>void review(letter)}><Send size={14}/> تأیید کارشناسی و ارسال به مدیر</button>}
          {canSign && letter.status==='pending_manager' && <button className="btn" type="button" disabled={busy} onClick={()=>void signAndSend(letter)}><CheckCircle2 size={14}/> امضای نهایی و ابلاغ به راننده</button>}
          {letter.status==='sent' && <button className="btn btn-secondary" type="button" onClick={()=>printLetter(letter)}><Printer size={14}/> مشاهده و چاپ نامه امضاشده</button>}
        </div>
      </article>)}</div>}
  </section>;
}
