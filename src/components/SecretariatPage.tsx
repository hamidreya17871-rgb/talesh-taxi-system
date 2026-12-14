import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Eye, Pencil, Plus, Printer, RefreshCw, Search, Trash2, RotateCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { callStaffApi } from '@/lib/staffApi';
import LetterFormModal, { letterDateText, type LetterRecord } from '@/components/LetterFormModal';
import LetterPreviewModal from '@/components/LetterPreviewModal';
import ReferralModal from '@/components/ReferralModal';
import { printLetter } from '@/lib/letterhead';
import type { Profile } from '@/lib/staff';
import CitizenReportsPanel from '@/components/CitizenReportsPanel';
import LineInspectorReports from '@/components/LineInspectorReports';
import DisciplinaryCommitteePanel from '@/components/DisciplinaryCommitteePanel';
import DisciplinaryManagerApprovalPanel from '@/components/DisciplinaryManagerApprovalPanel';
import OutgoingLetterWorkflowActions from '@/components/OutgoingLetterWorkflowActions';
import SecretariatManagementPanel from '@/components/SecretariatManagementPanel';
import AdministrativeWritingAssistant from '@/components/AdministrativeWritingAssistant';
import OrganizationCirculars from '@/components/OrganizationCirculars';
import DriverRequestsPanel from '@/components/DriverRequestsPanel';

type Props = {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  managerInboxRequest?: number;
};

type StaffOption = { user_id: string; full_name: string; role: 'admin' | 'manager' | 'expert'; signature_data_url?: string | null; is_secretariat_expert?: boolean; is_disciplinary_committee?: boolean };

type WorkflowEvent = { id: string; letter_id: string; event_type: string; details: Record<string, unknown>; created_at: string; actor_id: string | null; actor: { full_name: string | null } | { full_name: string | null }[] | null };

type ReferralRow = {
  id: string;
  letter_id: string;
  referred_to: string;
  action: string;
  note: string | null;
  status: string;
  created_at: string;
  due_at: string | null;
  reviewer: { full_name: string | null } | { full_name: string | null }[] | null;
};

const LOAD_ERROR = 'نامه‌ها دریافت نشد. لطفاً دوباره تلاش کنید.';
const ACTION_ERROR = 'عملیات انجام نشد. لطفاً دوباره تلاش کنید.';
const ACTION_LABELS: Record<string, string> = { review: 'بررسی', 'follow-up': 'پیگیری', signature: 'امضا' };
const PRIORITY_LABELS: Record<string, string> = { normal: 'عادی', urgent: 'فوری', immediate: 'آنی' };
const EVENT_LABELS: Record<string, string> = { letter_registered: 'ثبت نامه', letter_edited: 'ویرایش محتوای نامه', priority_changed: 'تغییر فوریت', status_changed: 'تغییر وضعیت', referred: 'ارجاع به کارشناس', referral_completed: 'ثبت انجام ارجاع', deadline_changed: 'تغییر سررسید اقدام' };
const FIELD_LABELS: Record<string, string> = { subject: 'موضوع', body: 'متن', correspondent: 'فرستنده/گیرنده', letter_no: 'شماره نامه', letter_date: 'تاریخ نامه', attachment_path: 'پیوست' };
const ARCHIVED_LETTER_STATUSES = ['صادر شده', 'در انتظار پاسخ', 'مختومه'];
const isInFinalArchive = (letter: LetterRecord) =>
  ARCHIVED_LETTER_STATUSES.includes(letter.status) || Boolean(letter.sent_at);
const formatTehranDateTime = (value: string) => new Date(value).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
const workflowValue = (value: unknown) => {
  if (typeof value !== 'string') return value == null ? '—' : String(value);
  const priorities: Record<string, string> = { normal: 'عادی', urgent: 'فوری', immediate: 'آنی' };
  if (priorities[value]) return priorities[value];
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatTehranDateTime(value);
  return value;
};

