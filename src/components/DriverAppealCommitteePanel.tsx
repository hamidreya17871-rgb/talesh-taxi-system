import { useCallback, useEffect, useState } from 'react';
import { Gavel, RefreshCw, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type AppealCase = { id: string; taxi_identifier: string; violation_type: string; accused_driver_name: string | null; driver_appeal: string | null; driver_appeal_status: string | null; driver_appeal_review_note: string | null; driver_defense: string | null };
const DECISIONS = ['عدم احراز تخلف', 'تذکر کتبی', 'اخطار رسمی', 'تعلیق موقت فعالیت', 'پیشنهاد لغو پروانه فعالیت', 'تکمیل تحقیقات و ارائه مستندات'];

export default function DriverAppealCommitteePanel({ profile }: { profile: Profile }) {
  const [rows, setRows] = useState<AppealCase[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from('line_violation_reports')
      .select('id,taxi_identifier,violation_type,accused_driver_name,driver_appeal,driver_appeal_status,driver_appeal_review_note,driver_defense')
      .in('driver_appeal_status', ['در انتظار بررسی','پذیرفته شد - در انتظار بازنگری کمیته'])
      .order('driver_appeal_submitted_at', { ascending: true });
    if (queryError) { setError('دریافت اعتراض‌های رانندگان انجام نشد.'); return; }
    setError(''); setRows((data ?? []) as AppealCase[]);
  }, []);
  useEffect(() => { if (profile.is_disciplinary_committee) void load(); }, [load, profile.is_disciplinary_committee]);
  if (!profile.is_disciplinary_committee) return null;

  async function review(row: AppealCase, accept: boolean) {
    const note = (notes[row.id] ?? '').trim();
    if (note.length < 5) { setError('دلیل تصمیم حداقل ۵ نویسه باشد.'); return; }
    setBusy(row.id); setError('');
    const { error: rpcError } = await supabase.rpc('review_line_violation_driver_appeal', { p_case_id: row.id, p_accept: accept, p_review_note: note });
    setBusy(null);
    if (rpcError) { setError('بررسی اعتراض انجام نشد؛ وضعیت پرونده را تازه‌سازی کنید.'); return; }
    setNotes(old => ({ ...old, [row.id]: '' })); await load();
  }

  async function reconsider(row: AppealCase) {
    const decision = decisions[row.id] ?? '';
    const note = (notes[row.id] ?? '').trim();
    if (!decision || note.length < 5) { setError('رأی بازنگری‌شده و دلیل آن را کامل کنید.'); return; }
    setBusy(row.id); setError('');
    const { error: rpcError } = await supabase.rpc('record_line_violation_appeal_reconsideration', { p_case_id: row.id, p_decision: decision, p_note: note });
    setBusy(null);
    if (rpcError) { setError('ثبت رأی بازنگری‌شده انجام نشد.'); return; }
    await load();
  }

  return <section className="panel flex flex-col gap-3">
    <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Gavel size={19} className="text-brand-600" /><div><h3 className="font-bold">کارتابل اعتراض و بازنگری کمیته</h3><p className="text-xs text-ink-600">رسیدگی مستقل به اعتراض پس از رأی نهایی</p></div></div><button className="btn btn-secondary" type="button" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button></div>
    {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
    {rows.length === 0 && <p className="text-sm text-ink-600">اعتراض در انتظار بررسی یا بازنگری وجود ندارد.</p>}
    {rows.map(row => <article key={row.id} className="flex flex-col gap-2 border-t border-ink-100 pt-3 first:border-0 first:pt-0"><strong>{row.violation_type} · تاکسی {row.taxi_identifier}</strong><p className="text-xs text-ink-600">راننده: {row.accused_driver_name || 'ثبت‌شده در پرونده'}</p><p className="rounded-lg bg-ink-50 p-3 text-sm whitespace-pre-wrap">{row.driver_appeal}</p>{row.driver_appeal_status === 'در انتظار بررسی' ? <><label className="text-xs text-ink-600">دلیل پذیرش یا رد اعتراض<textarea className="field-input mt-1" rows={2} maxLength={2000} value={notes[row.id] ?? ''} onChange={e => setNotes(old => ({ ...old, [row.id]: e.target.value }))} /></label><div className="flex flex-wrap gap-2"><button className="btn" type="button" disabled={busy === row.id} onClick={() => void review(row, true)}>پذیرش و ارجاع برای بازنگری</button><button className="btn btn-secondary" type="button" disabled={busy === row.id} onClick={() => void review(row, false)}>رد مستدل اعتراض</button></div></> : <><label className="text-xs text-ink-600">رأی بازنگری‌شده<select className="field-input mt-1" value={decisions[row.id] ?? ''} onChange={e => setDecisions(old => ({ ...old, [row.id]: e.target.value }))}><option value="">انتخاب رأی</option>{DECISIONS.map(d => <option key={d}>{d}</option>)}</select></label><label className="text-xs text-ink-600">مستندات و دلیل رأی<textarea className="field-input mt-1" rows={3} maxLength={3000} value={notes[row.id] ?? ''} onChange={e => setNotes(old => ({ ...old, [row.id]: e.target.value }))} /></label><button className="btn self-start" type="button" disabled={busy === row.id} onClick={() => void reconsider(row)}><Send size={15} /> ارسال رأی بازنگری‌شده برای تأیید مدیر</button></>}</article>)}
  </section>;
}
