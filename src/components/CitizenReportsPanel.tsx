import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type SurveyRow = { rating: number; topic: string; comment: string | null; created_at: string };

type Report = {
  id: string;
  tracking_code?: string | null;
  full_name: string;
  phone: string;
  violation_type: string;
  taxi_identifier: string | null;
  location: string;
  description: string;
  status: string;
  staff_note: string | null;
  created_at: string;
};

const NEXT_STATUSES: Record<string, string[]> = {
  'دریافت‌شده': ['در حال بررسی'],
  'در حال بررسی': ['ارجاع به بازرسی', 'رسیدگی شد'],
  'ارجاع به بازرسی': ['در حال بررسی'],
  'رسیدگی شد': ['مختومه'],
};

export default function CitizenReportsPanel({ profile }: { profile: Profile }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [surveys, setSurveys] = useState<SurveyRow[]>([]);
  const [surveyError, setSurveyError] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [nextStatuses, setNextStatuses] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    const surveyRequest = supabase.from('citizen_service_surveys')
      .select('rating,topic,comment,created_at')
      .order('created_at', { ascending: false })
      .limit(500);
    const surveyResult = await surveyRequest;
    setSurveyError(surveyResult.error
      ? 'آمار نظرسنجی دریافت نشد؛ جدول نظرسنجی یا دسترسی آن در پایگاه داده عملیاتی آماده نیست.'
      : '');
    setSurveys((surveyResult.data ?? []) as SurveyRow[]);

    const reportResult = await supabase.from('citizen_violation_reports')
      .select('id, tracking_code, full_name, phone, violation_type, taxi_identifier, location, description, status, staff_note, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    let rows: Report[] = [];
    if (reportResult.error && (
      reportResult.error.code === '42703' ||
      reportResult.error.code === 'PGRST204' ||
      /tracking_code.*(column|schema cache)|column.*tracking_code/i.test(reportResult.error.message)
    )) {
      // Older production databases do not yet have tracking_code. Keep existing
      // reports readable while the citizen-portal migration is pending.
      const legacyReportResult = await supabase.from('citizen_violation_reports')
        .select('id, full_name, phone, violation_type, taxi_identifier, location, description, status, staff_note, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (legacyReportResult.error) {
        setError(legacyReportResult.error.code === '42501' || legacyReportResult.error.code === 'PGRST301'
          ? 'دریافت گزارش‌ها مجاز نیست؛ نقش کاربری و دسترسی کارکنان مجاز را بررسی کنید.'
          : 'دریافت گزارش‌ها انجام نشد؛ ساختار جدول و دسترسی پایگاه داده را بررسی کنید.');
        return;
      }
      rows = (legacyReportResult.data ?? []) as Report[];
    } else if (reportResult.error) {
      setError(reportResult.error.code === '42501' || reportResult.error.code === 'PGRST301'
        ? 'دریافت گزارش‌ها مجاز نیست؛ نقش کاربری و دسترسی کارکنان مجاز را بررسی کنید.'
        : 'دریافت گزارش‌ها انجام نشد؛ ساختار جدول و دسترسی پایگاه داده را بررسی کنید.');
      return;
    } else {
      rows = (reportResult.data ?? []) as Report[];
    }
    setReports(rows);
    setNextStatuses(current => {
      const updated = { ...current };
      for (const row of rows) {
        const choices = [...(NEXT_STATUSES[row.status] ?? [])];
        if (row.status === 'رسیدگی شد' && profile.role === 'manager') choices.push('مختومه');
        if (!choices.includes(updated[row.id])) updated[row.id] = choices[0] ?? '';
      }
      return updated;
    });
  }, [profile.role]);

  useEffect(() => { void load(); }, [load]);

  async function updateStatus(report: Report) {
    const status = nextStatuses[report.id];
    const note = (notes[report.id] ?? '').trim();
    if (!status || note.length < 5) {
      setError('برای تغییر مرحله، شرح اقدام حداقل ۵ نویسه‌ای وارد کنید.');
      return;
    }
    setBusyId(report.id);
    setError('');
    const { error: updateError } = await supabase.rpc('transition_citizen_violation_report', {
      p_report_id: report.id,
      p_new_status: status,
      p_staff_note: note,
    });
    setBusyId(null);
    if (updateError) {
      setError('ثبت مرحله انجام نشد؛ مجوز نقش و ترتیب گردش کار را بررسی کنید.');
      return;
    }
    setNotes(current => ({ ...current, [report.id]: '' }));
    await load();
  }

  const surveyStats = surveys.reduce<Record<string, { count: number; total: number }>>((result, survey) => {
    const current = result[survey.topic] ?? { count: 0, total: 0 };
    current.count += 1;
    current.total += survey.rating;
    result[survey.topic] = current;
    return result;
  }, {});

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert size={19} className="text-error-500" />
          <div>
            <h3 className="font-bold">شکایت‌ها و پیشنهادهای شهروندان</h3>
            <p className="text-xs text-ink-600">اطلاعات تماس فقط برای کارکنان مجاز؛ هر تغییر مرحله با شرح اقدام ثبت می‌شود.</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>
      {error && <p role="alert" className="text-sm text-error-500">{error}</p>}
      {!error && reports.length === 0 && <p className="text-sm text-ink-600">گزارش مردمی ثبت نشده است.</p>}
      <section className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold">نتایج نظرسنجی شهروندان</h4>
          <span className="text-xs text-ink-500">آخرین {surveys.length.toLocaleString('fa-IR')} پاسخ</span>
        </div>
        {surveyError && <p className="mt-2 text-xs text-error-600">{surveyError}</p>}
        {!surveyError && surveys.length === 0 && <p className="mt-2 text-xs text-ink-600">هنوز پاسخی در نظرسنجی ثبت نشده است.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(surveyStats).map(([topic, stat]) => (
            <div key={topic} className="rounded-lg bg-white p-3 text-sm">
              <p className="font-semibold">{topic}</p>
              <p className="mt-1 text-xs text-ink-600">{stat.count.toLocaleString('fa-IR')} پاسخ · میانگین {(stat.total / stat.count).toFixed(2)} از ۵</p>
            </div>
          ))}
        </div>
        {surveys.some(survey => survey.comment) && <div className="mt-3 flex flex-col gap-2">
          <strong className="text-xs">آخرین دیدگاه‌های شهروندان</strong>
          {surveys.filter(survey => survey.comment).slice(0, 5).map((survey, index) => (
            <p key={survey.created_at + index} className="rounded-lg bg-white p-2 text-xs leading-6">{survey.comment}</p>
          ))}
        </div>}
      </section>
      {reports.map(report => {
        const choices = [...(NEXT_STATUSES[report.status] ?? [])];
        if (report.status === 'رسیدگی شد' && profile.role === 'manager') choices.push('مختومه');
        return (
          <article key={report.id} className="flex flex-col gap-3 border-t border-ink-100 pt-3 first:border-0 first:pt-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold">{report.violation_type}</p>
                <p className="text-xs font-semibold text-brand-700">کد پیگیری: {report.tracking_code || 'در انتظار نصب مهاجرت کد پیگیری'}</p>
                <p className="text-xs text-ink-600">{new Date(report.created_at).toLocaleString('fa-IR')}</p>
              </div>
              <span className="rounded-full bg-gold-100 px-3 py-1 text-xs">{report.status}</span>
            </div>
            <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <p>گزارش‌دهنده: {report.full_name}</p>
              <p>شماره تماس: <a className="text-brand-700" href={`tel:${report.phone}`} dir="ltr">{report.phone}</a></p>
              <p>خودرو/شماره تاکسی: {report.taxi_identifier || 'اعلام نشده'}</p>
              <p>محل و زمان: {report.location}</p>
            </div>
            <p className="whitespace-pre-wrap rounded-xl bg-ink-50 p-3 text-sm leading-7">{report.description}</p>
            {report.staff_note && <p className="text-xs leading-6 text-ink-600">آخرین اقدام ثبت‌شده: {report.staff_note}</p>}
            {choices.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-[minmax(150px,0.7fr)_minmax(220px,1.3fr)_auto] sm:items-end">
                <label className="flex flex-col gap-1 text-xs text-ink-600">مرحله بعد
                  <select className="field-input" value={nextStatuses[report.id] ?? choices[0]} onChange={event => setNextStatuses(current => ({ ...current, [report.id]: event.target.value }))} disabled={busyId === report.id}>
                    {choices.map(status => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-ink-600">شرح اقدام / نتیجه بررسی
                  <textarea className="field-input min-h-10" rows={2} maxLength={2000} value={notes[report.id] ?? ''} onChange={event => setNotes(current => ({ ...current, [report.id]: event.target.value }))} placeholder="شرح مستند اقدام را وارد کنید؛ حداقل ۵ نویسه" disabled={busyId === report.id}/>
                </label>
                <button type="button" className="btn" onClick={() => void updateStatus(report)} disabled={busyId === report.id || (notes[report.id] ?? '').trim().length < 5}>
                  <Send size={15}/>{busyId === report.id ? 'در حال ثبت…' : 'ثبت مرحله'}
                </button>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
