import { useEffect, useState, type FormEvent } from 'react';
import { Check, CheckCircle2, ClipboardList, Copy, Printer, Search, PackageCheck, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type Report = {
  id: string; receipt_code: string; report_kind: 'lost' | 'found'; item_description: string;
  incident_at: string; taxi_row_no: string | null; plate: string | null; reporter_name: string | null;
  reporter_phone: string | null; driver_id: string | null; status: string; staff_note: string | null;
  found_at: string | null; delivered_to: string | null; delivered_phone: string | null;
  delivered_at: string | null; delivery_receipt_note: string | null; created_at: string;
};
type Props = { mode: 'citizen' | 'driver' | 'staff'; profile?: Profile };
type TrackingResult = Pick<Report, 'receipt_code' | 'item_description' | 'status' | 'staff_note' | 'found_at' | 'delivered_at' | 'delivered_to' | 'delivery_receipt_note' | 'created_at'> & { updated_at: string | null };

const statusOptions = ['ثبت‌شده','در حال بررسی','پیدا شده','آماده تحویل','تحویل شد','مختومه'];
const toLocalInput = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0,16);
};
const faDate = (value: string | null) => value ? new Date(value).toLocaleString('fa-IR') : '—';

function makeReceiptCode() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2,12);
  const random = new Uint8Array(5);
  crypto.getRandomValues(random);
  const suffix = Array.from(random, value => value.toString(36).padStart(2, '0')).join('').slice(0,8).toUpperCase();
  return `TJ-${stamp}-${suffix}`;
}

