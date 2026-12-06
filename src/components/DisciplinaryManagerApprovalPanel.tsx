import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import ProfileAvatar from '@/components/ProfileAvatar';
import ReportActivity from '@/components/ReportActivity';
import DisciplinaryCommitteeDecision from '@/components/DisciplinaryCommitteeDecision';

type PendingCase = {
  id: string;
  reporter_user_id: string;
  status: string;
  taxi_identifier: string;
  violation_type: string;
  reporter_name: string;
  accused_driver_name: string | null;
  description: string;
  settlement_note: string | null;
  committee_decision: string | null;
  committee_note: string | null;
  committee_decided_at: string | null;
  accused_driver_id: string | null;
  driver_notified_at: string | null;
  committee_verdict_draft: string | null;
  committee_minutes_draft: string | null;
  location: string;
  committee_manager_member_name: string | null; committee_manager_opinion: string | null; committee_manager_vote: string | null;
  committee_council_member_name: string | null; committee_council_opinion: string | null; committee_council_vote: string | null;
  committee_taxi_member_name: string | null; committee_taxi_opinion: string | null; committee_taxi_vote: string | null;
};
type DriverOption = { id: string; name: string };

const PENDING = [
  'در انتظار تأیید سازش توسط مدیر',
  'در انتظار دستور مدیر برای ارجاع',
  'رأی صادر شد - در انتظار تأیید مدیر',
];

