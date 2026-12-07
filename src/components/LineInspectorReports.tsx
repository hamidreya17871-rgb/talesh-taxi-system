import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, FileImage, FileVideo, RefreshCw, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import ProfileAvatar from '@/components/ProfileAvatar';
import ReportActivity from '@/components/ReportActivity';
import JalaliDateTimeInput from '@/components/JalaliDateTimeInput';
import { formatPersianDateTime } from '@/lib/format';

type Evidence = {
  id: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
};

type Report = {
  id: string;
  reporter_user_id: string;
  reporter_name: string;
  reporter_phone: string | null;
  accused_driver_name: string | null;
  taxi_identifier: string;
  violation_type: string;
  location: string;
  occurred_at: string | null;
  description: string;
  status: string;
  deleted_at?: string | null;
  settlement_note?: string | null;
  committee_referred_at?: string | null;
  created_at: string;
  line_violation_report_evidence?: Evidence[];
};

const EVIDENCE_BUCKET = 'line-report-evidence';
const MAX_FILES = 6;
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_VIDEO_SIZE = 40 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'];

function formatBytes(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} کیلوبایت` : `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

export default function LineInspectorReports({ profile, mode }: { profile: Profile; mode: 'driver' | 'staff' }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [taxi, setTaxi] = useState('');
  const [accused, setAccused] = useState('');
  const [kind, setKind] = useState('رفتار نامناسب');
  const [location, setLocation] = useState('');
  const [occurredAt, setOccurredAt] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);

  useEffect(() => {
    if (mode !== 'staff') { setIsSystemAdmin(false); return; }
    let active = true;
    void supabase.rpc('is_system_admin').then(({ data }) => {
      if (active) setIsSystemAdmin(data === true);
    });
    return () => { active = false; };
  }, [mode, profile.user_id]);

  const load = useCallback(async () => {
    const query = supabase.from('line_violation_reports')
      .select('*, line_violation_report_evidence(id,file_path,file_name,mime_type,file_size)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }).limit(100);
    const { data, error: queryError } = await query;
    if (queryError) { setError('دریافت گزارش‌ها انجام نشد.'); return; }
    setError('');
    const visibleReports = (data ?? []) as Report[];
    setReports(visibleReports.filter(report => report.status !== 'حذف‌شده' && !report.deleted_at));
  }, [mode]);

  useEffect(() => { void load(); }, [load]);

  function chooseEvidence(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (selected.length > MAX_FILES) { setError(`حداکثر ${MAX_FILES} فایل برای هر گزارش مجاز است.`); return; }
    for (const file of selected) {
      if (!ALLOWED_TYPES.includes(file.type)) { setError('فقط عکس JPG، PNG، WebP و فیلم MP4، WebM یا MOV مجاز است.'); return; }
      const limit = file.type.startsWith('video/') ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
      if (file.size > limit) { setError(file.type.startsWith('video/') ? 'حجم هر فیلم حداکثر ۴۰ مگابایت است.' : 'حجم هر عکس حداکثر ۸ مگابایت است.'); return; }
    }
    setError('');
    setEvidenceFiles(selected);
  }

  async function openEvidence(file: Evidence) {
    const { data, error: urlError } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(file.file_path, 180);
    if (urlError || !data?.signedUrl) { setError('باز کردن مستند انجام نشد.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile.driver_id) { setError('حساب راننده به پرونده رانندگی متصل نیست.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { data: inserted, error: insertError } = await supabase.from('line_violation_reports').insert({
      reporter_user_id: profile.user_id,
      reporter_driver_id: profile.driver_id,
      reporter_name: profile.full_name,
      reporter_phone: profile.phone,
      accused_driver_name: accused.trim() || null,
      taxi_identifier: taxi.trim(),
      violation_type: kind,
      location: location.trim(),
      occurred_at: occurredAt ? new Date(occurredAt).toISOString() : null,
      description: description.trim(),
    }).select('id').single();
    if (insertError || !inserted?.id) {
      setBusy(false);
      setError('ارسال گزارش انجام نشد. اتصال حساب و مجوز بازرس خط را بررسی کنید.');
      return;
    }

    const uploaded: string[] = [];
    let evidenceError = false;
    for (const file of evidenceFiles) {
      const safeName = file.name.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'evidence';
      const path = `${inserted.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, file, {
        contentType: file.type, upsert: false,
      });
      if (uploadError) { evidenceError = true; continue; }
      uploaded.push(path);
      const { error: metadataError } = await supabase.from('line_violation_report_evidence').insert({
        report_id: inserted.id, file_path: path, file_name: file.name,
        mime_type: file.type, file_size: file.size, uploaded_by: profile.user_id,
      });
      if (metadataError) {
        await supabase.storage.from(EVIDENCE_BUCKET).remove([path]);
        uploaded.pop();
        evidenceError = true;
      }
    }

    setBusy(false);
    setTaxi(''); setAccused(''); setLocation(''); setOccurredAt(''); setDescription(''); setEvidenceFiles([]);
    setNotice(evidenceError
      ? 'گزارش ثبت شد، اما بارگذاری بعضی مستندات انجام نشد؛ لطفاً گزارش را بازبینی و فایل‌ها را دوباره ارسال کنید.'
      : 'گزارش و مستندات با موفقیت برای بازرس سازمان ارسال شد.');
    await load();
  }

  async function softRemoveOwnReport(report: Report) {
    if (mode !== 'driver' || report.reporter_user_id !== profile.user_id || report.status !== 'ارسال‌شده') return;
    if (!window.confirm('این گزارش از فهرست فعال شما خارج شود؟ سابقه گزارش در سامانه باقی می‌ماند.')) return;
    const { data, error: removeError } = await supabase.from('line_violation_reports')
      .update({ status: 'حذف‌شده', reviewed_by: profile.user_id, reviewed_at: new Date().toISOString() })
      .eq('id', report.id).eq('reporter_user_id', profile.user_id).eq('status', 'ارسال‌شده')
      .select('id').maybeSingle();
    if (removeError || !data) {
      setError('حذف از فهرست انجام نشد؛ فقط گزارش ارسال‌نشده و بررسی‌نشده قابل خروج از فهرست است.');
      return;
    }
    setNotice('گزارش از فهرست فعال خارج شد و سابقه آن محفوظ ماند.');
    await load();
  }

  async function adminDeleteReceivedReport(report: Report) {
    if (mode !== 'staff' || !isSystemAdmin || report.status === 'حذف‌شده' || busy) return;
    if (!window.confirm(`گزارش «${report.violation_type} · ${report.taxi_identifier}» از کارتابل دریافتی حذف شود؟ پرونده، مستندات و سابقه اقدامات برای حسابرسی محفوظ می‌ماند.`)) return;
    setBusy(true); setError(''); setNotice('');
    const { data, error: deleteError } = await supabase.rpc('admin_soft_delete_violation_case', {
      p_report_id: report.id,
      p_reason: 'گزارش دریافتی توسط مدیرکل سامانه از کارتابل بازرسان خطوط خارج شد؛ پرونده و مستندات برای حسابرسی محفوظ ماندند.',
    });
    setBusy(false);
    if (deleteError || data !== true) {
      setError(deleteError
        ? `حذف گزارش انجام نشد: ${deleteError.message}`
        : 'این گزارش قبلاً از کارتابل فعال خارج شده است. فهرست را تازه‌سازی کنید.');
      return;
    }
    setNotice('گزارش از کارتابل دریافتی حذف شد؛ پرونده، پیوست‌ها و سابقه آن محفوظ است.');
    await load();
  }

  async function updateStatus(report: Report, status: string) {
    let settlementNote: string | undefined;
    if (status === 'در انتظار دستور مدیر برای ارجاع' || status === 'در انتظار تأیید سازش توسط مدیر') {
      const promptText = status === 'در انتظار دستور مدیر برای ارجاع'
        ? 'نتیجه تلاش برای سازش و علت عدم حصول سازش را ثبت کنید:'
        : 'شرح سازش انجام‌شده و توافق طرفین را ثبت کنید:';
      const entered = window.prompt(promptText);
      if (!entered || entered.trim().length < 5) {
        setError('برای ثبت نتیجه سازش، توضیح حداقل ۵ نویسه‌ای لازم است.');
        return;
      }
      settlementNote = entered.trim();
    }
    const now = new Date().toISOString();
    const payload: Record<string, unknown> = {
      status, reviewed_by: profile.user_id, reviewed_at: now,
    };
    if (settlementNote) {
      payload.settlement_note = settlementNote;
      payload.settlement_attempted_at = now;
    }
    const { data, error: updateError } = await supabase.from('line_violation_reports')
      .update(payload).eq('id', report.id).eq('status', report.status).select('id').maybeSingle();
    if (updateError || !data) { setError('به‌روزرسانی انجام نشد؛ ممکن است پرونده هم‌زمان تغییر کرده باشد یا مجوز کافی نداشته باشید.'); return; }
    await load();
  }

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">{mode === 'driver' ? 'گزارش تخلف به‌عنوان بازرس خط' : 'گزارش‌های ارسالی بازرسان خطوط'}</h3>
            <p className="text-xs text-ink-600">{mode === 'driver' ? 'گزارش مستقیماً به کارتابل بازرس سازمان ارسال می‌شود.' : 'کارتابل دریافت و رسیدگی گزارش‌های میدانی'}</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>
      {mode === 'driver' && (
        <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-ink-600">شماره تاکسی / پلاک خودرو
            <input required maxLength={80} value={taxi} onChange={e => setTaxi(e.target.value)} className="field-input" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">نام راننده مورد گزارش (در صورت اطلاع)
            <input maxLength={120} value={accused} onChange={e => setAccused(e.target.value)} className="field-input" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">نوع تخلف
            <select value={kind} onChange={e => setKind(e.target.value)} className="field-input">
              <option>رفتار نامناسب</option><option>دریافت کرایه غیرمجاز</option><option>عدم رعایت مسیر یا مقررات</option><option>وضعیت نامناسب خودرو</option><option>سوار نکردن مسافر</option><option>سایر موارد</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">محل وقوع
            <input required minLength={3} maxLength={240} value={location} onChange={e => setLocation(e.target.value)} className="field-input" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">زمان وقوع (اختیاری)
            <JalaliDateTimeInput id="line-inspector-occurred-at" value={occurredAt} onChange={setOccurredAt} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">شرح گزارش
            <textarea required minLength={10} maxLength={3000} rows={3} value={description} onChange={e => setDescription(e.target.value)} className="field-input" />
          </label>
          <div className="sm:col-span-2 flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-xs text-ink-600">پیوست مستندات تصویری و ویدئویی
              <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" multiple onChange={e => chooseEvidence(e.target.files)} className="field-input" />
            </label>
            <p className="text-xs text-ink-500">حداکثر ۶ فایل؛ هر عکس تا ۸ مگابایت و هر فیلم تا ۴۰ مگابایت. فایل‌ها در مخزن خصوصی نگهداری می‌شوند.</p>
            {evidenceFiles.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs text-ink-600">
                {evidenceFiles.map(file => <li key={file.name + file.size} className="flex items-center gap-2">{file.type.startsWith('video/') ? <FileVideo size={14} /> : <FileImage size={14} />}{file.name} · {formatBytes(file.size)}</li>)}
              </ul>
            )}
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn" disabled={busy}><Send size={15} /> {busy ? 'در حال ارسال…' : 'ارسال گزارش به بازرس سازمان'}</button>
            {notice && <span className="text-sm text-brand-700">{notice}</span>}
          </div>
        </form>
      )}
      {error && <p className="text-sm text-error-500">{error}</p>}
      <div className="flex flex-col gap-3">
        <h4 className="text-sm font-bold">{mode === 'driver' ? 'گزارش‌های ارسال‌شده من' : 'گزارش‌های دریافتی'}</h4>
        {reports.length === 0 && <p className="text-sm text-ink-600">گزارشی ثبت نشده است.</p>}
        {reports.map(report => {
          const evidence = report.line_violation_report_evidence ?? [];
          const nextStatuses = report.status === 'ارسال‌شده'
            ? ['دریافت توسط بازرس سازمان']
            : report.status === 'دریافت توسط بازرس سازمان'
              ? ['در حال بررسی']
              : report.status === 'در حال بررسی'
                ? ['در انتظار تأیید سازش توسط مدیر']
                : report.status === 'ارجاع به مدیریت' && profile.role === 'manager'
                  ? ['در حال بررسی']
                  : [];
          return (
            <article key={report.id} className="flex flex-col gap-2 border-t border-ink-100 pt-3 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm">{report.violation_type} · {report.taxi_identifier}</strong>
                <span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{report.status}</span>
              </div>
              {mode === 'staff' && <div className="flex items-center gap-2 text-xs text-ink-600"><ProfileAvatar userId={report.reporter_user_id} name={report.reporter_name} size={34} /><span>بازرس خط: {report.reporter_name} · تماس: {report.reporter_phone || 'ثبت نشده'}</span></div>}
              <p className="text-xs text-ink-600">راننده مورد گزارش: {report.accused_driver_name || 'نامشخص'} · محل: {report.location}</p>
              <p className="text-xs text-ink-500">زمان وقوع: {formatPersianDateTime(report.occurred_at)} · تاریخ ثبت: {formatPersianDateTime(report.created_at)}</p>
              <p className="whitespace-pre-wrap text-sm leading-6">{report.description}</p>
              {evidence.length > 0 && (
                <div className="flex flex-col gap-2 rounded-lg bg-ink-50 p-3">
                  <strong className="text-xs">مستندات پیوست‌شده ({evidence.length})</strong>
                  {evidence.map(file => (
                    <button key={file.id} type="button" onClick={() => void openEvidence(file)} className="flex items-center gap-2 text-right text-xs text-brand-700 underline">
                      {file.mime_type.startsWith('video/') ? <FileVideo size={15} /> : <FileImage size={15} />}
                      {file.file_name} · {formatBytes(file.file_size)} <ExternalLink size={13} />
                    </button>
                  ))}
                </div>
              )}
              {report.settlement_note && <p className="rounded-lg bg-ink-50 p-2 text-xs text-ink-600">نتیجه تلاش برای سازش: {report.settlement_note}</p>}
              <ReportActivity reportId={report.id} profile={profile} />
              {mode === 'staff' && isSystemAdmin && (
                <button type="button" className="btn-tiny btn-tiny-danger self-start" disabled={busy} onClick={() => void adminDeleteReceivedReport(report)}>
                  <Trash2 size={13} /> {busy ? 'در حال حذف…' : 'حذف گزارش دریافتی'}
                </button>
              )}
              {mode === 'staff' && report.status === 'در حال بررسی' && (
                <button type="button" className="btn self-start" onClick={() => void updateStatus(report, 'در انتظار دستور مدیر برای ارجاع')}>
                  <Send size={14} /> ارسال برای دستور مدیر
                </button>
              )}
              {mode === 'staff' && nextStatuses.length > 0 && (
                <label className="flex flex-wrap items-center gap-2 text-xs text-ink-600">مرحله بعدی رسیدگی
                  <select value="" onChange={e => void updateStatus(report, e.target.value)} className="field-input min-w-[200px]">
                    <option value="">انتخاب مرحله بعدی</option>
                    {nextStatuses.map(status => <option key={status}>{status}</option>)}
                  </select>
                </label>
              )}
              {mode === 'driver' && report.reporter_user_id === profile.user_id && report.status === 'ارسال‌شده' && (
                <button type="button" className="btn-tiny text-error-600 self-start" onClick={() => void softRemoveOwnReport(report)}>
                  خارج کردن گزارش از فهرست
                </button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
