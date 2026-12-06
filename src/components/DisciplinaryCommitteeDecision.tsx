import { useEffect, useState } from 'react';
import { Printer, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';

type DecisionCase = {
  id: string;
  status: string;
  violation_type: string;
  taxi_identifier: string;
  accused_driver_name: string | null;
  location: string;
  description: string;
  committee_minutes_draft: string | null;
  committee_verdict_draft: string | null;
  committee_decision: string | null;
  committee_manager_member_name: string | null;
  committee_manager_opinion: string | null;
  committee_manager_vote: string | null;
  committee_council_member_name: string | null;
  committee_council_opinion: string | null;
  committee_council_vote: string | null;
  committee_taxi_member_name: string | null;
  committee_taxi_opinion: string | null;
  committee_taxi_vote: string | null;
};

type Props = { item: DecisionCase; profile: Profile; onSaved: () => void };

export default function DisciplinaryCommitteeDecision({ item, profile, onSaved }: Props) {
  const [managerName, setManagerName] = useState(item.committee_manager_member_name ?? (profile.role === 'manager' ? profile.full_name : ''));
  const [managerOpinion, setManagerOpinion] = useState(item.committee_manager_opinion ?? '');
  const [managerVote, setManagerVote] = useState(item.committee_manager_vote ?? '');
  const [councilName, setCouncilName] = useState(item.committee_council_member_name ?? '');
  const [councilOpinion, setCouncilOpinion] = useState(item.committee_council_opinion ?? '');
  const [councilVote, setCouncilVote] = useState(item.committee_council_vote ?? '');
  const [taxiName, setTaxiName] = useState(item.committee_taxi_member_name ?? '');
  const [taxiOpinion, setTaxiOpinion] = useState(item.committee_taxi_opinion ?? '');
  const [taxiVote, setTaxiVote] = useState(item.committee_taxi_vote ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  useEffect(() => { let active = true; void supabase.rpc('is_system_admin').then(({ data }) => { if (active) setIsSystemAdmin(data === true); }); return () => { active = false; }; }, []);

  useEffect(() => {
    if (!printOpen) return;
    const afterPrint = () => setPrintOpen(false);
    window.addEventListener('afterprint', afterPrint);
    window.print();
    return () => window.removeEventListener('afterprint', afterPrint);
  }, [printOpen]);

  const canEditManager = profile.role === 'manager' || profile.role === 'admin' || isSystemAdmin;
  const canEditRepresentatives = profile.is_disciplinary_committee === true || profile.role === 'admin';
  const isOpen = item.status === 'ارجاع به کمیته انضباطی';

  async function saveManager() {
    if (managerName.trim().length < 2 || managerOpinion.trim().length < 5 || !managerVote) {
      setMessage('نام، نظر و رأی مدیر سازمان را کامل کنید.');
      return;
    }
    setBusy(true); setMessage('');
    const { error } = await supabase.rpc('save_committee_manager_opinion', {
      p_report_id: item.id,
      p_member_name: managerName.trim(),
      p_opinion: managerOpinion.trim(),
      p_vote: managerVote,
    });
    setBusy(false);
    if (error) { setMessage('ثبت نظر مدیر انجام نشد؛ فقط حساب مدیر سازمان مجاز به ثبت این بخش است.'); return; }
    setMessage('نظر مدیر سازمان ثبت شد.');
    onSaved();
  }

  async function saveRepresentatives() {
    if (councilName.trim().length < 2 || councilOpinion.trim().length < 5 || !councilVote ||
        taxiName.trim().length < 2 || taxiOpinion.trim().length < 5 || !taxiVote) {
      setMessage('نام، نظر و رأی هر دو نماینده شورا و تاکسیرانان را کامل کنید.');
      return;
    }
    setBusy(true); setMessage('');
    const now = new Date().toISOString();
    const { data, error } = await supabase.from('line_violation_reports').update({
      committee_council_member_name: councilName.trim(),
      committee_council_opinion: councilOpinion.trim(),
      committee_council_vote: councilVote,
      committee_council_user_id: profile.user_id,
      committee_council_at: now,
      committee_taxi_member_name: taxiName.trim(),
      committee_taxi_opinion: taxiOpinion.trim(),
      committee_taxi_vote: taxiVote,
      committee_taxi_user_id: profile.user_id,
      committee_taxi_at: now,
    }).eq('id', item.id).eq('status', 'ارجاع به کمیته انضباطی').select('id').maybeSingle();
    setBusy(false);
    if (error || !data) { setMessage('ثبت نظرات نمایندگان انجام نشد؛ وضعیت پرونده یا مجوز را بررسی کنید.'); return; }
    setMessage('نظر نماینده شورا و نماینده تاکسیرانان ثبت شد.');
    onSaved();
  }

  const voteLabel = (vote: string | null) => vote || 'ثبت نشده';
  return <section className="flex flex-col gap-3 rounded-xl border border-brand-200 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-sm">سه نظر مستقل اعضای کمیته انضباطی</strong>
      <button type="button" className="btn btn-secondary print:hidden" onClick={() => setPrintOpen(true)}><Printer size={14}/> چاپ صورت‌جلسه و رأی</button>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <div className="rounded-lg border border-ink-200 p-3">
        <strong className="text-sm">۱. مدیر سازمان</strong>
        {canEditManager && (isOpen || isSystemAdmin) ? <div className="mt-2 flex flex-col gap-2">
          <label className="text-xs">نام عضو<input className="field-input mt-1" value={managerName} onChange={e => setManagerName(e.target.value)}/></label>
          <label className="text-xs">نظر مدیر<textarea rows={4} className="field-input mt-1" value={managerOpinion} onChange={e => setManagerOpinion(e.target.value)}/></label>
          <label className="text-xs">رأی<select className="field-input mt-1" value={managerVote} onChange={e => setManagerVote(e.target.value)}><option value="">انتخاب رأی</option><option>موافق</option><option>مخالف</option><option>ممتنع</option></select></label>
          <button type="button" className="btn self-start" disabled={busy} onClick={() => void saveManager()}><Save size={14}/> ثبت نظر مدیر</button>
        </div> : <p className="mt-2 whitespace-pre-wrap text-xs leading-6">{item.committee_manager_member_name || 'نام ثبت نشده'} · {voteLabel(item.committee_manager_vote)}<br/>{item.committee_manager_opinion || 'نظر ثبت نشده'}</p>}
      </div>
      <div className="rounded-lg border border-ink-200 p-3">
        <strong className="text-sm">۲. نماینده شورا</strong>
        {canEditRepresentatives && isOpen ? <div className="mt-2 flex flex-col gap-2">
          <label className="text-xs">نام عضو<input className="field-input mt-1" value={councilName} onChange={e => setCouncilName(e.target.value)}/></label>
          <label className="text-xs">نظر نماینده<textarea rows={4} className="field-input mt-1" value={councilOpinion} onChange={e => setCouncilOpinion(e.target.value)}/></label>
          <label className="text-xs">رأی<select className="field-input mt-1" value={councilVote} onChange={e => setCouncilVote(e.target.value)}><option value="">انتخاب رأی</option><option>موافق</option><option>مخالف</option><option>ممتنع</option></select></label>
        </div> : <p className="mt-2 whitespace-pre-wrap text-xs leading-6">{item.committee_council_member_name || 'نام ثبت نشده'} · {voteLabel(item.committee_council_vote)}<br/>{item.committee_council_opinion || 'نظر ثبت نشده'}</p>}
      </div>
      <div className="rounded-lg border border-ink-200 p-3">
        <strong className="text-sm">۳. نماینده تاکسیرانان</strong>
        {canEditRepresentatives && isOpen ? <div className="mt-2 flex flex-col gap-2">
          <label className="text-xs">نام عضو<input className="field-input mt-1" value={taxiName} onChange={e => setTaxiName(e.target.value)}/></label>
          <label className="text-xs">نظر نماینده<textarea rows={4} className="field-input mt-1" value={taxiOpinion} onChange={e => setTaxiOpinion(e.target.value)}/></label>
          <label className="text-xs">رأی<select className="field-input mt-1" value={taxiVote} onChange={e => setTaxiVote(e.target.value)}><option value="">انتخاب رأی</option><option>موافق</option><option>مخالف</option><option>ممتنع</option></select></label>
        </div> : <p className="mt-2 whitespace-pre-wrap text-xs leading-6">{item.committee_taxi_member_name || 'نام ثبت نشده'} · {voteLabel(item.committee_taxi_vote)}<br/>{item.committee_taxi_opinion || 'نظر ثبت نشده'}</p>}
      </div>
    </div>
    {canEditRepresentatives && isOpen && <button type="button" className="btn self-start" disabled={busy} onClick={() => void saveRepresentatives()}><Save size={14}/> ثبت نظر دو نماینده</button>}
    {message && <p className="text-xs text-brand-700">{message}</p>}
    {printOpen && <div className="hidden print:block disciplinary-verdict-print" dir="rtl">
      <h1>صورت‌جلسه و رأی کمیته انضباطی سازمان حمل‌ونقل و تاکسیرانی تالش</h1>
      <p>موضوع: {item.violation_type} · شماره تاکسی: {item.taxi_identifier}</p>
      <p>راننده: {item.accused_driver_name || 'نامشخص'} · محل وقوع: {item.location}</p>
      <p>شرح پرونده: {item.description}</p>
      <h2>صورت‌جلسه</h2><p>{item.committee_minutes_draft || 'ثبت نشده'}</p>
      <h2>نظر اعضای کمیته</h2>
      <p><b>مدیر سازمان — {item.committee_manager_member_name || 'نام ثبت نشده'} — {voteLabel(item.committee_manager_vote)}</b><br/>{item.committee_manager_opinion || 'ثبت نشده'}</p>
      <p><b>نماینده شورا — {item.committee_council_member_name || 'نام ثبت نشده'} — {voteLabel(item.committee_council_vote)}</b><br/>{item.committee_council_opinion || 'ثبت نشده'}</p>
      <p><b>نماینده تاکسیرانان — {item.committee_taxi_member_name || 'نام ثبت نشده'} — {voteLabel(item.committee_taxi_vote)}</b><br/>{item.committee_taxi_opinion || 'ثبت نشده'}</p>
      <h2>رأی نهایی</h2><p>{item.committee_decision || 'در انتظار صدور رأی'}</p><p>{item.committee_verdict_draft || 'ثبت نشده'}</p>
      <div className="signatures"><span>امضای مدیر سازمان</span><span>امضای نماینده شورا</span><span>امضای نماینده تاکسیرانان</span></div>
    </div>}
    <style>{`@media print { body * { visibility: hidden !important; } .disciplinary-verdict-print, .disciplinary-verdict-print * { visibility: visible !important; } .disciplinary-verdict-print { display:block !important; position:absolute; inset:0; width:100%; padding:18mm; background:#fff; color:#000; direction:rtl; font:12pt Tahoma,Arial,sans-serif; } .disciplinary-verdict-print h1 { text-align:center; font-size:18pt; font-weight:bold; margin-bottom:24px; } .disciplinary-verdict-print h2 { margin-top:20px; font-weight:bold; border-bottom:1px solid #777; padding-bottom:6px; } .disciplinary-verdict-print p { margin:10px 0; line-height:1.9; white-space:pre-wrap; } .disciplinary-verdict-print .signatures { display:flex; justify-content:space-between; margin-top:60px; } }`}</style>
  </section>;
}
