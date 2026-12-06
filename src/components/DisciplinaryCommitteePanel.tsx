import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FileImage, FileText, FileVideo, Gavel, Paperclip, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import ProfileAvatar from '@/components/ProfileAvatar';
import ReportActivity from '@/components/ReportActivity';
import DisciplinaryCommitteeDecision from '@/components/DisciplinaryCommitteeDecision';
import DisciplinaryCaseAdminActions from '@/components/DisciplinaryCaseAdminActions';

type CaseDocument = { id: string; file_path: string; file_name: string; mime_type: string; file_size: number; document_type: string; };
type CommitteeCase = {
  id: string;
  status: string;
  reporter_user_id: string;
  reporter_name: string;
  reporter_phone: string | null;
  accused_driver_name: string | null;
  taxi_identifier: string;
  violation_type: string;
  location: string;
  occurred_at: string | null;
  description: string;
  settlement_note: string | null;
  committee_minutes_draft: string | null;
  committee_verdict_draft: string | null;
  committee_note: string | null;
  committee_decision: string | null;
  committee_manager_member_name: string | null; committee_manager_opinion: string | null; committee_manager_vote: string | null;
  committee_council_member_name: string | null; committee_council_opinion: string | null; committee_council_vote: string | null;
  committee_taxi_member_name: string | null; committee_taxi_opinion: string | null; committee_taxi_vote: string | null;
  created_at: string;
  line_violation_report_documents?: CaseDocument[];
};

const BUCKET = 'disciplinary-case-documents';
const MAX_SIZE = 40 * 1024 * 1024;
const ALLOWED = [
  'application/pdf','image/jpeg','image/png','image/webp',
  'video/mp4','video/webm','video/quicktime',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];
const DECISIONS = ['عدم احراز تخلف', 'تذکر کتبی', 'اخطار رسمی', 'تعلیق موقت فعالیت', 'پیشنهاد لغو پروانه فعالیت', 'تکمیل تحقیقات و ارائه مستندات'];
const DOCUMENT_TYPES = ['مدرک پرونده','صورتجلسه','پیش‌نویس رأی','رأی نهایی'];

