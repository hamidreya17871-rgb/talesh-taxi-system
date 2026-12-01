import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type CaseRow = {
  id: string;
  taxi_identifier: string;
  violation_type: string;
  location: string;
  description: string;
  status: string;
  committee_decision: string | null;
  committee_note: string | null;
  driver_defense: string | null;
  driver_defense_submitted_at: string | null;
  driver_appeal: string | null;
  driver_appeal_submitted_at: string | null;
  driver_appeal_status: string | null;
  driver_appeal_review_note: string | null;
  created_at: string;
};

export default function DriverDisciplinaryCases({ profile }: { profile: Profile }) {
  const [rows, setRows] = useState<CaseRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!profile.driver_id) { setRows([]); return; }
    const { data, error: queryError } = await supabase.from('line_violation_reports')
      .select('id,taxi_identifier,violation_type,location,description,status,committee_decision,committee_note,driver_defense,driver_defense_submitted_at,driver_appeal,driver_appeal_submitted_at,driver_appeal_status,driver_appeal_review_note,created_at')
      .eq('accused_driver_id', profile.driver_id).order('created_at', { ascending: false });
    if (queryError) { setError('دریافت پرونده‌های انضباطی انجام نشد.'); return; }
    setError(''); setRows((data ?? []) as CaseRow[]);
  }, [profile.driver_id]);
  useEffect(() => { void load(); }, [load]);

  async function submit(row: CaseRow, kind: 'defense' | 'appeal') {
    const value = (drafts[row.id] ?? '').trim();
    if (value.length < 10) { setError('متن دفاعیه یا اعتراض باید حداقل ۱۰ نویسه باشد.'); return; }
    setBusy(row.id); setError('');
    const { error: rpcError } = await supabase.rpc(
      kind === 'defense' ? 'submit_line_violation_driver_defense' : 'submit_line_violation_driver_appeal',
      kind === 'defense' ? { p_case_id: row.id, p_defense: value } : { p_case_id: row.id, p_appeal: value },
    );
    setBusy(null);
    if (rpcError) { setError('ثبت متن انجام نشد؛ وضعیت پرونده ممکن است تغییر کرده باشد.'); return; }
    setDrafts(current => ({ ...current, [row.id]: '' }));
    await load();
  }

  if (!profile.driver_id) return null;
  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><ShieldAlert size={19} className="text-brand-600" /><div><h3 className="font-bold">پرونده‌های انضباطی من</h3><p className="text-xs text-ink-600">مشاهده ابلاغ، ثبت دفاعیه و اعتراض به رأی نهایی</p></div></div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>
      {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
      {rows.length === 0 && <p className="text-sm text-ink-600">پرونده‌ای به حساب رانندگی شما منتسب نشده است.</p>}
      {rows.map(row => (
        <article key={row.id} className="flex flex-col gap-3 border-t border-ink-100 pt-3 first:border-0 first:pt-0">
          <div className="flex flex-wrap justify-between gap-2"><strong>{row.violation_type} · تاکسی {row.taxi_identifier}</strong><span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{row.status}</span></div>
          <p className="text-xs text-ink-600">محل: {row.location} · تاریخ ثبت: {new Date(row.created_at).toLocaleDateString('fa-IR')}</p>
          <p className="whitespace-pre-wrap text-sm">{row.description}</p>
          {row.committee_decision && <div className="rounded-lg bg-ink-50 p-3 text-sm"><strong>رأی کمیته: {row.committee_decision}</strong>{row.committee_note && <p className="mt-1 whitespace-pre-wrap">{row.committee_note}</p>}</div>}
          {row.driver_defense && <p className="rounded-lg bg-blue-50 p-3 text-sm"><strong>دفاعیه ثبت‌شده:</strong> {row.driver_defense}</p>}
          {row.status === 'ارجاع به کمیته انضباطی' && !row.driver_defense_submitted_at && <div className="flex flex-col gap-2"><label className="text-xs text-ink-600">ثبت دفاعیه پیش از صدور رأی<textarea className="field-input mt-1" rows={3} maxLength={3000} value={drafts[row.id] ?? ''} onChange={e => setDrafts(old => ({ ...old, [row.id]: e.target.value }))} /></label><button className="btn self-start" type="button" disabled={busy === row.id} onClick={() => void submit(row, 'defense')}><Send size={15} /> ثبت دفاعیه</button></div>}
          {row.driver_appeal && <div className="rounded-lg bg-ink-50 p-3 text-sm"><strong>اعتراض ثبت‌شده ({row.driver_appeal_status || 'در جریان'}):</strong><p className="mt-1 whitespace-pre-wrap">{row.driver_appeal}</p>{row.driver_appeal_review_note && <p className="mt-2 text-xs">نتیجه بررسی: {row.driver_appeal_review_note}</p>}</div>}
          {row.status === 'تأیید نهایی رأی' && !row.driver_appeal_submitted_at && <div className="flex flex-col gap-2"><label className="text-xs text-ink-600">اعتراض به رأی نهایی<textarea className="field-input mt-1" rows={3} maxLength={3000} value={drafts[row.id] ?? ''} onChange={e => setDrafts(old => ({ ...old, [row.id]: e.target.value }))} /></label><button className="btn self-start" type="button" disabled={busy === row.id} onClick={() => void submit(row, 'appeal')}><Send size={15} /> ثبت اعتراض</button></div>}
        </article>
      ))}
    </section>
  );
}
