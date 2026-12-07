import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Paperclip, RefreshCw, Send, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import ReportActivity from '@/components/ReportActivity';
import JalaliDateTimeInput from '@/components/JalaliDateTimeInput';
import { formatPersianDateTime } from '@/lib/format';

type CaseDocument = {
  id: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  document_type: string;
};
type InPersonCase = {
  id: string;
  reporter_name: string;
  reporter_phone: string | null;
  accused_driver_name: string | null;
  taxi_identifier: string;
  violation_type: string;
  location: string;
  occurred_at: string | null;
  description: string;
  status: string;
  created_at: string;
  line_violation_report_documents?: CaseDocument[];
};

const BUCKET = 'disciplinary-case-documents';
const MAX_FILES = 8;
const MAX_SIZE = 40 * 1024 * 1024;
const ALLOWED = [
  'application/pdf','image/jpeg','image/png','image/webp',
  'video/mp4','video/webm','video/quicktime',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];
const VIOLATION_TYPES = [
  'دریافت کرایه بیش از نرخ مصوب','رفتار نامناسب با مسافر','عدم رعایت مسیر یا مقررات',
  'امتناع از سوار کردن مسافر','عدم رعایت شئونات و اخلاق حرفه‌ای',
  'وضعیت نامناسب یا نقص فنی خودرو','فعالیت خارج از محدوده مجاز',
  'واگذاری خودرو یا پروانه به غیر','عدم رعایت نوبت و ضوابط پایانه','سایر موارد',
];

