import { useEffect, useState, type FormEvent } from 'react';
import { MapPin, MessageSquare, RefreshCw, Send, Star } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import TaxiLostItemsPanel from '@/components/TaxiLostItemsPanel';

type Line = { id: string; name: string; code: string | null };
type Station = { id: string; line_name: string; name: string; address: string | null; description: string | null; display_order: number };
type PublicDriver = { id: string; plate: string | null; taxi_row_no: string | null };
type FeedbackType = 'نظر' | 'انتقاد' | 'پیشنهاد';
type PublicFeedback = { id: string; driver_id: string; rating: number; feedback_type: FeedbackType; message: string; created_at: string };

export default function CitizenPortal() {
  const [lines, setLines] = useState<Line[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [drivers, setDrivers] = useState<PublicDriver[]>([]);
  const [publicFeedback, setPublicFeedback] = useState<PublicFeedback[]>([]);
  const [feedbackError, setFeedbackError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [driverError, setDriverError] = useState('');
  const [driverId, setDriverId] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const [rating, setRating] = useState('5');
  const [feedbackType, setFeedbackType] = useState<FeedbackType>('نظر');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [website, setWebsite] = useState('');

  async function load() {
    setLoading(true);
    setError(false);
    const [lineResult, stationResult, driverResult, feedbackResult] = await Promise.all([
      supabase.from('taxi_lines').select('id,name,code').eq('is_active', true).order('name'),
      supabase.from('citizen_taxi_stations').select('id,line_name,name,address,description,display_order').order('line_name', { ascending: true }).order('display_order', { ascending: true }),
      supabase.from('citizen_public_taxi_drivers').select('id,plate,taxi_row_no').order('taxi_row_no'),
      supabase.from('citizen_driver_feedback').select('id,driver_id,rating,feedback_type,message,created_at').eq('status', 'تأییدشده').order('created_at', { ascending: false }).limit(300),
    ]);
    if (lineResult.error || stationResult.error) setError(true);
    else {
      setLines((lineResult.data ?? []) as Line[]);
      setStations((stationResult.data ?? []) as Station[]);
    }
    if (driverResult.error) {
      setDrivers([]);
      setDriverError('فهرست رانندگان هنوز در پایگاه داده فعال نشده است.');
    } else {
      setDrivers((driverResult.data ?? []) as PublicDriver[]);
      setDriverError('');
    }
    if (feedbackResult.error) {
      setPublicFeedback([]);
      setFeedbackError('نمایش بازخوردهای تأییدشده فعلاً در دسترس نیست.');
    } else {
      setPublicFeedback((feedbackResult.data ?? []) as PublicFeedback[]);
      setFeedbackError('');
    }
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (website) return;
    if (!driverId || !message.trim() || message.trim().length < 10) {
      setFeedbackMessage('راننده و متن نظر (حداقل ۱۰ نویسه) را وارد کنید.');
      return;
    }
    setBusy(true);
    setFeedbackMessage('');
    const { error: insertError } = await supabase.from('citizen_driver_feedback').insert({
      driver_id: driverId,
      rating: Number(rating),
      feedback_type: feedbackType,
      message: message.trim(),
    });
    setBusy(false);
    if (insertError) {
      setFeedbackMessage('ثبت نظر انجام نشد؛ لطفاً اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.');
      return;
    }
    setDriverId('');
    setRating('5');
    setFeedbackType('نظر');
    setMessage('');
    setFeedbackMessage('از بازخورد شما سپاسگزاریم. نظر برای بررسی به سازمان ارسال شد.');
  }

  return (
    <main dir="rtl" className="min-h-screen bg-ink-100 px-4 py-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <header className="panel flex items-center gap-3">
          <img src="/talesh-taxi-logo.webp" alt="نشان تاکسیرانی تالش" className="h-16 w-16 object-contain"/>
          <div><h1 className="text-xl font-extrabold">بخش شهروندان</h1><p className="mt-1 text-sm text-ink-600">اطلاعات عمومی خطوط و ایستگاه‌های تاکسی تالش</p></div>
        </header>
        <div className="panel flex items-center justify-between gap-3">
          <div><h2 className="font-bold">خطوط و ایستگاه‌ها</h2><p className="mt-1 text-xs text-ink-600">اطلاعات عمومی خطوط تاکسی تالش</p></div>
          <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/>به‌روزرسانی</button>
        </div>
        {loading ? <p className="panel text-center">در حال دریافت اطلاعات…</p> : error ? <p className="panel text-sm text-red-700">دریافت اطلاعات خطوط و ایستگاه‌ها ممکن نشد. دوباره تلاش کنید.</p> : lines.length === 0 ? <p className="panel text-sm text-ink-600">هنوز خط فعالی ثبت نشده است.</p> : lines.map(line => {
          const items = stations.filter(station => station.line_name === line.name);
          return (
            <section key={line.id} className="panel">
              <h3 className="mb-3 font-bold">{line.name}{line.code ? ' · ' + line.code : ''}</h3>
              {items.length === 0 ? <p className="text-sm text-ink-500">برای این خط هنوز ایستگاهی ثبت نشده است.</p> : <div className="grid gap-2 sm:grid-cols-2">
                {items.map(station => <article key={station.id} className="rounded-xl border border-ink-100 p-3">
                  <p className="flex items-center gap-2 font-semibold"><MapPin size={16} className="text-brand-700"/>{station.name}</p>
                  {station.address && <p className="mt-1 text-sm text-ink-600">{station.address}</p>}
                  {station.description && <p className="mt-1 text-xs text-ink-500">{station.description}</p>}
                </article>)}
              </div>}
            </section>
          );
        })}
        <section className="panel flex flex-col gap-3">
          <div><h2 className="flex items-center gap-2 font-bold"><Star size={18} className="text-gold-500"/> امتیازدهی و ثبت نظر درباره رانندگان</h2><p className="mt-1 text-sm leading-6 text-ink-600">راننده را انتخاب کنید و نظر، انتقاد یا پیشنهاد خود را همراه با امتیاز ثبت کنید. بازخوردها پیش از هرگونه استفاده عمومی توسط سازمان بررسی می‌شوند.</p></div>
          {driverError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{driverError}</p>}
          <form onSubmit={submitFeedback} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">راننده تاکسی
              <input type="search" className="field-input" placeholder="جست‌وجو بر اساس ردیف یا پلاک…" value={driverSearch} onChange={event => setDriverSearch(event.target.value)} aria-label="جست‌وجوی راننده"/>
              <select className="field-input" value={driverId} onChange={event => setDriverId(event.target.value)} required>
                <option value="">انتخاب راننده</option>
                {drivers.filter(driver => [driver.taxi_row_no, driver.plate].some(value => String(value ?? '').toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa')))).map(driver => <option key={driver.id} value={driver.id}>ردیف {driver.taxi_row_no || '—'} · {driver.plate || 'بدون پلاک'}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">نوع بازخورد
                <select className="field-input" value={feedbackType} onChange={event => setFeedbackType(event.target.value as FeedbackType)}>
                  <option value="نظر">نظر</option><option value="انتقاد">انتقاد</option><option value="پیشنهاد">پیشنهاد</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">امتیاز راننده
                <select className="field-input" value={rating} onChange={event => setRating(event.target.value)}>
                  <option value="5">۵ ستاره - عالی</option><option value="4">۴ ستاره - خوب</option><option value="3">۳ ستاره - متوسط</option><option value="2">۲ ستاره - ضعیف</option><option value="1">۱ ستاره - بسیار ضعیف</option>
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm">متن نظر، انتقاد یا پیشنهاد
              <textarea className="field-input min-h-28" rows={4} minLength={10} maxLength={2000} value={message} onChange={event => setMessage(event.target.value)} placeholder="لطفاً تجربه یا پیشنهاد خود را دقیق بنویسید…" required/>
            </label>
            <label className="hidden" aria-hidden="true">وب‌سایت<input tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)}/></label>
            {feedbackMessage && <p className="rounded-lg bg-ink-50 p-3 text-sm text-ink-700">{feedbackMessage}</p>}
            <button type="submit" className="btn self-start" disabled={busy || drivers.length === 0}><Send size={15}/>{busy ? 'در حال ثبت…' : 'ثبت بازخورد'}</button>
          </form>
        </section>
        <section className="panel flex flex-col gap-3">
          <div><h2 className="flex items-center gap-2 font-bold"><Star size={18} className="text-gold-500"/> امتیاز و نظرهای تأییدشده رانندگان</h2><p className="mt-1 text-sm leading-6 text-ink-600">فقط بازخوردهایی نمایش داده می‌شوند که پس از بررسی سازمان تأیید شده‌اند.</p></div>
          {feedbackError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{feedbackError}</p>}
          {!feedbackError && publicFeedback.length === 0 && <p className="text-sm text-ink-600">هنوز بازخورد تأییدشده‌ای برای نمایش وجود ندارد.</p>}
          {drivers.filter(driver => publicFeedback.some(row => row.driver_id === driver.id)).map(driver => {
            const rows = publicFeedback.filter(row => row.driver_id === driver.id);
            const average = rows.reduce((sum, row) => sum + row.rating, 0) / rows.length;
            return (
              <article key={driver.id} className="rounded-xl border border-ink-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-bold">ردیف {driver.taxi_row_no || '—'}</p><p className="text-xs text-ink-500">شماره پلاک: {driver.plate || 'ثبت نشده'}</p></div>
                  <p className="flex items-center gap-1 text-sm font-bold text-gold-600"><Star size={15} fill="currentColor"/>{average.toLocaleString('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} از ۵ · {rows.length.toLocaleString('fa-IR')} نظر</p>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {rows.slice(0, 3).map(row => (
                    <div key={row.id} className="rounded-lg bg-ink-50 p-3">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500"><span>{row.feedback_type} · {new Date(row.created_at).toLocaleDateString('fa-IR')}</span><span className="font-bold text-gold-600">{row.rating} از ۵ ★</span></div>
                      <p className="whitespace-pre-wrap text-sm leading-7">{row.message}</p>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </section>
        <TaxiLostItemsPanel mode="citizen" />
        <a href="/report.html" className="btn flex items-center justify-center gap-2"><MessageSquare size={17}/>ثبت گزارش یا شکایت شهروندی</a>
        <p className="text-center text-xs text-ink-500">سازمان تاکسیرانی شهرداری تالش</p>
      </div>
    </main>
  );
}
