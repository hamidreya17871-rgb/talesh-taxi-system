import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Send, ClipboardCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type Report = {
  id: string;
  full_name: string;
  phone: string;
  violation_type: string;
  taxi_identifier: string | null;
  location: string;
  description: string;
  status: string;
  created_at: string;
  staff_note: string | null;
  manager_instruction: string | null;
  manager_directed_at: string | null;
};

const STATUSES = ['دریافت‌شده', 'در حال بررسی', 'ارسال به مدیر', 'دستور مدیر صادر شد', 'رسیدگی شد', 'مختومه'];
const INSPECTOR_ACTIONS = ['در حال بررسی', 'ارجاع به بازرسی', 'رسیدگی شد', 'مختومه'];

export default function CitizenReportsPanel({ profile }: { profile: Profile }) {
  const isManager = profile.role === 'manager' || profile.role === 'admin';
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [instructionDrafts, setInstructionDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError('');
    const { data, error: queryError } = await supabase
      .from('citizen_violation_reports')
      .select('id, full_name, phone, violation_type, taxi_identifier, location, description, status, created_at, staff_note, manager_instruction, manager_directed_at')
      .neq('status', 'حذف‌شده')
      .order('created_at', { ascending: false })
      .limit(100);
    if (queryError) {
      setError(queryError.message);
      return;
    }
    const all = (data ?? []) as Report[];
    setReports(isManager ? all.filter(item => ['ارسال به مدیر', 'دستور مدیر صادر شد'].includes(item.status)) : all);
  }, [isManager]);

  useEffect(() => { void load(); }, [load]);

  async function patchReport(report: Report, patch: Record<string, unknown>, successMessage: string) {
    setBusyId(report.id);
    const { data, error: updateError } = await supabase.from('citizen_violation_reports')
      .update({ ...patch, reviewed_at: new Date().toISOString(), reviewed_by: profile.user_id })
      .eq('id', report.id).select('id').maybeSingle();
    setBusyId(null);
    if (updateError || !data) {
      setError(updateError?.message || 'تغییر ثبت نشد؛ مجوز دسترسی یا وضعیت گزارش را بررسی کنید.');
      return false;
    }
    await load();
    return true;
  }

  async function sendToManager(report: Report) {
    if (!window.confirm('این گزارش برای بررسی و صدور دستور به مدیر ارسال شود؟')) return;
    await patchReport(report, { status: 'ارسال به مدیر' }, 'گزارش به مدیر ارسال شد');
  }

  async function issueInstruction(report: Report) {
    const instruction = (instructionDrafts[report.id] || '').trim();
    if (!instruction) {
      setError('برای صدور دستور مدیر، متن دستور رسیدگی را وارد کنید.');
      return;
    }
    if (!window.confirm('دستور رسیدگی ثبت و برای بازرسی ارسال شود؟')) return;
    const ok = await patchReport(report, {
      status: 'دستور مدیر صادر شد',
      manager_instruction: instruction,
      manager_directed_at: new Date().toISOString(),
      manager_directed_by: profile.user_id,
    }, 'دستور مدیر ثبت شد و به بازرسی برگشت');
    if (ok) setInstructionDrafts(current => ({ ...current, [report.id]: '' }));
  }

  async function softDelete(report: Report) {
    if (!window.confirm('این گزارش از کارتابل فعال خارج شود؟ سابقه آن برای حفظ سوابق باقی می‌ماند.')) return;
    await patchReport(report, { status: 'حذف‌شده', staff_note: 'خارج‌شده از کارتابل توسط بازرسی' }, 'گزارش بایگانی شد');
  }

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {isManager ? <ClipboardCheck size={19} className="text-brand-700" /> : <ShieldAlert size={19} className="text-error-500" />}
          <div>
            <h3 className="font-bold">{isManager ? 'کارتابل مدیر؛ گزارش‌های ارجاع‌شده از بازرسی' : 'گزارش‌های مردمی تخلفات'}</h3>
            <p className="text-xs text-ink-600">{isManager ? 'بررسی گزارش و صدور دستور رسمی برای اقدام بازرسی' : 'بررسی گزارش، ارجاع به مدیر و پیگیری دستور صادرشده'}</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>
      {error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
      {!error && reports.length === 0 && <p className="text-sm text-ink-600">{isManager ? 'گزارشی از سوی بازرسی برای مدیر ارسال نشده است.' : 'گزارش مردمی ثبت نشده است.'}</p>}
      {reports.map(report => (
        <article key={report.id} className="flex flex-col gap-3 border-t border-ink-100 pt-3 first:border-0 first:pt-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold">{report.violation_type}</p>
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
          {report.manager_instruction && (
            <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
              <p className="mb-1 text-xs font-bold text-brand-900">دستور مدیر برای بازرسی</p>
              <p className="whitespace-pre-wrap text-sm leading-7">{report.manager_instruction}</p>
              {report.manager_directed_at && <p className="mt-2 text-xs text-ink-500">تاریخ دستور: {new Date(report.manager_directed_at).toLocaleString('fa-IR')}</p>}
            </div>
          )}
          {isManager ? (
            <div className="flex flex-col gap-2 rounded-xl border border-brand-200 bg-brand-50 p-3">
              <label className="text-sm font-bold" htmlFor={`manager-instruction-${report.id}`}>دستور مدیر برای رسیدگی</label>
              <textarea id={`manager-instruction-${report.id}`} rows={3} className="field-input w-full" placeholder="اقدام مورد انتظار، بررسی مدارک، اخذ توضیح یا مهلت رسیدگی را بنویسید…" value={instructionDrafts[report.id] || ''} onChange={event => setInstructionDrafts(current => ({ ...current, [report.id]: event.target.value }))} />
              <button type="button" className="btn self-start" disabled={busyId === report.id || !(instructionDrafts[report.id] || '').trim()} onClick={() => void issueInstruction(report)}><Send size={15} /> صدور دستور و ارجاع به بازرسی</button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-xl border border-ink-100 bg-ink-50 p-3">
              <p className="text-xs font-bold text-ink-700">اقدامات بازرسی</p>
              {report.status === 'دستور مدیر صادر شد' && <p className="text-sm font-semibold text-brand-800">دستور مدیر دریافت شد؛ پس از اقدام، نتیجه رسیدگی را ثبت کنید.</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn" disabled={busyId === report.id || report.status === 'ارسال به مدیر'} onClick={() => void sendToManager(report)}><Send size={15} /> ارسال برای مدیر</button>
                {INSPECTOR_ACTIONS.map(status => <button key={status} type="button" className="btn btn-secondary" disabled={busyId === report.id || report.status === status} onClick={() => void patchReport(report, { status }, 'وضعیت گزارش به‌روزرسانی شد')}>{status}</button>)}
                <button type="button" className="btn btn-secondary text-red-700" disabled={busyId === report.id} onClick={() => void softDelete(report)}>حذف از کارتابل</button>
              </div>
              <label className="flex flex-wrap items-center gap-2 text-xs text-ink-600" htmlFor={`citizen-report-${report.id}`}>وضعیت فعلی
                <select id={`citizen-report-${report.id}`} value={report.status} disabled={busyId === report.id} onChange={event => void patchReport(report, { status: event.target.value }, 'وضعیت گزارش به‌روزرسانی شد')} className="field-input min-w-[180px]">
                  {STATUSES.map(status => <option key={status}>{status}</option>)}
                </select>
              </label>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