export default function InPersonViolationReports({ profile }: { profile: Profile }) {
  const [items, setItems] = useState<InPersonCase[]>([]);
  const [taxi, setTaxi] = useState('');
  const [driver, setDriver] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [phone, setPhone] = useState('');
  const [kind, setKind] = useState(VIOLATION_TYPES[0]);
  const [customKind, setCustomKind] = useState('');
  const [location, setLocation] = useState('');
  const [occurredAt, setOccurredAt] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from('line_violation_reports')
      .select('id,reporter_name,reporter_phone,accused_driver_name,taxi_identifier,violation_type,location,occurred_at,description,status,created_at,line_violation_report_documents(id,file_path,file_name,mime_type,file_size,document_type)')
      .eq('report_source', 'گزارش حضوری').neq('status', 'حذف‌شده')
      .order('created_at', { ascending: false }).limit(100);
    if (queryError) { setError('دریافت گزارش‌های حضوری انجام نشد.'); return; }
    setError('');
    setItems((data ?? []) as InPersonCase[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  function selectFiles(list: FileList | null) {
    const selected = Array.from(list ?? []);
    if (selected.length > MAX_FILES) { setError('حداکثر ۸ فایل برای هر گزارش مجاز است.'); return; }
    if (selected.some(file => !ALLOWED.includes(file.type) || file.size > MAX_SIZE)) {
      setError('نوع فایل پشتیبانی نمی‌شود یا حجم یکی از فایل‌ها بیش از ۴۰ مگابایت است.');
      return;
    }
    setError('');
    setFiles(selected);
  }

  async function uploadDocuments(reportId: string, selected: File[], type: string) {
    let failed = false;
    for (const file of selected) {
      const safeName = file.name.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'document';
      const path = `${reportId}/${crypto.randomUUID()}-${safeName}`;
      const uploaded = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (uploaded.error) { failed = true; continue; }
      const saved = await supabase.from('line_violation_report_documents').insert({
        report_id: reportId, document_type: type, file_path: path,
        file_name: file.name, mime_type: file.type, file_size: file.size, uploaded_by: profile.user_id,
      });
      if (saved.error) {
        await supabase.storage.from(BUCKET).remove([path]);
        failed = true;
      }
    }
    return !failed;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const violation = kind === 'سایر موارد' ? customKind.trim() : kind;
    if (violation.length < 2) { setError('نوع تخلف را مشخص کنید.'); return; }
    setBusy(true); setError(''); setNotice('');
    const now = new Date().toISOString();
    const { data, error: insertError } = await supabase.from('line_violation_reports').insert({
      reporter_user_id: profile.user_id,
      reporter_driver_id: null,
      reporter_name: reporterName.trim(),
      reporter_phone: phone.trim() || null,
      accused_driver_name: driver.trim() || null,
      taxi_identifier: taxi.trim(),
      violation_type: violation,
      location: location.trim(),
      occurred_at: occurredAt ? new Date(occurredAt).toISOString() : null,
      description: description.trim(),
      report_source: 'گزارش حضوری',
      status: 'در حال بررسی',
      reviewed_by: profile.user_id,
      reviewed_at: now,
    }).select('id').single();
    if (insertError || !data?.id) {
      setBusy(false);
      setError('ثبت گزارش حضوری انجام نشد؛ دسترسی بازرسی یا اطلاعات فرم را بررسی کنید.');
      return;
    }
    const docsOk = files.length === 0 || await uploadDocuments(data.id, files, 'گزارش حضوری');
    setTaxi(''); setDriver(''); setReporterName(''); setPhone(''); setKind(VIOLATION_TYPES[0]); setCustomKind('');
    setLocation(''); setOccurredAt(''); setDescription(''); setFiles([]);
    setBusy(false);
    setNotice(docsOk ? 'گزارش حضوری ثبت شد و در کارتابل بازرسی قرار گرفت.' : 'گزارش ثبت شد؛ بارگذاری بعضی پیوست‌ها ناموفق بود و باید دوباره بارگذاری شوند.');
    await load();
  }

  async function referToManager(item: InPersonCase) {
    if (!window.confirm('گزارش پس از بررسی اولیه برای صدور دستور به مدیر سازمان ارجاع شود؟')) return;
    setBusy(true); setError('');
    const now = new Date().toISOString();
    const { data, error: updateError } = await supabase.from('line_violation_reports').update({
      status: 'در انتظار دستور مدیر برای ارجاع',
      settlement_attempted_at: now,
      settlement_note: 'گزارش حضوری دریافت و بررسی اولیه شد؛ جهت صدور دستور بعدی به مدیر سازمان ارجاع می‌شود.',
      reviewed_by: profile.user_id,
      reviewed_at: now,
    }).eq('id', item.id).eq('status', 'در حال بررسی').select('id').maybeSingle();
    setBusy(false);
    if (updateError || !data) { setError('ارجاع انجام نشد؛ وضعیت پرونده یا سطح دسترسی را بررسی کنید.'); return; }
    setNotice('پرونده برای صدور دستور به مدیر سازمان ارجاع شد.');
    await load();
  }

  async function deleteCase(item: InPersonCase) {
    if (!window.confirm(`گزارش حضوری «${item.violation_type}» حذف شود؟ سابقه پرونده برای حسابرسی حفظ می‌شود.`)) return;
    setBusy(true); setError('');
    const now = new Date().toISOString();
    const removal = supabase.from('line_violation_reports').update({
      status: 'حذف‌شده',
      reviewed_by: profile.user_id,
      reviewed_at: now,
      review_note: 'گزارش حضوری بنا به تصمیم مسئول رسیدگی حذف/از جریان کار خارج شد؛ سابقه حسابرسی محفوظ است.',
    }).eq('id', item.id).eq('report_source', 'گزارش حضوری');
    const { error: deleteError } = profile.role === 'admin'
      ? await removal
      : await removal.eq('status', 'در حال بررسی');
    setBusy(false);
    if (deleteError) { setError('حذف انجام نشد؛ پرونده ممکن است قبلاً ارجاع شده باشد.'); return; }
    setNotice('گزارش حضوری حذف شد.');
    await load();
  }

  async function openDocument(doc: CaseDocument) {
    const { data, error: urlError } = await supabase.storage.from(BUCKET).createSignedUrl(doc.file_path, 180);
    if (urlError || !data?.signedUrl) { setError('بازکردن فایل ممکن نشد.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  return <section className="panel flex flex-col gap-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="font-bold">ثبت و رسیدگی به گزارش‌های مکتوب و حضوری</h3>
        <p className="mt-1 text-xs text-ink-600">گزارش‌های دریافت‌شده در محل سازمان یا به‌صورت مکتوب؛ ثبت‌کننده و مسیر رسیدگی در پرونده محفوظ می‌ماند.</p>
      </div>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15}/> تازه‌سازی</button>
    </header>
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 rounded-xl border border-ink-100 bg-ink-50/60 p-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-xs text-ink-600">شماره تاکسی / پلاک خودرو
        <input required maxLength={80} value={taxi} onChange={e => setTaxi(e.target.value)} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">نام راننده مورد گزارش
        <input maxLength={120} value={driver} onChange={e => setDriver(e.target.value)} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">نام و نام خانوادگی گزارش‌دهنده
        <input required minLength={2} maxLength={120} value={reporterName} onChange={e => setReporterName(e.target.value)} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">شماره تماس گزارش‌دهنده (اختیاری)
        <input dir="ltr" maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">نوع تخلف
        <select value={kind} onChange={e => setKind(e.target.value)} className="field-input">
          {VIOLATION_TYPES.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      {kind === 'سایر موارد' && <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">عنوان تخلف جدید
        <input required minLength={2} maxLength={100} value={customKind} onChange={e => setCustomKind(e.target.value)} className="field-input" placeholder="عنوان تخلف را وارد کنید"/>
      </label>}
      <label className="flex flex-col gap-1 text-xs text-ink-600">محل وقوع
        <input required minLength={3} maxLength={240} value={location} onChange={e => setLocation(e.target.value)} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">زمان وقوع (اختیاری)
        <JalaliDateTimeInput id="in-person-occurred-at" value={occurredAt} onChange={setOccurredAt} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">شرح گزارش و خلاصه متن مکتوب
        <textarea required minLength={10} maxLength={5000} rows={4} value={description} onChange={e => setDescription(e.target.value)} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">بارگذاری تصویر نامه، اسکن، PDF یا سایر مدارک
        <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.doc,.docx,.txt" onChange={e => selectFiles(e.target.files)} className="field-input"/>
        <span className="text-[11px] text-ink-500">حداکثر ۸ فایل، هر فایل تا ۴۰ مگابایت؛ مخزن خصوصی و فقط برای کارکنان مجاز قابل مشاهده است.</span>
        {files.length > 0 && <span className="text-xs">{files.map(f => f.name).join('، ')}</span>}
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" className="btn" disabled={busy}><Upload size={15}/>{busy ? 'در حال ثبت…' : 'ثبت گزارش حضوری'}</button>
        {notice && <span className="text-xs text-brand-700">{notice}</span>}
      </div>
    </form>
    {error && <p className="text-sm text-error-500">{error}</p>}
    <div className="flex flex-col gap-3">
      <h4 className="text-sm font-bold">پرونده‌های حضوری ثبت‌شده</h4>
      {items.length === 0 && <p className="text-sm text-ink-500">هنوز گزارشی ثبت نشده است.</p>}
      {items.map(item => <article key={item.id} className="flex flex-col gap-2 rounded-xl border border-ink-100 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm">{item.violation_type} · تاکسی {item.taxi_identifier}</strong>
          <span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{item.status}</span>
        </div>
        <p className="text-xs text-ink-600">راننده: {item.accused_driver_name || 'ثبت نشده'} · ثبت‌کننده: {item.reporter_name}</p>
        <p className="text-xs text-ink-500">زمان وقوع: {formatPersianDateTime(item.occurred_at)} · تاریخ ثبت: {formatPersianDateTime(item.created_at)}</p>
        <p className="whitespace-pre-wrap text-sm leading-6">{item.description}</p>
        {(item.line_violation_report_documents ?? []).map(doc => <button key={doc.id} type="button" onClick={() => void openDocument(doc)} className="flex items-center gap-2 text-right text-xs text-brand-700 underline"><Paperclip size={14}/>{doc.file_name} · {doc.document_type}</button>)}
        <ReportActivity reportId={item.id} profile={profile}/>
        {(item.status === 'در حال بررسی' || profile.role === 'admin') && <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={busy} onClick={() => void referToManager(item)}><Send size={14}/> ارجاع به مدیر سازمان</button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void deleteCase(item)}><Trash2 size={14}/> حذف گزارش</button>
        </div>}
      </article>)}
    </div>
  </section>;
}