export default function SecretariatPage({ profile, onNotify, managerInboxRequest = 0 }: Props) {
  const [letters, setLetters] = useState<LetterRecord[] | null>(null);
  const [referrals, setReferrals] = useState<Map<string, ReferralRow[]>>(new Map());
  const [workflowEvents, setWorkflowEvents] = useState<Map<string, WorkflowEvent[]>>(new Map());
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editor, setEditor] = useState<LetterRecord | null | undefined>(undefined);
  const [editorPrintLayoutOnly, setEditorPrintLayoutOnly] = useState(false);
  const [viewingLetter, setViewingLetter] = useState<LetterRecord | null>(null);
  const [referralLetter, setReferralLetter] = useState<LetterRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'incoming' | 'outgoing'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [showArchived, setShowArchived] = useState(false);
  const [showClosedArchive, setShowClosedArchive] = useState(false);
  const [managerInboxOnly, setManagerInboxOnly] = useState(false);

  const isManager = profile.role === 'manager' || profile.role === 'admin';
  const isSystemAdmin = profile.role === 'admin';
  const isLegalOnly = profile.role === 'expert' && Boolean(profile.is_legal_expert) && !profile.is_secretariat_expert;
  const canManagePrintLayout = profile.role === 'admin' || profile.role === 'manager' || (profile.role === 'expert' && profile.is_active && profile.approval_status === 'approved' && profile.is_secretariat_expert === true);
  const isCommitteeOnly = profile.role === 'expert' && Boolean(profile.is_disciplinary_committee) && !profile.is_secretariat_expert && !isLegalOnly;

  const load = useCallback(async () => {
    if (isCommitteeOnly) return;
    setLoadError(null);
    setLetters(null);
    try {
      const [lettersResult, referralsResult, eventsResult, staffResult] = await Promise.all([
        (showArchived ? supabase.from('letters').select('*').not('deleted_at', 'is', null) : supabase.from('letters').select('*').is('deleted_at', null)).order('created_at', { ascending: false }),
        supabase
          .from('letter_referrals')
          .select('id, letter_id, referred_to, action, note, status, created_at, due_at, reviewer:referred_to(full_name)')
          .order('created_at', { ascending: false }),
        supabase.from('letter_workflow_events').select('id, letter_id, event_type, details, created_at, actor_id, actor:actor_id(full_name)').order('created_at', { ascending: false }).limit(1000),
        callStaffApi<{ items: StaffOption[] }>('list-staff'),
      ]);
      if (lettersResult.error || referralsResult.error) {
        setLoadError(LOAD_ERROR);
        return;
      }
      setLetters(lettersResult.data as LetterRecord[]);

      const referralMap = new Map<string, ReferralRow[]>();
      for (const row of (referralsResult.data ?? []) as unknown as ReferralRow[]) {
        const list = referralMap.get(row.letter_id) ?? [];
        list.push(row);
        referralMap.set(row.letter_id, list);
      }
      setReferrals(referralMap);
      const eventMap = new Map<string, WorkflowEvent[]>();
      for (const event of (eventsResult.data ?? []) as WorkflowEvent[]) {
        const list = eventMap.get(event.letter_id) ?? [];
        list.push(event);
        list.sort((a, b) => a.created_at.localeCompare(b.created_at));
        eventMap.set(event.letter_id, list);
      }
      setWorkflowEvents(eventMap);
      setStaff(Array.isArray(staffResult.items) ? staffResult.items : []);
    } catch {
      setLoadError(LOAD_ERROR);
    }
  }, [isCommitteeOnly, showArchived]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (managerInboxRequest > 0) {
      setManagerInboxOnly(true);
      setShowArchived(false);
      setShowClosedArchive(false);
      setFilter('all');
      setStatusFilter('all');
      setSearch('');
    }
  }, [managerInboxRequest]);

  if (isCommitteeOnly) {
    return (
      <section className="flex flex-col gap-5">
        <DisciplinaryCommitteePanel profile={profile} />
      </section>
    );
  }

  async function remove(letter: LetterRecord) {
    if (!isSystemAdmin) return;
    if (!window.confirm('این نامه از هر مرحله‌ای که باشد به سطل بازیافت منتقل شود؟ سوابق و پیوست‌ها تا زمان حذف دائمی حفظ می‌شوند.')) return;
    setBusyId(letter.id);
    const { error } = await supabase.rpc('archive_letter_to_recycle_bin', { p_letter_id: letter.id });
    setBusyId(null);
    if (error) {
      onNotify(error.message || ACTION_ERROR, 'error');
      return;
    }
    onNotify('نامه به سطل بازیافت منتقل شد؛ سوابق و پیوست‌ها محفوظ‌اند و امکان بازیابی وجود دارد.');
    void load();
  }

  async function restore(letter: LetterRecord) {
    if (!isManager) return;
    if (!window.confirm('این نامه بازیابی و دوباره در فهرست فعال دبیرخانه نمایش داده شود؟')) return;
    setBusyId(letter.id);
    const { error } = await supabase.rpc('restore_letter_from_recycle_bin', { p_letter_id: letter.id });
    setBusyId(null);
    if (error) {
      onNotify('بازیابی نامه انجام نشد. لطفاً دوباره تلاش کنید.', 'error');
      return;
    }
    onNotify('نامه با موفقیت بازیابی شد.');
    void load();
  }

  async function permanentlyDelete(letter: LetterRecord) {
    if (!isSystemAdmin || !showArchived) return;
    if (!window.confirm(`هشدار: نامه شماره ${letter.letter_no}، سوابق وابسته و فایل‌های پیوست آن برای همیشه حذف می‌شود. سابقه ممیزی حذف برای پیگیری اداری باقی می‌ماند. ادامه می‌دهید؟`)) return;
    const confirmation = window.prompt(`برای تأیید حذف دائمی، شماره نامه ${letter.letter_no} را وارد کنید:`);
    const normalized = (confirmation ?? '').replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).trim();
    if (normalized !== String(letter.letter_no)) {
      onNotify('شماره واردشده مطابقت نداشت؛ حذف انجام نشد.', 'error');
      return;
    }
    setBusyId(letter.id);
    try {
      const result = await callStaffApi<{ deleted: boolean; files_cleaned: boolean; cleanup_warning?: string | null }>('permanently-delete-archived-letter', { letter_id: letter.id });
      onNotify(result.files_cleaned ? 'نامه و پیوست‌های آن برای همیشه حذف شدند؛ سابقه ممیزی محفوظ است.' : (result.cleanup_warning ?? 'نامه حذف شد؛ پاک‌سازی فایل‌های پیوست نیازمند بررسی است.'), result.files_cleaned ? 'success' : 'error');
      void load();
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : 'حذف دائمی انجام نشد.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function clearLetterHistory(letter: LetterRecord) {
    if (profile.role !== 'admin' || busyId) return;
    if (!window.confirm(`گردش اقدامات و ارجاع‌های نامه شماره ${letter.letter_no} حذف شود؟ متن نامه، پیوست‌ها و خود پرونده باقی می‌ماند؛ گزارش ممیزی حذف ثبت خواهد شد.`)) return;
    setBusyId(letter.id);
    const { error } = await supabase.rpc('clear_case_workflow_history', { p_module: 'secretariat', p_record_id: letter.id });
    setBusyId(null);
    if (error) { onNotify('پاک‌کردن گردش نامه انجام نشد؛ دسترسی مدیرکل سامانه بررسی شود.', 'error'); return; }
    onNotify('گردش و ارجاع‌های نامه پاک شد؛ گزارش ممیزی حذف محفوظ است.');
    void load();
  }

  async function completeReferral(referral: ReferralRow, direction: 'incoming' | 'outgoing') {
    if (referral.action === 'signature' && direction === 'outgoing') {
      onNotify('ارجاع امضاء فقط با ثبت امضای واقعی مدیر تکمیل می‌شود.', 'error');
      return;
    }
    setBusyId(referral.id);
    const { error } = await supabase.rpc('complete_letter_referral', {
      p_referral_id: referral.id,
    });
    setBusyId(null);
    if (error) {
      onNotify(error.message || 'ثبت نتیجه ارجاع انجام نشد؛ وضعیت و دسترسی ارجاع بررسی شود.', 'error');
      return;
    }
    onNotify(referral.action === 'review' ? 'بررسی کارشناسی تکمیل و نامه برای امضای مدیر ارسال شد.' : 'انجام پیگیری ثبت شد.');
    void load();
  }

  const normalizeSearch = (value: string) =>
    value
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .trim()
      .toLocaleLowerCase('fa');
  const query = normalizeSearch(search);
  const visible = (letters ?? []).filter(l => {
    const directionMatches = filter === 'all' || l.direction === filter;
    const statusMatches = statusFilter === 'all' || l.status === statusFilter;
    const searchable = normalizeSearch([l.letter_no, l.subject, l.body, l.correspondent].filter(Boolean).join(' '));
    const archiveMatches = showArchived || (showClosedArchive
      ? isInFinalArchive(l)
      : !isInFinalArchive(l));
    const managerInboxMatches = !managerInboxOnly || (['manager', 'admin'].includes(profile.role) && l.direction === 'outgoing' && (l.status === 'در انتظار تأیید مدیر' || (l.status === 'امضا شده' && (profile.role === 'admin' ? Boolean(l.manager_signed_at) : l.manager_signed_by === profile.user_id))));
    return directionMatches && statusMatches && archiveMatches && managerInboxMatches && (!query || searchable.includes(query));
  });
  const countableLetters = (letters ?? []).filter(l => showArchived || (showClosedArchive
    ? isInFinalArchive(l)
    : !isInFinalArchive(l)));
  const managerSignaturePendingCount = countableLetters.filter(l => l.direction === 'outgoing' && (l.status === 'در انتظار تأیید مدیر' || (l.status === 'امضا شده' && (profile.role === 'admin' ? Boolean(l.manager_signed_at) : l.manager_signed_by === profile.user_id)))).length;
  const pendingCount = countableLetters.filter(l =>
    ['ثبت شده', 'در حال بررسی', 'ارجاع شده', 'در انتظار بررسی کارشناس', 'در انتظار تأیید مدیر', 'در انتظار امضا'].includes(l.status)
  ).length;
  const statusOptions = [...new Set(countableLetters.map(l => l.status).filter(Boolean))];

  return (
    <section className="flex flex-col gap-5">
      {!isLegalOnly && <DriverRequestsPanel profile={profile} onNotify={onNotify} />}
      {!isLegalOnly && <CitizenReportsPanel profile={profile} />}
      {!isLegalOnly && <LineInspectorReports profile={profile} mode="staff" />}
      {isManager && <DisciplinaryManagerApprovalPanel profile={profile} />}
      {isManager && <SecretariatManagementPanel profile={profile} onNotify={onNotify} />}
      {profile.role === 'admin' && <OrganizationCirculars profile={profile} onNotify={onNotify} />}
      {!isLegalOnly && <AdministrativeWritingAssistant />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">دبیرخانه</h2>
          <p className="mt-1 text-sm text-ink-600">{managerInboxOnly ? 'نامه‌های ارجاع‌شده برای امضای نهایی مدیر' : showArchived ? "سطل بازیافت؛ نامه‌های حذف‌شده و قابل‌بازیابی" : showClosedArchive ? "بایگانی مکاتبات نهایی؛ فقط مشاهده و چاپ" : "مدیریت نامه‌های ورودی و خروجی با سربرگ سازمان"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isManager && <button type="button" className="btn btn-secondary" onClick={() => { setManagerInboxOnly(false); setSearch(''); setStatusFilter('all'); setShowClosedArchive(false); setShowArchived(value => !value); }}>{showArchived ? "بازگشت به نامه‌های فعال" : "سطل بازیافت"}</button>}
          {profile.role !== 'driver' && !showArchived && <button type="button" className="btn btn-secondary" onClick={() => { setManagerInboxOnly(false); setSearch(''); setStatusFilter('all'); setShowClosedArchive(value => !value); }}>{showClosedArchive ? "بازگشت به مکاتبات فعال" : "بایگانی مکاتبات"}</button>}
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            <RefreshCw size={16} />
            به‌روزرسانی
          </button>
          {!isLegalOnly && !showArchived && !showClosedArchive && <button type="button" className="btn" onClick={() => setEditor(null)}>
            <Plus size={16} />
            نامه جدید
          </button>}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="panel">
          <p className="text-xs text-ink-600">{showArchived ? 'نامه‌های حذف‌شده' : showClosedArchive ? 'مکاتبات بایگانی‌شده' : 'کل مکاتبات فعال'}</p>
          <p className="mt-1 text-2xl font-bold">{letters === null ? '—' : countableLetters.length}</p>
        </div>
        <div className="panel">
          <p className="text-xs text-ink-600">{showArchived ? 'وارده حذف‌شده' : showClosedArchive ? 'وارده نهایی' : 'نامه‌های وارده'}</p>
          <p className="mt-1 text-2xl font-bold">{countableLetters.filter(l => l.direction === 'incoming').length}</p>
        </div>
        <div className="panel">
          <p className="text-xs text-ink-600">{showArchived ? 'خروجی حذف‌شده' : showClosedArchive ? 'مجموع نهایی' : 'در جریان اقدام'}</p>
          <p className="mt-1 text-2xl font-bold">{showClosedArchive ? (letters ?? []).filter(isInFinalArchive).length : pendingCount}</p>
        </div>
      </div>

      {['manager', 'admin'].includes(profile.role) && (
        <button type="button" className={`btn-tiny ${managerInboxOnly ? 'bg-brand-600 text-white' : ''}`} aria-pressed={managerInboxOnly} onClick={() => { setManagerInboxOnly(value => !value); setShowClosedArchive(false); setShowArchived(false); setFilter('all'); setStatusFilter('all'); }}>
          {profile.role === 'admin' ? 'کارتابل مدیرکل سامانه' : 'کارتابل امضای مدیر'} ({managerSignaturePendingCount})
        </button>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-ink-600" htmlFor="secretariat-paper-size">اندازه چاپ:</label>
        <select id="secretariat-paper-size" value={paperSize} onChange={event => setPaperSize(event.target.value as 'A4' | 'A5')} className="field-input w-auto">
          <option value="A4">A4</option>
          <option value="A5">A5</option>
        </select>
        {(['all', 'incoming', 'outgoing'] as const).map(f => (
          <button
            key={f}
            type="button"
            className={`btn-tiny ${filter === f ? 'bg-brand-600 text-white' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? 'همه' : f === 'incoming' ? 'ورودی' : 'خروجی'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
        <label className="relative block">
          <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500" />
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="جست‌وجو در شماره، موضوع، فرستنده، گیرنده و متن نامه"
            className="field-input pr-9"
            aria-label="جست‌وجوی مکاتبات"
          />
        </label>
        <select
          value={statusFilter}
          onChange={event => setStatusFilter(event.target.value)}
          className="field-input"
          aria-label="فیلتر وضعیت نامه"
        >
          <option value="all">همه وضعیت‌ها</option>
          {statusOptions.map(status => <option key={status} value={status}>{status}</option>)}
        </select>
      </div>

      {letters === null && !loadError && <p className="py-16 text-center text-ink-600">در حال بارگذاری…</p>}

      {loadError && (
        <div className="panel text-center">
          <p className="mb-4 text-error-500">{loadError}</p>
          <button type="button" className="btn" onClick={() => void load()}>
            تلاش دوباره
          </button>
        </div>
      )}

      {letters && visible.length === 0 && <p className="py-16 text-center text-ink-600">{showClosedArchive ? 'در بایگانی مکاتبات نهایی، نامه‌ای با این فیلتر پیدا نشد.' : 'برای این فیلتر یا عبارت جست‌وجو، نامه‌ای پیدا نشد.'}</p>}

      {letters && visible.length > 0 && (
        <div className="flex flex-col gap-4">
          {visible.map(letter => {
            const letterReferrals = referrals.get(letter.id) ?? [];
            return (
              <article key={letter.id} className="panel flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs ${letter.direction === 'incoming' ? 'bg-blue-50 text-blue-600' : 'bg-brand-50 text-brand-700'}`}>
                        {letter.direction === 'incoming' ? 'ورودی' : 'خروجی'}
                      </span>
                      <span className="text-xs text-ink-600">شماره {letter.letter_no}</span>
                      {letter.driver_id && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">نامه اختصاصی راننده</span>}
                    </div>
                    <h3 className="mt-1.5 font-bold">{letter.subject || 'بدون موضوع'}</h3>
                    <p className="mt-1 text-sm text-ink-600">
                      {letterDateText(letter)}
                      {letter.correspondent ? ` · ${letter.correspondent}` : ''}
                    </p>
                  </div>
                  <span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{letter.status}</span>
                </div>

                <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-ink-100 px-2.5 py-1">فوریت: {PRIORITY_LABELS[letter.priority ?? 'normal'] ?? 'عادی'}</span>{letter.response_due_at && <span className="rounded-full bg-gold-50 px-2.5 py-1 text-gold-700">مهلت پاسخ: {formatTehranDateTime(letter.response_due_at)}</span>}</div>
                {(letter.expert_reviewed_at || letter.manager_signed_at || letter.manager_order_note || letter.sent_at || letter.delivery_receipt_path) && (
                  <div className="rounded-lg border border-ink-100 p-3 text-xs text-ink-600 flex flex-col gap-1">
                    {letter.expert_reviewed_at && <p>کارشناس بررسی‌کننده: {staff.find(member => member.user_id === letter.expert_reviewed_by)?.full_name ?? 'حساب کاربری ثبت‌شده'} · {new Date(letter.expert_reviewed_at).toLocaleString('fa-IR')}</p>}
                    {letter.manager_signed_at && <p>مدیر تأییدکننده: {staff.find(member => member.user_id === letter.manager_signed_by)?.full_name ?? 'حساب کاربری ثبت‌شده'} · {new Date(letter.manager_signed_at).toLocaleString('fa-IR')}</p>}
                    {letter.manager_order_note && <p>دستور مدیر: {letter.manager_order_note}</p>}
                    {letter.sent_at && <p>تاریخ ارسال: {new Date(letter.sent_at).toLocaleString('fa-IR')} {letter.sent_method ? `· ${letter.sent_method}` : ''}</p>}
                    {letter.delivery_receipt_path && <p>مسیر رسید تحویل: {letter.delivery_receipt_path}</p>}
                  </div>
                )}

                {!isLegalOnly && !showArchived && !showClosedArchive && <OutgoingLetterWorkflowActions letter={letter} profile={profile} managerUserId={staff.find(member => member.role === 'manager' && Boolean(member.signature_data_url))?.user_id ?? null} onSaved={() => void load()} onNotify={onNotify} />}

                {(workflowEvents.get(letter.id) ?? []).length > 0 && (
                  <details className="border-t border-ink-100 pt-2">
                    <summary className="cursor-pointer text-xs font-bold text-ink-600">مشاهده گردش کامل دبیرخانه ({(workflowEvents.get(letter.id) ?? []).length} رویداد)</summary>
                    {profile.role === 'admin' && ((workflowEvents.get(letter.id) ?? []).length > 0 || letterReferrals.length > 0) && (
                      <button type="button" className="btn-tiny btn-tiny-danger mt-2" disabled={busyId === letter.id} onClick={() => void clearLetterHistory(letter)}>
                        <Trash2 size={13} /> {busyId === letter.id ? 'در حال حذف…' : 'پاک‌کردن گردش و ارجاع‌های نامه'}
                      </button>
                    )}
                    <ol className="mt-3 flex flex-col gap-2 border-r-2 border-ink-100 pr-3">
                      {(workflowEvents.get(letter.id) ?? []).map(event => (
                        <li key={event.id} className="text-xs">
                          <p className="font-medium">{EVENT_LABELS[event.event_type] ?? event.event_type}</p>
                          <p className="mt-0.5 text-ink-500">{formatTehranDateTime(event.created_at)}{event.actor ? ` · ${Array.isArray(event.actor) ? event.actor[0]?.full_name ?? 'کاربر ثبت‌شده' : event.actor.full_name ?? 'کاربر ثبت‌شده'}` : ''}</p>
                          {typeof event.details.from === 'string' || typeof event.details.to === 'string' ? (
                            <p className="mt-0.5 text-ink-600">از «{workflowValue(event.details.from)}» به «{workflowValue(event.details.to)}»</p>
                          ) : null}
                          {typeof event.details.status === 'string' && <p className="mt-0.5 text-ink-600">وضعیت هنگام ثبت: {event.details.status}</p>}
                          {typeof event.details.priority === 'string' && <p className="mt-0.5 text-ink-600">فوریت هنگام ثبت: {workflowValue(event.details.priority)}</p>}
                          {typeof event.details.note === 'string' && <p className="mt-0.5 text-ink-600">{event.details.note}</p>}
                          {Array.isArray(event.details.changed_fields) && <p className="mt-0.5 text-ink-600">فیلدهای تغییرکرده: {event.details.changed_fields.map(field => FIELD_LABELS[String(field)] ?? String(field)).join('، ')}</p>}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                {letterReferrals.length > 0 && (
                  <div className="flex flex-col gap-1.5 border-t border-ink-100 pt-2">
                    <p className="text-xs font-bold text-ink-600">ارجاع‌ها:</p>
                    {letterReferrals.map(ref => {
                      const name = Array.isArray(ref.reviewer) ? ref.reviewer[0]?.full_name : ref.reviewer?.full_name;
                      return (
                        <div key={ref.id} className="flex items-center justify-between gap-2 text-xs">
                          <span>
                            <span className="font-medium">{name ?? 'کارشناس'}</span>
                            {' — '}
                            {ACTION_LABELS[ref.action] ?? ref.action}
                            {ref.note ? ` · ${ref.note}` : ''}{ref.due_at ? ` · سررسید: ${formatTehranDateTime(ref.due_at)}` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className={ref.status === 'done' ? 'text-brand-600' : 'text-gold-700'}>
                              {ref.status === 'done' ? 'انجام شد' : 'در انتظار'}
                            </span>
                            {!isLegalOnly && !showArchived && !showClosedArchive && ref.status === 'pending' && (ref.action !== 'signature' || letter.direction === 'incoming') && ref.referred_to === profile.user_id && (
                              <button type="button" className="btn-tiny" disabled={busyId === ref.id} onClick={() => void completeReferral(ref, letter.direction)}>
                                ثبت انجام
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-tiny" onClick={() => setViewingLetter(letter)}>
                    <Eye size={13} />
                    مشاهده نامه
                  </button>
                  {canManagePrintLayout && !showArchived && (
                    <button type="button" className="btn-tiny" onClick={() => { setEditorPrintLayoutOnly(true); setEditor(letter); }}>
                      <Pencil size={13} />
                      تنظیم چاپ همین نامه
                    </button>
                  )}
                  {!isLegalOnly && !showArchived && !showClosedArchive && !(letter.direction === 'outgoing' && ['امضا شده', 'صادر شده', 'در انتظار پاسخ', 'مختومه'].includes(letter.status)) && <button type="button" className="btn-tiny" onClick={() => { setEditorPrintLayoutOnly(false); setEditor(letter); }}>
                    <Pencil size={13} />
                    ویرایش
                  </button>}
                  <button
                    type="button"
                    className="btn-tiny"
                    onClick={() =>
                      printLetter({
                        letterNo: letter.letter_no,
                        date: letter.letter_date ?? letter.created_at,
                        subject: letter.subject,
                        body: letter.body,
                        correspondent: letter.correspondent ?? undefined,
                        attachment: letter.attachment_path,
                        direction: letter.direction,
                        includeLetterhead: true,
                        paperSize,
                        managerApproved: Boolean(letter.manager_signed_at),
                        managerName: staff.find(member => member.user_id === letter.manager_signed_by)?.full_name ?? 'اسحاق قربانی',
                        managerSignature: staff.find(member => member.user_id === letter.manager_signed_by)?.signature_data_url ?? null,
                        printLayout: letter.print_layout,
                      })
                    }
                  >
                    <Printer size={13} />
                    چاپ با سربرگ
                  </button>
                  <button
                    type="button"
                    className="btn-tiny"
                    onClick={() =>
                      printLetter({
                        letterNo: letter.letter_no,
                        date: letter.letter_date ?? letter.created_at,
                        subject: letter.subject,
                        body: letter.body,
                        correspondent: letter.correspondent ?? undefined,
                        attachment: letter.attachment_path,
                        direction: letter.direction,
                        includeLetterhead: false,
                        paperSize,
                        managerApproved: Boolean(letter.manager_signed_at),
                        managerName: staff.find(member => member.user_id === letter.manager_signed_by)?.full_name ?? 'اسحاق قربانی',
                        managerSignature: staff.find(member => member.user_id === letter.manager_signed_by)?.signature_data_url ?? null,
                        printLayout: letter.print_layout,
                      })
                    }
                  >
                    <Printer size={13} />
                    بدون سربرگ
                  </button>
                  {!isLegalOnly && !showArchived && !showClosedArchive && !(letter.direction === 'outgoing' && ['امضا شده', 'مختومه'].includes(letter.status)) && (
                    <button type="button" className="btn-tiny" onClick={() => setReferralLetter(letter)}>
                      <ArrowRightLeft size={13} />
                      ارجاع
                    </button>
                  )}
                  {showArchived && isManager && (
                    <button type="button" className="btn-tiny" disabled={busyId === letter.id} onClick={() => void restore(letter)}>
                      <RotateCcw size={13} />
                      بازیابی نامه
                    </button>
                  )}
                  {showArchived && isSystemAdmin && (
                    <button type="button" className="btn-tiny btn-tiny-danger" disabled={busyId === letter.id} onClick={() => void permanentlyDelete(letter)}>
                      <Trash2 size={13} />
                      حذف دائمی
                    </button>
                  )}
                  {!showArchived && isSystemAdmin && (
                    <button type="button" className="btn-tiny btn-tiny-danger" disabled={busyId === letter.id} onClick={() => void remove(letter)}>
                      <Trash2 size={13} />
                      انتقال نامه به سطل بازیافت
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {viewingLetter && (
        <LetterPreviewModal
          letter={viewingLetter}
          paperSize={paperSize}
          managerName={viewingLetter.manager_signed_by ? staff.find(member => member.user_id === viewingLetter.manager_signed_by)?.full_name ?? 'مدیر سازمان' : undefined}
          managerSignature={viewingLetter.manager_signed_by ? staff.find(member => member.user_id === viewingLetter.manager_signed_by)?.signature_data_url ?? null : null}
          onClose={() => setViewingLetter(null)}
        />
      )}

      {editor !== undefined && (
        <LetterFormModal
          letter={editor}
          profile={profile}
          printLayoutOnly={editorPrintLayoutOnly}
          managerName={editor?.manager_signed_by ? staff.find(member => member.user_id === editor.manager_signed_by)?.full_name ?? 'اسحاق قربانی' : undefined}
          managerSignature={editor?.manager_signed_by ? staff.find(member => member.user_id === editor.manager_signed_by)?.signature_data_url ?? null : null}
          onNotify={onNotify}
          onClose={() => { setEditor(undefined); setEditorPrintLayoutOnly(false); }}
          onSaved={() => {
            setEditor(undefined);
            setEditorPrintLayoutOnly(false);
            void load();
          }}
        />
      )}

      {referralLetter && (
        <ReferralModal
          letter={referralLetter}
          staff={staff}
          currentUserId={profile.user_id}
          isSecretariatExpert={profile.is_secretariat_expert}
          onNotify={onNotify}
          onClose={() => setReferralLetter(null)}
          onSaved={() => {
            setReferralLetter(null);
            void load();
          }}
        />
      )}
    </section>
  );
}
