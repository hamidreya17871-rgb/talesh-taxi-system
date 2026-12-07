import { useState, type FormEvent } from 'react';
import { Send, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { LetterRecord } from '@/components/LetterFormModal';
import type { StaffRole } from '@/lib/staff';

type StaffOption = { user_id: string; full_name: string; role: 'manager' | 'admin' | 'expert'; signature_data_url?: string | null; is_secretariat_expert?: boolean; is_disciplinary_committee?: boolean };

type Props = {
  letter: LetterRecord;
  staff: StaffOption[];
  currentUserId: string;
  currentUserRole: StaffRole;
  isSecretariatExpert?: boolean;
  isDisciplinaryCommittee?: boolean;
  onSaved: () => void;
  onClose: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

const GENERIC_ERROR = 'ارجاع انجام نشد. لطفاً دوباره تلاش کنید.';

export default function ReferralModal({ letter, staff, currentUserId, currentUserRole, isSecretariatExpert, isDisciplinaryCommittee, onSaved, onClose, onNotify }: Props) {
  const [referredTo, setReferredTo] = useState('');
  const followUpOnly = letter.direction === 'outgoing' && ['صادر شده', 'در انتظار پاسخ'].includes(letter.status);
  const [action, setAction] = useState<'review' | 'follow-up' | 'signature'>(followUpOnly ? 'follow-up' : 'review');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligible = staff
    .filter(s => s.user_id !== currentUserId && s.role !== 'admin' && (s.is_disciplinary_committee !== true || s.is_secretariat_expert === true) && (s.role !== 'expert' || s.is_secretariat_expert === true) && (s.role !== 'manager' || letter.direction !== 'outgoing' || (currentUserRole === 'expert' && isSecretariatExpert === true && isDisciplinaryCommittee !== true)))
    .sort((a, b) => (a.role === 'manager' ? 0 : 1) - (b.role === 'manager' ? 0 : 1) || a.full_name.localeCompare(b.full_name, 'fa'));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!referredTo) {
      setError('گیرنده ارجاع را انتخاب کنید.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: referralError } = await supabase.rpc('create_letter_referral', {
      p_letter_id: letter.id,
      p_referred_to: referredTo,
      p_action: followUpOnly ? 'follow-up' : action,
      p_note: note.trim() || null,
    });
    if (referralError) {
      setError(referralError.message || GENERIC_ERROR);
      setBusy(false);
      return;
    }
    onNotify('نامه ارجاع شد');
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-[18px]" onClick={() => !busy && onClose()}>
      <div className="panel w-full max-w-[420px] animate-pop-in" onClick={event => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">ارجاع نامه</h2>
            <p className="mt-1 text-xs text-ink-600">نامه شماره {letter.letter_no} — {letter.subject}</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} aria-label="بستن">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-[13px]">
          <div className="flex flex-col gap-[7px]">
            <label htmlFor="referral-to" className="text-xs text-ink-600">ارجاع به</label>
            <select id="referral-to" value={referredTo} onChange={e => { const id = e.target.value; setReferredTo(id); const target = eligible.find(item => item.user_id === id); if (target?.role === 'manager') setAction('signature'); else if (target?.role === 'expert' && !followUpOnly) setAction('review'); }} className="field-input">
              <option value="">انتخاب کنید…</option>
              {eligible.map(s => (
                <option key={s.user_id} value={s.user_id}>{s.role === 'manager' ? `مدیر سازمان — ${s.full_name}` : `کارشناس — ${s.full_name}`}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="referral-action" className="text-xs text-ink-600">نوع اقدام</label>
            <select id="referral-action" value={followUpOnly ? "follow-up" : action} onChange={e => setAction(e.target.value as 'review' | 'follow-up' | 'signature')} className="field-input">
              {followUpOnly ? (
                <option value="follow-up">پیگیری</option>
              ) : eligible.find(item => item.user_id === referredTo)?.role === 'manager' ? (
                <option value="signature">ارجاع به مدیر برای امضاء</option>
              ) : (
                <>
                  <option value="review">بررسی کارشناسی</option>
                  <option value="follow-up">پیگیری</option>
                </>
              )}
            </select>
            {followUpOnly && <p className="text-[11px] text-ink-500">پس از صدور نامه، ارجاع جدید فقط برای پیگیری پاسخ مجاز است.</p>}
            {!followUpOnly && eligible.find(item => item.user_id === referredTo)?.role === 'manager' && <p className="text-[11px] text-ink-500">با این ارجاع، نامه به وضعیت «در انتظار تأیید مدیر» منتقل و در کارتابل امضای مدیر ثبت می‌شود.</p>}
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="referral-note" className="text-xs text-ink-600">توضیح (اختیاری)</label>
            <textarea id="referral-note" rows={3} value={note} onChange={e => setNote(e.target.value)} className="field-input" />
          </div>

          {error && <p className="text-sm text-error-500">{error}</p>}
          <button type="submit" className="btn mt-2" disabled={busy}>
            <Send size={16} />
            {busy ? 'لطفاً صبر کنید…' : 'ارجاع نامه'}
          </button>
        </form>
      </div>
    </div>
  );
}