export default function DisciplinaryManagerApprovalPanel({ profile }: { profile: Profile }) {
  const [items, setItems] = useState<PendingCase[]>([]);
  const [orders, setOrders] = useState<Record<string, string>>({});
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [selectedDrivers, setSelectedDrivers] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('line_violation_reports')
      .select('id,reporter_user_id,status,taxi_identifier,violation_type,reporter_name,accused_driver_name,description,settlement_note,committee_decision,committee_note,committee_decided_at,accused_driver_id,driver_notified_at,committee_verdict_draft,committee_minutes_draft,location,committee_manager_member_name,committee_manager_opinion,committee_manager_vote,committee_council_member_name,committee_council_opinion,committee_council_vote,committee_taxi_member_name,committee_taxi_opinion,committee_taxi_vote')
      .in('status', [...PENDING, 'تأیید نهایی رأی'])
      .order('created_at', { ascending: true });
    const { data: driverRows, error: driverError } = await supabase.from('drivers').select('id,name').order('name');
    if (queryError) { setError('دریافت کارتابل دستورهای مدیر انجام نشد.'); return; }
    setError(driverError ? 'کارتابل دریافت شد؛ اما فهرست رانندگان برای ابلاغ رأی در دسترس نیست.' : '');
    setItems(((data ?? []) as PendingCase[]).filter(item => item.status !== 'تأیید نهایی رأی' || !item.driver_notified_at));
    setDrivers((driverRows ?? []) as DriverOption[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function notifyDriver(item: PendingCase) {
    const driverId = selectedDrivers[item.id] || item.accused_driver_id || '';
    if (!driverId) { setError('راننده متخلف را برای ابلاغ رأی انتخاب کنید.'); return; }
    setBusyId(item.id); setError('');
    const { error: notifyError } = await supabase.rpc('notify_driver_of_final_verdict', {
      p_report_id: item.id,
      p_driver_id: driverId,
    });
    setBusyId(null);
    if (notifyError) { setError('ابلاغ رأی به راننده انجام نشد؛ وضعیت پرونده و دسترسی مدیر را بررسی کنید.'); return; }
    await load();
    setError('رأی به کارتابل راننده ابلاغ شد.');
  }

  async function approve(item: PendingCase) {
    const order = orders[item.id]?.trim() ?? '';
    if (order.length < 5) { setError('شرح دستور مدیر حداقل باید ۵ نویسه باشد.'); return; }
    const now = new Date().toISOString();
    let patch: Record<string, string>;
    let successLabel: string;
    if (item.status === 'در انتظار تأیید سازش توسط مدیر') {
      patch = { status: 'مختومه', settlement_approved_by: profile.user_id, settlement_approved_at: now, settlement_order_note: order };
      successLabel = 'سازش تأیید و پرونده مختومه شد.';
    } else if (item.status === 'در انتظار دستور مدیر برای ارجاع') {
      patch = { status: 'ارجاع به کمیته انضباطی', referral_order_by: profile.user_id, referral_order_at: now, referral_order_note: order, committee_referred_at: now };
      successLabel = 'دستور ارجاع به کمیته صادر شد.';
    } else {
      patch = { status: 'تأیید نهایی رأی', verdict_approved_by: profile.user_id, verdict_approved_at: now, verdict_order_note: order };
      successLabel = 'رأی تأیید و دستور مدیر ثبت شد.';
    }
    setBusyId(item.id); setError('');
    const { data, error: updateError } = await supabase
      .from('line_violation_reports')
      .update(patch)
      .eq('id', item.id)
      .eq('status', item.status)
      .select('id')
      .maybeSingle();
    setBusyId(null);
    if (updateError || !data) {
      setError('ثبت دستور انجام نشد؛ ممکن است پرونده هم‌زمان توسط کاربر دیگری تغییر کرده باشد.');
      return;
    }
    setOrders(old => ({ ...old, [item.id]: '' }));
    await load();
    setError(successLabel);
  }

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">کارتابل تأیید و دستور مدیر سازمان</h3>
            <p className="text-xs text-ink-600">هیچ ارجاع، مختومه‌سازی یا اجرای رأی بدون دستور ثبت‌شده مدیر نهایی نمی‌شود.</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>
      {error && <p className="text-sm text-ink-600">{error}</p>}
      {items.length === 0 && <p className="text-sm text-ink-600">موردی در انتظار دستور مدیر نیست.</p>}
      {items.map(item => {
        const action = item.status === 'در انتظار تأیید سازش توسط مدیر'
          ? 'تأیید سازش و مختومه‌سازی'
          : item.status === 'در انتظار دستور مدیر برای ارجاع'
            ? 'صدور دستور ارجاع به کمیته'
            : 'تأیید نهایی رأی و صدور دستور اجرا';
        return (
          <article key={item.id} className="flex flex-col gap-3 border-t border-ink-100 pt-3 first:border-0 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{item.violation_type} · تاکسی {item.taxi_identifier}</strong>
              <span className="rounded-full bg-gold-100 px-3 py-1 text-xs">{item.status}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-ink-600"><ProfileAvatar userId={item.reporter_user_id} name={item.reporter_name} size={34} /><span>بازرس خط: {item.reporter_name} · راننده مورد گزارش: {item.accused_driver_name || 'نامشخص'}</span></div>
            <p className="whitespace-pre-wrap text-sm">{item.description}</p>
            {item.settlement_note && <p className="rounded-lg bg-ink-50 p-2 text-xs">گزارش سازش کارشناس: {item.settlement_note}</p>}
            {item.committee_decision && (
              <div className="rounded-lg bg-ink-50 p-3 text-sm">
                <strong>رأی کمیته: {item.committee_decision}</strong>
                {item.committee_note && <p className="mt-1 whitespace-pre-wrap">{item.committee_note}</p>}
                {item.committee_minutes_draft && <p className="mt-2 whitespace-pre-wrap text-xs">صورت‌جلسه: {item.committee_minutes_draft}</p>}
                {item.committee_verdict_draft && <p className="mt-2 whitespace-pre-wrap text-xs">متن رأی: {item.committee_verdict_draft}</p>}
                {item.committee_decided_at && <p className="mt-1 text-xs text-ink-500">زمان صدور رأی: {new Date(item.committee_decided_at).toLocaleString('fa-IR')}</p>}
              </div>
            )}
            <ReportActivity reportId={item.id} profile={profile} />
            <DisciplinaryCommitteeDecision item={item} profile={profile} onSaved={() => void load()} />
            <label className="flex flex-col gap-1 text-xs text-ink-600">متن دستور / مبنای تأیید مدیر
              <textarea rows={3} maxLength={3000} minLength={5} required value={orders[item.id] ?? ''} onChange={e => setOrders(old => ({ ...old, [item.id]: e.target.value }))} className="field-input" placeholder="دستور مدیر، مبنای تأیید و اقدام بعدی را بنویسید…" />
            </label>
            {item.status === 'تأیید نهایی رأی' ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-w-[220px] flex-col gap-1 text-xs text-ink-600">انتخاب راننده برای ابلاغ رأی
                  <select value={selectedDrivers[item.id] || item.accused_driver_id || ''} onChange={e => setSelectedDrivers(old => ({ ...old, [item.id]: e.target.value }))} className="field-input">
                    <option value="">انتخاب راننده متخلف</option>
                    {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name}</option>)}
                  </select>
                </label>
                <button type="button" className="btn self-end" disabled={busyId === item.id} onClick={() => void notifyDriver(item)}>
                  <CheckCheck size={15} /> {busyId === item.id ? 'در حال ابلاغ…' : 'ابلاغ رأی به راننده'}
                </button>
              </div>
            ) : (
              <button type="button" className="btn self-start" disabled={busyId === item.id} onClick={() => void approve(item)}>
                <CheckCheck size={15} /> {busyId === item.id ? 'در حال ثبت…' : action}
              </button>
            )}
          </article>
        );
      })}
      <p className="text-xs text-ink-500">ثبت کاربر تأییدکننده، زمان و متن دستور در سابقه پرونده نگهداری می‌شود. این ثبت، امضای الکترونیکی داخلی سامانه است و جایگزین گواهی امضای دیجیتال قانونی نیست.</p>
    </section>
  );
}
