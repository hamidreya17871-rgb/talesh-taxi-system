import { useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, ShieldCheck, Archive } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type AuditRow = {
  id: number;
  table_name: string;
  record_id: string | null;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  actor_id: string | null;
  actor_name_snapshot: string | null;
  actor_role_snapshot: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  occurred_at: string;
};

const operationLabels: Record<AuditRow['operation'], string> = {
  INSERT: 'ایجاد',
  UPDATE: 'ویرایش',
  DELETE: 'حذف',
};

const tableLabels: Record<string, string> = {
  profiles: 'کاربران و دسترسی‌ها',
  drivers: 'رانندگان',
  vehicles: 'خودروها',
  taxi_lines: 'خطوط تاکسی',
  taxi_stations: 'ایستگاه‌ها',
  driver_line_assignments: 'تخصیص رانندگان به خطوط',
  letters: 'نامه‌های دبیرخانه',
  letter_referrals: 'ارجاع نامه‌ها',
  letter_attachments: 'پیوست نامه‌ها',
  letter_delivery_reads: 'مشاهده ابلاغ نامه‌ها',
  letter_workflow_events: 'گردش کار دبیرخانه',
  letter_minute_templates: 'قالب صورت‌جلسه‌ها',
  letter_official_holidays: 'تعطیلات رسمی دبیرخانه',
  letter_priority_settings: 'تنظیمات فوریت نامه‌ها',
  leave_requests: 'مرخصی‌ها',
  archive_documents: 'بایگانی اسناد',
  citizen_driver_feedback: 'بازخورد شهروندان',
  daily_information_settings: 'تنظیمات اطلاع‌رسانی',
  daily_information_sources: 'منابع اطلاع‌رسانی',
  driver_message_reads: 'خواندن پیام رانندگان',
  driver_messages: 'پیام‌های رانندگان',
  driver_request_attachments: 'پیوست درخواست رانندگان',
  driver_requests: 'درخواست‌های رانندگان',
  line_violation_report_documents: 'اسناد گزارش بازرس خط',
  line_violation_report_events: 'گردش گزارش بازرس خط',
  organization_circulars: 'بخشنامه‌های سازمان',
  permit_renewal_letters: 'نامه‌های تمدید پروانه',
  profile_photos: 'تصاویر پروفایل',
  staff_notifications: 'اعلان‌های کارکنان',
  tv_channels: 'شبکه‌های تلویزیونی',
  licenses: 'پروانه‌ها',
  documents: 'مدارک',
  reminders: 'یادآوری‌ها',
  violations: 'تخلفات',
  citizen_violation_reports: 'گزارش‌های شهروندی',
  line_violation_reports: 'گزارش‌های بازرس خط',
};

function formatDate(value: string) {
  return new Date(value).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
}

export default function SystemActivityAuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [operation, setOperation] = useState('all');
  const [showArchive, setShowArchive] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase
      .from(showArchive ? 'system_activity_audit_archive' : 'system_activity_audit')
      .select('id,table_name,record_id,operation,actor_id,actor_name_snapshot,actor_role_snapshot,old_data,new_data,occurred_at')
      .order('occurred_at', { ascending: false })
      .limit(showArchive ? 500 : 10);
    if (queryError) {
      setError('گزارش عملکرد دریافت نشد. ابتدا migration ثبت سوابق فعالیت باید روی پایگاه داده اجرا شود.');
      setRows([]);
    } else {
      setRows((data ?? []) as AuditRow[]);
    }
    setLoading(false);
  }

  useEffect(() => { void load(); }, [showArchive]);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('fa');
    return rows.filter(row => {
      const matchesOperation = operation === 'all' || row.operation === operation;
      const searchable = [
        row.actor_name_snapshot,
        row.actor_role_snapshot,
        row.table_name,
        row.record_id,
        JSON.stringify(row.old_data ?? {}),
        JSON.stringify(row.new_data ?? {}),
      ].join(' ').toLocaleLowerCase('fa');
      return matchesOperation && (!term || searchable.includes(term));
    });
  }, [rows, search, operation]);

  return (
    <section dir="rtl" className="flex flex-col gap-4">
      <header className="panel flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck size={20}/>گزارش عملکرد و سوابق اقدامات{showArchive ? ' · بایگانی' : ''}</h2>
          <p className="mt-1 text-sm text-ink-600">ویژه مدیرکل سامانه؛ نام کاربر، نقش، نوع عملیات و زمان ثبت</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setShowArchive(value => !value)}><Archive size={16}/>{showArchive ? 'نمایش ۱۰ اقدام آخر' : 'مشاهده بایگانی'}</button>
          <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={16}/>بروزرسانی</button>
        </div>
      </header>
      <div className="panel grid gap-3 sm:grid-cols-[1fr_180px]">
        <label className="relative">
          <Search size={17} className="absolute right-3 top-3 text-ink-400"/>
          <input className="field-input w-full pr-10" value={search} onChange={event => setSearch(event.target.value)} placeholder="جست‌وجو در نام کارشناس، بخش یا اطلاعات تغییرکرده"/>
        </label>
        <select className="field-input" value={operation} onChange={event => setOperation(event.target.value)}>
          <option value="all">همه عملیات</option>
          <option value="INSERT">ایجاد</option>
          <option value="UPDATE">ویرایش</option>
          <option value="DELETE">حذف</option>
        </select>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading && <p className="panel text-center text-sm text-ink-600">در حال دریافت سوابق…</p>}
      {!loading && !error && visible.length === 0 && <p className="panel text-center text-sm text-ink-600">برای این جست‌وجو سابقه‌ای پیدا نشد.</p>}
      <div className="flex flex-col gap-3">
        {visible.map(row => (
          <article key={row.id} className="panel flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{row.actor_name_snapshot || 'کاربر سیستمی / نامشخص'}</strong>
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">{operationLabels[row.operation]} · {tableLabels[row.table_name] ?? row.table_name}</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
              <span>نقش: {row.actor_role_snapshot || 'ثبت نشده'}</span>
              <span>شناسه رکورد: {row.record_id || '—'}</span>
              <span>{formatDate(row.occurred_at)}</span>
            </div>
            <details className="rounded-lg border border-ink-100 p-3">
              <summary className="cursor-pointer text-sm font-semibold">جزئیات تغییرات</summary>
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs leading-6">{JSON.stringify({ before: row.old_data, after: row.new_data }, null, 2)}</pre>
            </details>
          </article>
        ))}
      </div>
      <p className="text-center text-xs text-ink-500">{showArchive ? `نمایش ${visible.length.toLocaleString('fa-IR')} سابقه از بایگانی (حداکثر ۵۰۰ مورد اخیر)` : 'در این صفحه فقط ۱۰ اقدام آخر نمایش داده می‌شود؛ سوابق قدیمی‌تر به‌صورت خودکار بایگانی می‌شوند.'}</p>
    </section>
  );
}
