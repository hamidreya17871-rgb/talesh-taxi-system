import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type StaffActivityRow = {
  staff_user_id: string;
  staff_name: string;
  staff_role: string;
  total_actions: number;
  secretariat_actions: number;
  inspection_actions: number;
  citizen_service_actions: number;
  driver_service_actions: number;
  appointment_actions: number;
  disciplinary_actions: number;
  last_activity_at: string | null;
};

const ROLE_LABELS: Record<string, string> = {
  manager: 'مدیر سازمان',
  expert: 'کارشناس',
};

function tehranToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function csvCell(value: string | number) {
  const raw = String(value ?? '');
  // Prevent spreadsheet formula execution when staff-controlled names begin with formula markers.
  const safe = /^[\\t\\r\\n ]*[=+\\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function formatDateTime(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Tehran',
  }).format(new Date(value));
}

export default function OrganizationStaffActivityReport() {
  const today = tehranToday();
  const [startDate, setStartDate] = useState(`${today.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(today);
  const [rows, setRows] = useState<StaffActivityRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!startDate || !endDate || endDate < startDate) {
      setError('بازه تاریخ گزارش معتبر نیست.');
      return;
    }
    const daySpan = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000;
    if (daySpan > 92) {
      setError('بازه گزارش حداکثر ۹۳ روز است.');
      return;
    }
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase.rpc('get_monthly_organization_staff_activity', {
      p_start_date: startDate,
      p_end_date: endDate,
    });
    setLoading(false);
    if (queryError) {
      setRows([]);
      setError('گزارش عملکرد کارکنان دریافت نشد؛ دسترسی مدیر و نصب مهاجرت گزارش کارکنان را بررسی کنید.');
      return;
    }
    setRows((data ?? []) as StaffActivityRow[]);
  }, [startDate, endDate]);

  useEffect(() => { void load(); }, [load]);

  function downloadCsv() {
    if (!rows.length) return;
    const headers = ['نام کارمند','سمت','مجموع اقدامات ثبت‌شده','دبیرخانه','بازرسی','خدمات شهروندان','خدمات رانندگان','نوبت‌دهی','کمیته انضباطی','آخرین فعالیت'];
    const values = rows.map(row => [
      row.staff_name,
      ROLE_LABELS[row.staff_role] ?? row.staff_role,
      row.total_actions,
      row.secretariat_actions,
      row.inspection_actions,
      row.citizen_service_actions,
      row.driver_service_actions,
      row.appointment_actions,
      row.disciplinary_actions,
      formatDateTime(row.last_activity_at),
    ]);
    const csv = '\uFEFF' + [headers, ...values].map(line => line.map(value => csvCell(String(value))).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `staff-activity-${startDate}-${endDate}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">گزارش فعالیت کارکنان</h3>
            <p className="mt-1 text-xs text-ink-600">تعداد اقدامات ثبت‌شده در گردش‌کارهای سازمان، به تفکیک کارمند و حوزه کاری</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> تازه‌سازی</button>
          <button type="button" className="btn btn-secondary" onClick={downloadCsv} disabled={!rows.length}><Download size={14} /> خروجی CSV</button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="flex flex-col gap-1 text-xs text-ink-600">از تاریخ
          <input type="date" className="field-input" value={startDate} max={endDate || today} onChange={event => setStartDate(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-600">تا تاریخ
          <input type="date" className="field-input" value={endDate} min={startDate} max={today} onChange={event => setEndDate(event.target.value)} />
        </label>
        <button type="button" className="btn" onClick={() => void load()} disabled={loading}><BarChart3 size={14} /> تهیه گزارش</button>
      </div>

      {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
      {loading && <p className="text-sm text-ink-500">در حال محاسبه فعالیت‌ها…</p>}
      {!loading && !error && rows.length === 0 && <p className="py-4 text-center text-sm text-ink-500">در این بازه کارمند یا فعالیت ثبت‌شده‌ای یافت نشد.</p>}

      {rows.length > 0 && <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] text-right text-xs">
          <thead className="bg-ink-50 text-ink-700">
            <tr>
              <th className="p-2">کارمند</th>
              <th className="p-2">مجموع</th>
              <th className="p-2">دبیرخانه</th>
              <th className="p-2">بازرسی</th>
              <th className="p-2">شهروندان</th>
              <th className="p-2">رانندگان</th>
              <th className="p-2">نوبت‌دهی</th>
              <th className="p-2">انضباطی</th>
              <th className="p-2">آخرین فعالیت</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => <tr key={row.staff_user_id} className="border-b border-ink-100">
              <td className="p-2">
                <strong>{row.staff_name}</strong>
                <span className="mt-1 block text-ink-500">{ROLE_LABELS[row.staff_role] ?? row.staff_role}</span>
              </td>
              <td className="p-2 font-bold tabular-nums">{Number(row.total_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 tabular-nums">{Number(row.secretariat_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 tabular-nums">{Number(row.inspection_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 tabular-nums">{Number(row.citizen_service_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 tabular-nums">{Number(row.driver_service_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 tabular-nums">{Number(row.appointment_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 tabular-nums">{Number(row.disciplinary_actions).toLocaleString('fa-IR')}</td>
              <td className="p-2 whitespace-nowrap">{formatDateTime(row.last_activity_at)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}

      <p className="text-[11px] leading-6 text-ink-500">این گزارش بر پایه رویدادهای ثبت‌شده در سامانه است و تعداد اقدامات را نشان می‌دهد؛ به‌تنهایی معیار کیفیت، سختی یا نتیجه نهایی عملکرد کارکنان نیست. رویدادهای خارج از این گردش‌کارها در این آمار محاسبه نمی‌شوند.</p>
    </section>
  );
}
