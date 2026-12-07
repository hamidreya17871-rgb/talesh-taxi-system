import { useCallback, useEffect, useState } from 'react';
import { MessageSquareText, RefreshCw, Star } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPersianDateTime } from '@/lib/format';

type Feedback = {
  id: string;
  driver_id: string;
  rating: number;
  feedback_type: string;
  message: string;
  status: string;
  created_at: string;
};
type Driver = { id: string; name: string | null };

const STATUSES = ['دریافت‌شده', 'در حال بررسی', 'تأییدشده', 'ردشده'];

export default function CitizenFeedbackPanel({ userId }: { userId: string }) {
  const [rows, setRows] = useState<Feedback[]>([]);
  const [drivers, setDrivers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [feedbackResult, driverResult] = await Promise.all([
      supabase.from('citizen_driver_feedback').select('id,driver_id,rating,feedback_type,message,status,created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('drivers').select('id,name'),
    ]);
    if (feedbackResult.error) {
      setError(feedbackResult.error.message);
      setLoading(false);
      return;
    }
    const names: Record<string, string> = {};
    (driverResult.data ?? []).forEach((driver: Driver) => { names[driver.id] = driver.name || 'راننده'; });
    setDrivers(names);
    setRows((feedbackResult.data ?? []) as Feedback[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function updateStatus(row: Feedback, status: string) {
    const { error: updateError } = await supabase.from('citizen_driver_feedback').update({
      status,
      reviewed_at: new Date().toISOString(),
      reviewed_by: userId,
    }).eq('id', row.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await load();
  }

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquareText size={19} className="text-brand-700"/>
          <div><h3 className="font-bold">امتیازها و بازخوردهای شهروندان</h3><p className="text-xs text-ink-600">بازخوردها پیش از تأیید عمومی در این کارتابل بررسی می‌شوند.</p></div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/>تازه‌سازی</button>
      </div>
      {error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">دریافت یا به‌روزرسانی بازخوردها انجام نشد: {error}</p>}
      {!loading && !error && rows.length === 0 && <p className="text-sm text-ink-600">هنوز بازخوردی ثبت نشده است.</p>}
      {rows.map(row => (
        <article key={row.id} className="flex flex-col gap-2 border-t border-ink-100 pt-3 first:border-0 first:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-bold">{drivers[row.driver_id] || 'راننده'}</p><p className="text-xs text-ink-500">{row.feedback_type} · {formatPersianDateTime(row.created_at)}</p></div>
            <span className="inline-flex items-center gap-1 text-sm font-bold text-gold-600"><Star size={15} fill="currentColor"/>{row.rating} از ۵</span>
          </div>
          <p className="whitespace-pre-wrap rounded-lg bg-ink-50 p-3 text-sm leading-7">{row.message}</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-ink-600" htmlFor={`citizen-feedback-${row.id}`}>وضعیت بررسی</label>
            <select id={`citizen-feedback-${row.id}`} className="field-input min-w-[150px]" value={row.status} onChange={event => void updateStatus(row, event.target.value)}>
              {STATUSES.map(status => <option key={status}>{status}</option>)}
            </select>
          </div>
        </article>
      ))}
    </section>
  );
}