export default function TaxiLostItemsPanel({ mode, profile }: Props) {
  const [rows, setRows] = useState<Report[]>([]);
  const [description, setDescription] = useState('');
  const [incidentAt, setIncidentAt] = useState(toLocalInput(new Date()));
  const [taxiRowNo, setTaxiRowNo] = useState('');
  const [plate, setPlate] = useState('');
  const [reporterName, setReporterName] = useState(profile?.full_name ?? '');
  const [reporterPhone, setReporterPhone] = useState(profile?.phone ?? '');
  const [staffNote, setStaffNote] = useState<Record<string,string>>({});
  const [statusDraft, setStatusDraft] = useState<Record<string,string>>({});
  const [deliveryName, setDeliveryName] = useState<Record<string,string>>({});
  const [deliveryPhone, setDeliveryPhone] = useState<Record<string,string>>({});
  const [deliveryNote, setDeliveryNote] = useState<Record<string,string>>({});
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [receipt, setReceipt] = useState<Partial<Report> | null>(null);\n  const [receiptCopied, setReceiptCopied] = useState(false);
  const [trackingCode, setTrackingCode] = useState('');
  const [trackingResult, setTrackingResult] = useState<TrackingResult | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingMessage, setTrackingMessage] = useState('');

  async function load() {
    if (mode === 'citizen') return;
    const select = supabase.from('taxi_lost_items').select('*').order('created_at', { ascending: false }).limit(500);
    const result = mode === 'driver'
      ? await select.eq('report_kind', 'found')
      : await select;
    if (result.error) { setMessage('دریافت فهرست اشیاء جامانده ممکن نشد.'); return; }
    setRows((result.data ?? []) as Report[]);
  }
  useEffect(() => { void load(); }, [mode]);

  async function trackReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = trackingCode.trim().toUpperCase();
    if (!normalizedCode) return;
    setTrackingBusy(true); setTrackingMessage(''); setTrackingResult(null);
    const { data, error } = await supabase.rpc('track_taxi_lost_item', { p_receipt_code: normalizedCode });
    setTrackingBusy(false);
    if (error) { setTrackingMessage('پیگیری در حال حاضر ممکن نیست. کمی بعد دوباره تلاش کنید.'); return; }
    const result = Array.isArray(data) ? data[0] : data;
    if (!result) { setTrackingMessage('گزارشی با این کد رهگیری پیدا نشد. کد را بررسی کنید.'); return; }
    setTrackingResult(result);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    const code = makeReceiptCode();
    const isCitizen = mode === 'citizen';
    const payload = {
      receipt_code: code,
      report_kind: isCitizen ? 'lost' : 'found',
      item_description: description.trim(),
      incident_at: new Date(incidentAt).toISOString(),
      taxi_row_no: taxiRowNo.trim() || null,
      plate: plate.trim() || null,
      ...(isCitizen ? { reporter_name: reporterName.trim(), reporter_phone: reporterPhone.trim() } : {
        driver_id: profile?.driver_id, reporter_user_id: profile?.user_id,
      }),
    };
    const { error } = await supabase.from('taxi_lost_items').insert(payload);
    setBusy(false);
    if (error) {
      setMessage(isCitizen
        ? 'ثبت گزارش انجام نشد. لطفاً اطلاعات و اتصال اینترنت را بررسی کنید.'
        : 'ثبت اعلام پیدا شدن انجام نشد. لطفاً دوباره تلاش کنید.');
      return;
    }
    const receiptData: Partial<Report> = {
      receipt_code: code, report_kind: isCitizen ? 'lost' : 'found',
      item_description: description.trim(), incident_at: new Date(incidentAt).toISOString(),
      taxi_row_no: taxiRowNo || null, plate: plate || null,
      reporter_name: isCitizen ? reporterName.trim() : profile?.full_name,
      reporter_phone: isCitizen ? reporterPhone.trim() : profile?.phone,
      created_at: new Date().toISOString(), status: 'ثبت‌شده',
    };
    setReceipt(receiptData);\n    setReceiptCopied(false);
    setDescription(''); setTaxiRowNo(''); setPlate('');
    if (mode === 'driver') void load();
    setMessage('گزارش با موفقیت ثبت شد. کد پیگیری و رسید را نگهداری کنید.');
  }

  async function saveStaff(row: Report) {
    const nextStatus = statusDraft[row.id] ?? row.status;
    const isDelivered = nextStatus === 'تحویل شد';
    if (isDelivered && !(deliveryName[row.id] ?? row.delivered_to ?? '').trim()) {
      setMessage('برای ثبت تحویل، نام تحویل‌گیرنده الزامی است.'); return;
    }
    setBusy(true); setMessage('');
    const updates = {
      status: nextStatus,
      staff_note: staffNote[row.id] ?? row.staff_note,
      found_at: nextStatus === 'پیدا شده' || nextStatus === 'آماده تحویل' || isDelivered ? row.found_at ?? new Date().toISOString() : row.found_at,
      delivered_to: isDelivered ? (deliveryName[row.id] ?? row.delivered_to ?? '').trim() : row.delivered_to,
      delivered_phone: isDelivered ? (deliveryPhone[row.id] ?? row.delivered_phone ?? '').trim() || null : row.delivered_phone,
      delivered_at: isDelivered ? row.delivered_at ?? new Date().toISOString() : row.delivered_at,
      delivery_receipt_note: deliveryNote[row.id] ?? row.delivery_receipt_note,
      updated_at: new Date().toISOString(),
      updated_by: profile?.user_id,
    };
    const { error } = await supabase.from('taxi_lost_items').update(updates).eq('id', row.id);
    setBusy(false);
    if (error) { setMessage('ذخیره تغییرات انجام نشد؛ دسترسی و اتصال را بررسی کنید.'); return; }
    setMessage('وضعیت و اطلاعات رسید ذخیره شد.');
    await load();
  }

  const visibleRows = rows.filter(row => [row.receipt_code,row.item_description,row.taxi_row_no,row.plate,row.reporter_name,row.reporter_phone].some(value => String(value ?? '').toLocaleLowerCase('fa').includes(query.toLocaleLowerCase('fa'))));

  return (
    <section className="panel flex flex-col gap-4" dir="rtl">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><PackageCheck size={22}/></span>
        <div><h2 className="font-extrabold">اشیاء جامانده در تاکسی</h2>
          <p className="mt-1 text-xs leading-6 text-ink-600">{mode === 'citizen' ? 'اگر وسیله‌ای در تاکسی جا گذاشته‌اید، مشخصات آن را ثبت کنید.' : mode === 'driver' ? 'اشیایی را که در تاکسی پیدا کرده‌اید اعلام کنید.' : 'بررسی گزارش‌ها، تطبیق اشیاء پیدا‌شده و ثبت تحویل به شهروند.'}</p>
        </div>
      </div>

      {(mode === 'citizen' || mode === 'driver') && (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <label className="field-wrap sm:col-span-2"><span>مشخصات کلی شیء {mode === 'citizen' ? '(الزامی)' : '(الزامی)'}</span>
            <textarea className="field-input min-h-24" value={description} onChange={e => setDescription(e.target.value)} minLength={5} maxLength={1500} placeholder="مثلاً کیف دستی مشکی، محتویات یا نشانه‌های قابل تشخیص…" required/>
          </label>
          <label className="field-wrap"><span>تاریخ و ساعت {mode === 'citizen' ? 'جا ماندن' : 'پیدا شدن'} (الزامی)</span><input className="field-input" type="datetime-local" value={incidentAt} onChange={e => setIncidentAt(e.target.value)} required/></label>
          <label className="field-wrap"><span>ردیف تاکسی (اختیاری)</span><input className="field-input" value={taxiRowNo} onChange={e => setTaxiRowNo(e.target.value)} maxLength={30}/></label>
          <label className="field-wrap"><span>شماره پلاک (اختیاری)</span><input className="field-input" value={plate} onChange={e => setPlate(e.target.value)} maxLength={30}/></label>
          {mode === 'citizen' && <>
            <label className="field-wrap"><span>نام و نام خانوادگی</span><input className="field-input" value={reporterName} onChange={e => setReporterName(e.target.value)} maxLength={120} required/></label>
            <label className="field-wrap"><span>شماره تماس برای هماهنگی</span><input className="field-input" type="tel" value={reporterPhone} onChange={e => setReporterPhone(e.target.value)} maxLength={30} required/></label>
          </>}
          {message && <p className="rounded-lg bg-ink-50 p-3 text-sm sm:col-span-2">{message}</p>}
          <button className="btn justify-self-start sm:col-span-2" type="submit" disabled={busy || (mode === 'driver' && !profile?.driver_id)}><Plus size={16}/>{busy ? 'در حال ثبت…' : mode === 'citizen' ? 'ثبت گزارش و دریافت رسید' : 'اعلام پیدا شدن شیء'}</button>
        </form>
      )}

      {mode === 'citizen' && <section className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
        <h3 className="font-bold">پیگیری گزارش با کد رهگیری</h3>
        <p className="mt-1 text-xs leading-6 text-ink-600">کدی را که هنگام ثبت گزارش دریافت کرده‌اید وارد کنید تا آخرین وضعیت آن نمایش داده شود.</p>
        <form onSubmit={trackReport} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input className="field-input min-w-0 flex-1" dir="ltr" value={trackingCode} onChange={event => setTrackingCode(event.target.value.toUpperCase())} placeholder="مثلاً TJ-…" required maxLength={32}/>
          <button type="submit" className="btn" disabled={trackingBusy}>{trackingBusy ? 'در حال بررسی…' : 'پیگیری وضعیت'}</button>
        </form>
        {trackingMessage && <p className="mt-2 rounded-lg bg-white p-2 text-sm">{trackingMessage}</p>}
        {trackingResult && <article className="mt-3 rounded-xl border border-ink-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>کد: <bdi>{trackingResult.receipt_code}</bdi></strong><span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-bold text-brand-800">{trackingResult.status}</span></div>
          <p className="mt-2 text-sm leading-7">شرح گزارش: {trackingResult.item_description}</p>
          <p className="mt-1 text-xs text-ink-600">آخرین به‌روزرسانی: {faDate(trackingResult.updated_at || trackingResult.created_at)}</p>
          {trackingResult.found_at && <p className="mt-2 text-sm font-semibold text-green-700">شیء پیدا شده است. برای هماهنگی تحویل با سازمان تاکسیرانی تماس بگیرید.</p>}
          {trackingResult.staff_note && <p className="mt-2 rounded-lg bg-ink-50 p-2 text-sm">توضیح کارشناس: {trackingResult.staff_note}</p>}
          {trackingResult.delivered_at && <p className="mt-2 text-sm">تاریخ تحویل: {faDate(trackingResult.delivered_at)} · تحویل‌گیرنده: {trackingResult.delivered_to || '—'}</p>}
          {trackingResult.delivery_receipt_note && <p className="mt-1 text-sm">توضیحات رسید: {trackingResult.delivery_receipt_note}</p>}
        </article>}
      </section>}

      {mode === 'staff' && <>
        <div className="flex flex-wrap items-center gap-2"><label className="relative min-w-[220px] flex-1"><Search className="absolute right-3 top-3 text-ink-400" size={16}/><input className="field-input pr-9" value={query} onChange={e => setQuery(e.target.value)} placeholder="جست‌وجو در گزارش‌ها، کد پیگیری، پلاک…"/></label><button className="btn btn-secondary" type="button" onClick={() => void load()}>به‌روزرسانی</button></div>
        {visibleRows.length === 0 && <p className="text-sm text-ink-600">گزارشی برای نمایش وجود ندارد.</p>}
        {visibleRows.map(row => <article key={row.id} className="rounded-xl border border-ink-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{row.report_kind === 'lost' ? 'گزارش شهروند' : 'اعلام راننده'} · {row.receipt_code}</strong><span className="rounded-full bg-ink-100 px-2 py-1 text-xs">{row.status}</span></div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{row.item_description}</p>
          <div className="mt-2 grid gap-1 text-xs text-ink-600 sm:grid-cols-2">
            <span>زمان رویداد: {faDate(row.incident_at)}</span><span>ردیف تاکسی: {row.taxi_row_no || '—'}</span><span>پلاک: {row.plate || '—'}</span><span>ثبت‌کننده: {row.reporter_name || 'راننده'}</span><span>تماس: {row.reporter_phone || '—'}</span><span>ثبت سامانه: {faDate(row.created_at)}</span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="field-wrap"><span>وضعیت</span><select className="field-input" value={statusDraft[row.id] ?? row.status} onChange={e => setStatusDraft(old => ({...old,[row.id]:e.target.value}))}>{statusOptions.map(status => <option key={status}>{status}</option>)}</select></label>
            <label className="field-wrap"><span>یادداشت کارشناس</span><input className="field-input" value={staffNote[row.id] ?? row.staff_note ?? ''} onChange={e => setStaffNote(old => ({...old,[row.id]:e.target.value}))}/></label>
            {(statusDraft[row.id] ?? row.status) === 'تحویل شد' && <>
              <label className="field-wrap"><span>نام تحویل‌گیرنده (الزامی)</span><input className="field-input" value={deliveryName[row.id] ?? row.delivered_to ?? ''} onChange={e => setDeliveryName(old => ({...old,[row.id]:e.target.value}))}/></label>
              <label className="field-wrap"><span>شماره تماس تحویل‌گیرنده</span><input className="field-input" value={deliveryPhone[row.id] ?? row.delivered_phone ?? ''} onChange={e => setDeliveryPhone(old => ({...old,[row.id]:e.target.value}))}/></label>
              <label className="field-wrap sm:col-span-2"><span>توضیحات رسید تحویل</span><textarea className="field-input" value={deliveryNote[row.id] ?? row.delivery_receipt_note ?? ''} onChange={e => setDeliveryNote(old => ({...old,[row.id]:e.target.value}))}/></label>
            </>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn" disabled={busy} onClick={() => void saveStaff(row)}><CheckCircle2 size={15}/>ذخیره تغییرات</button>{row.status === 'تحویل شد' && <button type="button" className="btn btn-secondary" onClick={() => { setReceipt(row); setReceiptCopied(false); }}><Printer size={15}/>چاپ رسید تحویل</button>}</div>
        </article>)}
      </>}
      {mode === 'driver' && <div className="border-t border-ink-100 pt-3"><h3 className="mb-2 flex items-center gap-2 font-bold"><ClipboardList size={17}/>اعلام‌های قبلی من</h3>{rows.length === 0 ? <p className="text-sm text-ink-600">هنوز شیء پیدا‌شده‌ای اعلام نکرده‌اید.</p> : rows.map(row => <div key={row.id} className="border-b border-ink-100 py-2 text-sm"><p className="font-semibold">{row.receipt_code} · {row.status}</p><p className="text-ink-600">{row.item_description}</p></div>)}</div>}
      {message && mode === 'staff' && <p className="rounded-lg bg-ink-50 p-3 text-sm">{message}</p>}

      {receipt && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-3" role="dialog" aria-modal="true">
        <div className="w-full max-w-lg rounded-2xl bg-white p-5 text-ink-900 shadow-xl">
          <div id="lost-item-receipt" className="border-2 border-dashed border-ink-300 p-4 text-center">
            <img src="/talesh-taxi-logo.webp" alt="" className="mx-auto mb-2 h-16 w-16 object-contain"/>
            <h2 className="text-lg font-extrabold">سازمان تاکسیرانی شهرداری تالش</h2>
            <h3 className="mt-2 font-bold">{receipt.status === 'تحویل شد' ? 'رسید تحویل شیء پیدا‌شده' : 'رسید ثبت گزارش شیء جامانده / پیدا‌شده'}</h3>
            <p className="mt-3 text-sm">کد پیگیری: <b dir="ltr">{receipt.receipt_code}</b></p>
            <p className="mt-2 text-right text-sm leading-7">شرح شیء: {receipt.item_description}</p>
            <p className="mt-1 text-right text-sm">تاریخ و ساعت رویداد: {faDate(receipt.incident_at ?? null)}</p>
            <p className="mt-1 text-right text-sm">ردیف تاکسی: {receipt.taxi_row_no || '—'} · پلاک: {receipt.plate || '—'}</p>
            <p className="mt-1 text-right text-sm">نام: {receipt.reporter_name || receipt.delivered_to || '—'} · تماس: {receipt.reporter_phone || receipt.delivered_phone || '—'}</p>
            {receipt.delivered_at && <p className="mt-2 text-right text-sm">زمان تحویل: {faDate(receipt.delivered_at)} · تحویل‌گیرنده: {receipt.delivered_to}</p>}
            {receipt.delivery_receipt_note && <p className="mt-1 text-right text-sm">توضیحات: {receipt.delivery_receipt_note}</p>}
            <p className="mt-4 border-t border-ink-200 pt-2 text-xs text-ink-500">این رسید جهت پیگیری و ثبت سوابق صادر شده است.</p>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={() => setReceipt(null)}>بستن</button><button type="button" className="btn btn-secondary" onClick={async () => { if (!receipt.receipt_code) return; try { await navigator.clipboard.writeText(receipt.receipt_code); setReceiptCopied(true); } catch { setReceiptCopied(false); } }}>{receiptCopied ? <Check size={15}/> : <Copy size={15}/>} {receiptCopied ? 'کد کپی شد' : 'کپی کد رهگیری'}</button><button type="button" className="btn" onClick={() => window.print()}><Printer size={15}/>چاپ رسید</button></div>
        </div>
      </div>}
      <style>{`@media print { body * { visibility: hidden !important; } #lost-item-receipt, #lost-item-receipt * { visibility: visible !important; } #lost-item-receipt { position: fixed; inset: 0; width: 100%; background: white; } }`}</style>
    </section>
  );
}