export default function DisciplinaryCommitteePanel({ profile }: { profile: Profile }) {
  const [cases, setCases] = useState<CommitteeCase[]>([]);
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [minutes, setMinutes] = useState<Record<string, string>>({});
  const [verdictDrafts, setVerdictDrafts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [docTypes, setDocTypes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showIntake, setShowIntake] = useState(false);
  const [intakeTaxi, setIntakeTaxi] = useState('');
  const [intakeDriver, setIntakeDriver] = useState('');
  const [intakeKind, setIntakeKind] = useState('');
  const [intakeLocation, setIntakeLocation] = useState('');
  const [intakeDescription, setIntakeDescription] = useState('');

  const load = useCallback(async () => {
    let query = supabase.from('line_violation_reports')
      .select('id,status,reporter_user_id,reporter_name,reporter_phone,accused_driver_name,taxi_identifier,violation_type,location,occurred_at,description,settlement_note,committee_minutes_draft,committee_verdict_draft,committee_note,committee_decision,created_at,committee_manager_member_name,committee_manager_opinion,committee_manager_vote,committee_manager_user_id,committee_manager_at,committee_council_member_name,committee_council_opinion,committee_council_vote,committee_council_user_id,committee_council_at,committee_taxi_member_name,committee_taxi_opinion,committee_taxi_vote,committee_taxi_user_id,committee_taxi_at,line_violation_report_documents(id,file_path,file_name,mime_type,file_size,document_type)');
    query = query.is('deleted_at', null);
    query = profile.role === 'admin'
      ? query.in('status', ['ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی'])
      : query.eq('status', 'ارجاع به کمیته انضباطی');
    const { data, error: queryError } = await query.order('committee_referred_at', { ascending: true });
    if (queryError) { setError('دریافت پرونده‌های کمیته انضباطی انجام نشد.'); return; }
    setError('');
    const rows = (data ?? []) as CommitteeCase[];
    setCases(rows);
    setMinutes(old => Object.fromEntries(rows.map(row => [row.id, old[row.id] ?? row.committee_minutes_draft ?? ''])));
    setVerdictDrafts(old => Object.fromEntries(rows.map(row => [row.id, old[row.id] ?? row.committee_verdict_draft ?? ''])));
    setNotes(old => Object.fromEntries(rows.map(row => [row.id, old[row.id] ?? row.committee_note ?? ''])));
  }, [profile.role]);

  useEffect(() => { void load(); }, [load]);

  async function registerIncomingCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (intakeKind.trim().length < 2 || intakeDescription.trim().length < 10) {
      setError('نوع تخلف و شرح پرونده را کامل وارد کنید.');
      return;
    }
    setBusyId('new'); setError(''); setNotice('');
    const now = new Date().toISOString();
    const { error: insertError } = await supabase.from('line_violation_reports').insert({
      reporter_user_id: profile.user_id,
      reporter_driver_id: null,
      reporter_name: profile.full_name,
      reporter_phone: profile.phone || null,
      accused_driver_name: intakeDriver.trim() || null,
      taxi_identifier: intakeTaxi.trim(),
      violation_type: intakeKind.trim(),
      location: intakeLocation.trim() || 'محل در اسناد پرونده',
      description: intakeDescription.trim(),
      report_source: 'ورود کمیته',
      status: 'در انتظار دستور مدیر برای ارجاع',
      settlement_attempted_at: now,
      settlement_note: 'پرونده ورودی توسط کمیته ثبت شده و برای صدور دستور ارجاع به مدیر سازمان ارسال می‌شود.',
      reviewed_by: profile.user_id,
      reviewed_at: now,
    });
    setBusyId(null);
    if (insertError) { setError('ثبت پرونده ورودی انجام نشد؛ دسترسی یا اطلاعات را بررسی کنید.'); return; }
    setIntakeTaxi(''); setIntakeDriver(''); setIntakeKind(''); setIntakeLocation(''); setIntakeDescription('');
    setShowIntake(false);
    setNotice('پرونده ثبت و برای صدور دستور به مدیر سازمان ارسال شد.');
  }

  async function saveDraft(item: CommitteeCase) {
    setBusyId(item.id); setError(''); setNotice('');
    const { data, error: saveError } = await supabase.from('line_violation_reports').update({
      committee_minutes_draft: minutes[item.id]?.trim() || null,
      committee_verdict_draft: verdictDrafts[item.id]?.trim() || null,
      committee_note: notes[item.id]?.trim() || null,
    }).eq('id', item.id).in('status', profile.role === 'admin'
        ? ['ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی']
        : ['ارجاع به کمیته انضباطی']).select('id').maybeSingle();
    setBusyId(null);
    if (saveError || !data) { setError('ذخیره پیش‌نویس انجام نشد؛ وضعیت پرونده یا مجوز را بررسی کنید.'); return; }
    setNotice('پیش‌نویس صورت‌جلسه و رأی ذخیره شد.');
    await load();
  }

  async function uploadDocument(item: CommitteeCase, selected: File | undefined) {
    if (!selected) return;
    if (!ALLOWED.includes(selected.type) || selected.size > MAX_SIZE) {
      setError('نوع فایل پشتیبانی نمی‌شود یا حجم آن بیش از ۴۰ مگابایت است.');
      return;
    }
    setBusyId(item.id); setError(''); setNotice('');
    const safeName = selected.name.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'document';
    const path = `${item.id}/${crypto.randomUUID()}-${safeName}`;
    const uploaded = await supabase.storage.from(BUCKET).upload(path, selected, { contentType: selected.type, upsert: false });
    if (uploaded.error) { setBusyId(null); setError('بارگذاری فایل انجام نشد.'); return; }
    const saved = await supabase.from('line_violation_report_documents').insert({
      report_id: item.id,
      document_type: docTypes[item.id] || 'مدرک پرونده',
      file_path: path,
      file_name: selected.name,
      mime_type: selected.type,
      file_size: selected.size,
      uploaded_by: profile.user_id,
    });
    if (saved.error) {
      await supabase.storage.from(BUCKET).remove([path]);
      setBusyId(null); setError('ثبت مشخصات فایل انجام نشد؛ فایل موقت پاک شد.'); return;
    }
    setBusyId(null); setNotice('مدرک به پرونده پیوست شد.');
    await load();
  }

  async function updateDocumentType(item: CommitteeCase, doc: CaseDocument, documentType: string) {
    setBusyId(item.id); setError('');
    const { error: updateError } = await supabase.from('line_violation_report_documents')
      .update({ document_type: documentType }).eq('id', doc.id).eq('report_id', item.id);
    setBusyId(null);
    if (updateError) { setError('ویرایش نوع سند انجام نشد.'); return; }
    setNotice('مشخصات سند ویرایش شد.');
    await load();
  }

  async function deleteDocument(item: CommitteeCase, doc: CaseDocument) {
    if (!window.confirm(`فایل «${doc.file_name}» از پرونده حذف شود؟`)) return;
    setBusyId(item.id); setError('');
    const removed = await supabase.storage.from(BUCKET).remove([doc.file_path]);
    if (removed.error) { setBusyId(null); setError('حذف فایل از مخزن انجام نشد.'); return; }
    const { error: deleteError } = await supabase.from('line_violation_report_documents').delete().eq('id', doc.id);
    setBusyId(null);
    if (deleteError) { setError('حذف مشخصات فایل انجام نشد؛ با مدیر سامانه تماس بگیرید.'); return; }
    setNotice('مدرک حذف شد.');
    await load();
  }

  async function openDocument(doc: CaseDocument) {
    const { data, error: urlError } = await supabase.storage.from(BUCKET).createSignedUrl(doc.file_path, 180);
    if (urlError || !data?.signedUrl) { setError('باز کردن مستند پرونده انجام نشد.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function issueVerdict(item: CommitteeCase) {
    const decision = decisions[item.id];
    const minute = minutes[item.id]?.trim() ?? '';
    const verdict = verdictDrafts[item.id]?.trim() ?? '';
    if (!decision) { setError('ابتدا نوع رأی را انتخاب کنید.'); return; }
    if (minute.length < 20) { setError('برای صدور رأی، صورت‌جلسه باید حداقل ۲۰ نویسه داشته باشد.'); return; }
    if (verdict.length < 20) { setError('متن پیش‌نویس رأی باید حداقل ۲۰ نویسه داشته باشد.'); return; }
    if (!item.committee_manager_member_name || !item.committee_manager_opinion || !item.committee_manager_vote || !item.committee_council_member_name || !item.committee_council_opinion || !item.committee_council_vote || !item.committee_taxi_member_name || !item.committee_taxi_opinion || !item.committee_taxi_vote) { setError('برای صدور رأی، نظر و رأی هر سه عضو کمیته باید ثبت شده باشد.'); return; }
    if (!window.confirm('پس از ارسال، رأی برای تأیید نهایی و دستور اجرا به مدیر سازمان می‌رود. ادامه می‌دهید؟')) return;
    setBusyId(item.id); setError(''); setNotice('');
    const { error: updateError } = await supabase.from('line_violation_reports').update({
      committee_minutes_draft: minute,
      committee_verdict_draft: verdict,
      committee_decision: decision,
      committee_note: notes[item.id]?.trim() || verdict,
      committee_decided_by: profile.user_id,
      committee_decided_at: new Date().toISOString(),
      status: 'رأی صادر شد - در انتظار تأیید مدیر',
    }).eq('id', item.id).eq('status', 'ارجاع به کمیته انضباطی');
    setBusyId(null);
    if (updateError) { setError('ثبت رأی انجام نشد. سطح دسترسی یا وضعیت پرونده را بررسی کنید.'); return; }
    setNotice('صورت‌جلسه و رأی برای تأیید نهایی به مدیر سازمان ارسال شد.');
    await load();
  }

  return <section className="panel flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Gavel size={19} className="text-brand-600"/>
        <div>
          <h3 className="font-bold">کارتابل کمیته انضباطی</h3>
          <p className="text-xs text-ink-600">ثبت پرونده ورودی، رسیدگی، تنظیم صورت‌جلسه، مستندات و پیش‌نویس رأی</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15}/> تازه‌سازی</button>
        <button type="button" className="btn" onClick={() => setShowIntake(value => !value)}><Plus size={15}/> ورود پرونده جدید</button>
      </div>
    </div>

    {showIntake && <form onSubmit={registerIncomingCase} className="grid grid-cols-1 gap-3 rounded-xl border border-ink-100 bg-ink-50 p-4 sm:grid-cols-2">
      <strong className="sm:col-span-2">ثبت پرونده ورودی به کمیته</strong>
      <label className="flex flex-col gap-1 text-xs">شماره تاکسی / پلاک<input required maxLength={80} value={intakeTaxi} onChange={e => setIntakeTaxi(e.target.value)} className="field-input"/></label>
      <label className="flex flex-col gap-1 text-xs">نام راننده<input value={intakeDriver} maxLength={120} onChange={e => setIntakeDriver(e.target.value)} className="field-input"/></label>
      <label className="flex flex-col gap-1 text-xs sm:col-span-2">عنوان تخلف<input required minLength={2} maxLength={100} value={intakeKind} onChange={e => setIntakeKind(e.target.value)} className="field-input"/></label>
      <label className="flex flex-col gap-1 text-xs sm:col-span-2">محل یا مرجع وقوع<input value={intakeLocation} maxLength={240} onChange={e => setIntakeLocation(e.target.value)} className="field-input"/></label>
      <label className="flex flex-col gap-1 text-xs sm:col-span-2">شرح پرونده و مبنای ورود<textarea required minLength={10} maxLength={5000} rows={3} value={intakeDescription} onChange={e => setIntakeDescription(e.target.value)} className="field-input"/></label>
      <p className="text-xs leading-6 text-ink-500 sm:col-span-2">پرونده پس از ثبت، ابتدا برای صدور دستور ارجاع به مدیر سازمان ارسال می‌شود و بدون دستور مدیر وارد رسیدگی نهایی کمیته نخواهد شد.</p>
      <button type="submit" className="btn sm:col-span-2" disabled={busyId === 'new'}><Send size={14}/>{busyId === 'new' ? 'در حال ثبت…' : 'ثبت پرونده و ارسال برای دستور مدیر'}</button>
    </form>}

    {error && <p className="text-sm text-error-500">{error}</p>}
    {notice && <p className="text-sm text-brand-700">{notice}</p>}
    {cases.length === 0 && <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50 p-4 text-sm leading-7 text-ink-600"><p className="font-semibold text-ink-800">در حال حاضر پرونده فعالی با دستور ارجاع مدیر در کارتابل کمیته وجود ندارد.</p><p>برای گزارش‌های بازرسی، ابتدا در کارتابل بازرسی پرونده را پس از بررسی به «در انتظار دستور مدیر برای ارجاع» بفرستید. مدیر سازمان باید دستور ارجاع را ثبت کند؛ سپس پرونده در همین کارتابل ظاهر می‌شود. همچنین می‌توانید از «ورود پرونده جدید» پرونده‌ای را ثبت کنید تا ابتدا برای دستور مدیر ارسال شود.</p></div>}

    {cases.map(item => <article key={item.id} className="flex flex-col gap-3 border-t border-ink-100 pt-4 first:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-sm">{item.violation_type} · تاکسی {item.taxi_identifier}</strong>
        <span className="rounded-full bg-gold-100 px-3 py-1 text-xs text-gold-700">{item.status}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-ink-600"><ProfileAvatar userId={item.reporter_user_id} name={item.reporter_name} size={34}/><span>گزارش‌دهنده: {item.reporter_name} · تماس: {item.reporter_phone || 'ثبت نشده'}</span></div>
      <p className="text-xs text-ink-600">راننده مورد گزارش: {item.accused_driver_name || 'نامشخص'} · محل وقوع: {item.location}</p>
      <p className="whitespace-pre-wrap text-sm leading-6">{item.description}</p>
      <div className="rounded-lg bg-ink-50 p-3 text-sm"><strong>نتیجه بررسی اولیه و ارجاع مدیر:</strong><p className="mt-1 whitespace-pre-wrap text-ink-600">{item.settlement_note || 'ثبت نشده'}</p></div>
      <DisciplinaryCaseAdminActions reportId={item.id} onDeleted={() => void load()} />
      <ReportActivity reportId={item.id} profile={profile}/>
      <DisciplinaryCommitteeDecision item={item} profile={profile} onSaved={() => void load()} />

      <div className="flex flex-col gap-2 rounded-xl border border-ink-100 p-3">
        <strong className="text-sm">اسناد و مدارک پرونده</strong>
        {(item.line_violation_report_documents ?? []).map(doc => <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink-50 px-3 py-2">
          <button type="button" onClick={() => void openDocument(doc)} className="flex min-w-0 items-center gap-2 text-right text-xs text-brand-700 underline">
            {doc.mime_type.startsWith('video/') ? <FileVideo size={15}/> : doc.mime_type.startsWith('image/') ? <FileImage size={15}/> : <FileText size={15}/>}
            <span className="truncate">{doc.file_name}</span><span className="text-ink-500 no-underline">({doc.document_type})</span>
          </button>
          <div className="flex items-center gap-2">
            <select aria-label="ویرایش نوع سند" value={doc.document_type} disabled={busyId === item.id} onChange={e => void updateDocumentType(item, doc, e.target.value)} className="field-input text-[11px]">
              {DOCUMENT_TYPES.map(type => <option key={type}>{type}</option>)}
            </select>
            <button type="button" disabled={busyId === item.id} onClick={() => void deleteDocument(item, doc)} className="btn-tiny btn-tiny-danger"><Trash2 size={13}/> حذف</button>
          </div>
        </div>)}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr]">
          <select value={docTypes[item.id] ?? 'مدرک پرونده'} onChange={e => setDocTypes(old => ({...old,[item.id]:e.target.value}))} className="field-input text-xs">
            {DOCUMENT_TYPES.map(type => <option key={type}>{type}</option>)}
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-dashed border-ink-300 p-2 text-xs text-brand-700">
            <Paperclip size={15}/> انتخاب و بارگذاری فایل
            <input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.doc,.docx,.txt" disabled={busyId === item.id} onChange={e => { void uploadDocument(item, e.target.files?.[0]); e.currentTarget.value = ''; }}/>
          </label>
        </div>
        <p className="text-[11px] text-ink-500">PDF، تصویر، ویدئو، Word یا متن؛ هر فایل حداکثر ۴۰ مگابایت. مدیر کل سامانه در همه مراحل و کمیته تا زمان ارسال رأی می‌توانند اسناد را ویرایش یا حذف کنند.</p>
      </div>

      <label className="flex flex-col gap-1 text-xs text-ink-600">پیش‌نویس صورت‌جلسه کمیته
        <textarea rows={5} maxLength={12000} value={minutes[item.id] ?? ''} onChange={e => setMinutes(old => ({...old,[item.id]:e.target.value}))} className="field-input" placeholder="حاضران، خلاصه اظهارات، مستندات بررسی‌شده، دفاعیات راننده، مذاکرات و جمع‌بندی جلسه را ثبت کنید…"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">پیش‌نویس متن رأی
        <textarea rows={5} maxLength={12000} value={verdictDrafts[item.id] ?? ''} onChange={e => setVerdictDrafts(old => ({...old,[item.id]:e.target.value}))} className="field-input" placeholder="شرح موضوع، مستندات، مبانی تصمیم، استدلال کمیته و متن پیشنهادی رأی…"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">توضیحات تکمیلی / دفاعیات / مستندات شفاهی
        <textarea rows={3} maxLength={5000} value={notes[item.id] ?? ''} onChange={e => setNotes(old => ({...old,[item.id]:e.target.value}))} className="field-input"/>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-600">نتیجه پیشنهادی کمیته
        <select value={decisions[item.id] ?? ''} onChange={e => setDecisions(old => ({...old,[item.id]:e.target.value}))} className="field-input">
          <option value="">انتخاب نتیجه پیشنهادی</option>
          {DECISIONS.map(decision => <option key={decision}>{decision}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {(profile.is_disciplinary_committee || profile.role === 'admin') && <button type="button" className="btn btn-secondary" disabled={busyId === item.id} onClick={() => void saveDraft(item)}><Save size={14}/>{busyId === item.id ? 'در حال ذخیره…' : 'ذخیره پیش‌نویس'}</button>}
        {item.status === 'ارجاع به کمیته انضباطی' && profile.role !== 'manager' && <button type="button" className="btn" disabled={busyId === item.id} onClick={() => void issueVerdict(item)}><Gavel size={14}/>{busyId === item.id ? 'در حال ارسال…' : 'ثبت صورت‌جلسه و ارسال رأی برای تأیید مدیر'}</button>}
        {profile.role === 'admin' && item.status !== 'ارجاع به کمیته انضباطی' && <p className="text-xs text-ink-500">مدیر کل می‌تواند پیش‌نویس و مدارک این پرونده را در این مرحله نیز بازبینی و ویرایش کند؛ تغییر مرحله از کارتابل دستور مدیر انجام می‌شود.</p>}
      </div>
    </article>)}
  </section>;
}
