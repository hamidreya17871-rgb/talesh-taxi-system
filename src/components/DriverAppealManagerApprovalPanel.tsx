import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type Row = { id: string; taxi_identifier: string; violation_type: string; accused_driver_name: string | null; driver_appeal: string | null; appeal_revised_decision: string | null; appeal_revised_note: string | null };
export default function DriverAppealManagerApprovalPanel({ profile }: { profile: Profile }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [orders, setOrders] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const canApprove = profile.role === 'manager';
  const load = useCallback(async () => {
    if (!canApprove) return;
    const { data, error: queryError } = await supabase.from('line_violation_reports')
      .select('id,taxi_identifier,violation_type,accused_driver_name,driver_appeal,appeal_revised_decision,appeal_revised_note')
      .eq('driver_appeal_status', 'رأی بازنگری‌شده - در انتظار تأیید مدیر')
      .order('appeal_revised_at', { ascending: true });
    if (queryError) { setError('دریافت آرای بازنگری‌شده انجام نشد.'); return; }
    setError(''); setRows((data ?? []) as Row[]);
  }, [canApprove]);
  useEffect(() => { void load(); }, [load]);
  if (!canApprove) return null;
  async function approve(row: Row) {
    const note = (orders[row.id] ?? '').trim();
    if (note.length < 5) { setError('متن دستور مدیر حداقل ۵ نویسه باشد.'); return; }
    setBusy(row.id); setError('');
    const { error: rpcError } = await supabase.rpc('approve_line_violation_appeal_reconsideration', { p_case_id: row.id, p_order_note: note });
    setBusy(null);
    if (rpcError) { setError('تأیید رأی بازنگری‌شده انجام نشد؛ وضعیت پرونده را تازه‌سازی کنید.'); return; }
    setOrders(old => ({ ...old, [row.id]: '' })); await load();
  }
  return <section className="panel flex flex-col gap-3"><div className="flex items-center justify-between gap-2"><div><h3 className="font-bold">تأیید نهایی اعتراض‌های پذیرفته‌شده</h3><p className="text-xs text-ink-600">رأی بازنگری‌شده کمیته فقط با دستور مدیر نهایی می‌شود</p></div><button className="btn btn-secondary" type="button" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button></div>{error && <p role="alert" className="text-sm text-error-600">{error}</p>}{rows.length === 0 && <p className="text-sm text-ink-600">رأی بازنگری‌شده‌ای در انتظار دستور مدیر نیست.</p>}{rows.map(row => <article key={row.id} className="flex flex-col gap-2 border-t border-ink-100 pt-3 first:border-0 first:pt-0"><strong>{row.violation_type} · تاکسی {row.taxi_identifier}</strong><p className="text-xs text-ink-600">راننده: {row.accused_driver_name || 'ثبت‌شده در پرونده'}</p><p className="text-sm whitespace-pre-wrap">اعتراض: {row.driver_appeal}</p><div className="rounded-lg bg-ink-50 p-3 text-sm"><strong>رأی بازنگری‌شده: {row.appeal_revised_decision}</strong><p className="mt-1 whitespace-pre-wrap">{row.appeal_revised_note}</p></div><label className="text-xs text-ink-600">دستور و مبنای تأیید مدیر<textarea className="field-input mt-1" rows={2} maxLength={2000} value={orders[row.id] ?? ''} onChange={e => setOrders(old => ({ ...old, [row.id]: e.target.value }))} /></label><button className="btn self-start" type="button" disabled={busy === row.id} onClick={() => void approve(row)}><CheckCheck size={15} /> {busy === row.id ? 'در حال ثبت…' : 'تأیید نهایی رأی بازنگری‌شده'}</button></article>)}</section>;
}
