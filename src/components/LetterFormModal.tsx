import { useEffect, useState, type FormEvent } from 'react';
import { BookmarkPlus, Printer, Save, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPersianDate, todayIso } from '@/lib/format';
import { printLetter } from '@/lib/letterhead';
import { type LetterPrintLayout, type LetterPrintLayoutConfig, type LetterPrintProfileKey } from '@/lib/letterPage';
import LetterAttachments, { uploadLetterAttachments } from '@/components/LetterAttachments';
import JalaliDateInput from '@/components/JalaliDateInput';
import type { Profile } from '@/lib/staff';

export type LetterPriority = 'normal' | 'urgent' | 'immediate';

export const LETTER_PRIORITY_LABELS: Record<LetterPriority, string> = {
  normal: 'عادی',
  urgent: 'فوری',
  immediate: 'آنی',
};

export type LetterRecord = {
  id: string;
  letter_no: number;
  direction: 'incoming' | 'outgoing';
  subject: string;
  body: string;
  correspondent: string | null;
  letter_date: string | null;
  attachment_path: string | null;
  status: string;
  priority?: LetterPriority;
  response_due_at?: string | null;
  expert_reviewed_by?: string | null;
  expert_reviewed_at?: string | null;
  manager_signed_by?: string | null;
  manager_signed_at?: string | null;
  manager_order_note?: string | null;
  sent_at?: string | null;
  sent_method?: string | null;
  delivery_receipt_path?: string | null;
  driver_id?: string | null;
  created_at: string;
  print_layout?: LetterPrintLayoutConfig;
};

type Props = {
  letter: LetterRecord | null;
  onSaved: () => void;
  onClose: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  managerName?: string;
  managerSignature?: string | null;
  profile: Profile;
  printLayoutOnly?: boolean;
};

const GENERIC_ERROR = 'ذخیره نامه انجام نشد. لطفاً دوباره تلاش کنید.';

type MinuteTemplate = { id: string; title: string; body: string; direction: 'incoming' | 'outgoing' | 'both' };

export default function LetterFormModal({ letter, onSaved, onClose, onNotify, managerName = 'اسحاق قربانی', managerSignature, profile, printLayoutOnly = false }: Props) {
  const isEdit = !!letter;
  const [direction, setDirection] = useState<'incoming' | 'outgoing'>(letter?.direction ?? 'outgoing');
  const [subject, setSubject] = useState(letter?.subject ?? '');
  const [body, setBody] = useState(letter?.body ?? '');
  const [correspondent, setCorrespondent] = useState(letter?.correspondent ?? '');
  const [recipientType, setRecipientType] = useState<'external' | 'driver'>(letter?.driver_id ? 'driver' : 'external');
  const [selectedDriverId, setSelectedDriverId] = useState(letter?.driver_id ?? '');
  const [drivers, setDrivers] = useState<{ id: string; name: string; status: string | null }[]>([]);
  const [driverSearch, setDriverSearch] = useState('');
  const [letterDate, setLetterDate] = useState(letter?.letter_date ?? todayIso());
  const [letterNo, setLetterNo] = useState(letter ? String(letter.letter_no) : '');
  const [attachment, setAttachment] = useState(letter?.attachment_path ?? '');
  const [savedLetterId, setSavedLetterId] = useState<string | null>(letter?.id ?? null);
  const [pendingAttachments, setPendingAttachments] = useState<File[]>([]);
  const [attachmentType, setAttachmentType] = useState('attachment');
  const [priority, setPriority] = useState<LetterPriority>(letter?.priority ?? 'normal');
  const [priorityDays, setPriorityDays] = useState<Record<LetterPriority, number>>({ normal: 5, urgent: 2, immediate: 1 });
  const isLocked = printLayoutOnly || Boolean(letter?.direction === 'outgoing' && (letter.manager_signed_at || ['امضا شده', 'صادر شده', 'در انتظار پاسخ', 'مختومه'].includes(letter.status)));
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [printLayout, setPrintLayout] = useState<LetterPrintLayoutConfig>(letter?.print_layout ?? { profiles: {} });
  const [activePrintProfile, setActivePrintProfile] = useState<LetterPrintProfileKey>('a4_letterhead');
  const canManagePrintLayout = profile.role === 'admin' || profile.role === 'manager' || (profile.role === 'expert' && profile.is_active && profile.approval_status === 'approved' && profile.is_secretariat_expert === true);
  const activeProfileLayout: LetterPrintLayout = 'profiles' in printLayout ? (printLayout.profiles[activePrintProfile] ?? {}) : printLayout;
  const [showPrintLayout, setShowPrintLayout] = useState(false);
  const [savingPrintLayout, setSavingPrintLayout] = useState(false);
  const [printOffsetDrafts, setPrintOffsetDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [minuteTemplates, setMinuteTemplates] = useState<MinuteTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const availableTemplates = minuteTemplates.filter(item => item.direction === 'both' || item.direction === direction);

  useEffect(() => {
    if (letter) {
      setDirection(letter.direction);
      setSubject(letter.subject);
      setBody(letter.body);
      setCorrespondent(letter.correspondent ?? '');
      setRecipientType(letter.driver_id ? 'driver' : 'external');
      setSelectedDriverId(letter.driver_id ?? '');
      setLetterDate(letter.letter_date ?? todayIso());
      setLetterNo(String(letter.letter_no));
      setAttachment(letter.attachment_path ?? '');
      setSavedLetterId(letter.id);
      setPendingAttachments([]);
      setAttachmentType('attachment');
      setPriority(letter.priority ?? 'normal');
      setPrintLayout(letter.print_layout ?? { profiles: {} });
      setActivePrintProfile('a4_letterhead');
      setShowPrintLayout(false);
    }
  }, [letter]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.from('drivers').select('id, name, status').order('name', { ascending: true });
      if (active && data) setDrivers(data as { id: string; name: string; status: string | null }[]);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error: templateError } = await supabase
        .from('letter_minute_templates')
        .select('id, title, body, direction')
        .order('title', { ascending: true });
      if (!active || templateError || !data) return;
      setMinuteTemplates(data as MinuteTemplate[]);
    })();
    return () => { active = false; };
  }, []);

  async function saveMinuteTemplate() {
    if (!body.trim()) {
      setError('ابتدا متن مینوت را وارد کنید.');
      return;
    }
    const title = window.prompt('برای این مینوت یک عنوان مشخص وارد کنید:')?.trim();
    if (!title) return;
    if (title.length < 2 || title.length > 120) {
      setError('عنوان مینوت باید بین ۲ تا ۱۲۰ نویسه باشد.');
      return;
    }
    setError(null);
    const { data, error: saveError } = await supabase
      .from('letter_minute_templates')
      .insert({ title, body: body.trim(), direction })
      .select('id, title, body, direction')
      .single();
    if (saveError || !data) {
      setError('ذخیره مینوت آماده انجام نشد. دسترسی دبیرخانه را بررسی کنید.');
      return;
    }
    const saved = data as MinuteTemplate;
    setMinuteTemplates(current => [...current, saved].sort((a, b) => a.title.localeCompare(b.title, 'fa')));
    setSelectedTemplateId(saved.id);
    onNotify('مینوت آماده برای نامه‌های بعدی ذخیره شد.');
  }

  async function updateMinuteTemplate() {
    const selected = minuteTemplates.find(item => item.id === selectedTemplateId);
    if (!selected || !body.trim()) return;
    if (!window.confirm('متن الگوی انتخاب‌شده با متن فعلی جایگزین شود؟')) return;
    const { data, error: updateError } = await supabase
      .from('letter_minute_templates')
      .update({ body: body.trim(), direction, updated_at: new Date().toISOString() })
      .eq('id', selected.id)
      .select('id, title, body, direction')
      .single();
    if (updateError || !data) {
      setError('به‌روزرسانی مینوت انجام نشد. فقط سازنده الگو یا مدیر می‌تواند آن را ویرایش کند.');
      return;
    }
    setMinuteTemplates(current => current.map(item => item.id === selected.id ? data as MinuteTemplate : item));
    onNotify('مینوت آماده به‌روزرسانی شد.');
  }

  async function deleteMinuteTemplate() {
    const selected = minuteTemplates.find(item => item.id === selectedTemplateId);
    if (!selected || !window.confirm(`مینوت «${selected.title}» حذف شود؟`)) return;
    const { error: deleteError } = await supabase.from('letter_minute_templates').delete().eq('id', selected.id);
    if (deleteError) {
      setError('حذف مینوت انجام نشد. فقط سازنده الگو یا مدیر می‌تواند آن را حذف کند.');
      return;
    }
    setMinuteTemplates(current => current.filter(item => item.id !== selected.id));
    setSelectedTemplateId('');
    onNotify('مینوت آماده حذف شد.');
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error: settingsError } = await supabase
        .from('letter_priority_settings')
        .select('priority, working_days');
      if (!active || settingsError || !data) return;
      setPriorityDays(current => {
        const next = { ...current };
        for (const row of data as { priority: LetterPriority; working_days: number }[]) {
          if (row.priority in next && Number.isInteger(row.working_days) && row.working_days >= 1 && row.working_days <= 30) {
            next[row.priority] = row.working_days;
          }
        }
        return next;
      });
    })();
    return () => { active = false; };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subject.trim()) {
      setError('موضوع نامه را وارد کنید.');
      return;
    }
    if (direction === 'outgoing' && recipientType === 'driver' && !selectedDriverId) {
      setError('برای نامه اختصاصی، راننده گیرنده را انتخاب کنید.');
      return;
    }
    const trimmedNo = letterNo.trim();
    const normalizedNo = trimmedNo
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
    const shouldSaveNumber = direction === 'incoming' || (isEdit && direction === 'outgoing');
    const numberValue = shouldSaveNumber && trimmedNo !== '' ? Number(normalizedNo) : null;
    if (shouldSaveNumber && numberValue !== null && (!Number.isInteger(numberValue) || numberValue <= 0)) {
      setError('شماره نامه باید عدد صحیح مثبت باشد.');
      return;
    }
    if (shouldSaveNumber && numberValue === null) {
      setError('شماره نامه را وارد کنید.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      ...(numberValue !== null ? { letter_no: numberValue } : {}),
      direction,
      subject: subject.trim(),
      body: body.trim(),
      correspondent: correspondent.trim() || null,
      letter_date: letterDate || null,
      attachment_path: attachment.trim() || null,
      priority,
      driver_id: direction === 'outgoing' && recipientType === 'driver' ? selectedDriverId : null,
    };
    let saveError: { code?: string } | null = null;
    let targetLetterId = savedLetterId;
    if (targetLetterId) {
      const result = await supabase.from('letters').update(payload).eq('id', targetLetterId);
      saveError = result.error;
    } else {
      const result = await supabase.from('letters').insert(payload).select('id').single();
      saveError = result.error;
      targetLetterId = result.data?.id ?? null;
      if (targetLetterId) setSavedLetterId(targetLetterId);
    }
    if (saveError || !targetLetterId) {
      setError(saveError?.code === '23505' ? 'این شماره نامه قبلاً ثبت شده است.' : GENERIC_ERROR);
      setBusy(false);
      return;
    }

    if (pendingAttachments.length > 0) {
      const uploadResult = await uploadLetterAttachments(targetLetterId, pendingAttachments, attachmentType);
      setPendingAttachments(uploadResult.failedFiles);
      if (uploadResult.errors.length > 0) {
        setError(`نامه ذخیره شد؛ اما بارگذاری برخی پیوست‌ها ناموفق بود: ${uploadResult.errors.join(' ')}`);
        setBusy(false);
        return;
      }
    }
    onNotify(isEdit ? 'نامه ویرایش شد' : 'نامه ثبت شد');
    onSaved();
  }

  async function savePrintLayout() {
    if (!letter?.id || savingPrintLayout) return;
    setSavingPrintLayout(true);
    let timeoutId: ReturnType<typeof window.setTimeout> | undefined;
    try {
      const layoutToSave: LetterPrintLayoutConfig = 'profiles' in printLayout
        ? printLayout
        : { profiles: { a4_letterhead: printLayout, a4_plain: printLayout, a5_letterhead: printLayout, a5_plain: printLayout } };
      const saveLayoutRpc = supabase.rpc as unknown as (
        name: string,
        args: { p_letter_id: string; p_layout: LetterPrintLayoutConfig },
      ) => Promise<{ error: { message: string } | null }>;
      const request = saveLayoutRpc('save_letter_print_layout', {
        p_letter_id: letter.id,
        p_layout: layoutToSave,
      });
      const timeout = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => reject(new Error('مهلت پاسخ سرور تمام شد. اتصال را بررسی کنید و سپس وضعیت ذخیره را دوباره بررسی کنید.')), 20000);
      });
      const { error: layoutError } = await Promise.race([request, timeout]);
      if (layoutError) {
        onNotify(layoutError.message || 'ذخیره تنظیمات چاپ انجام نشد؛ سطح دسترسی را بررسی کنید.', 'error');
        return;
      }
      onNotify('تنظیمات چاپ فقط برای همین نامه ذخیره شد.');
      onSaved();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'خطای نامشخص هنگام ذخیره تنظیمات چاپ';
      onNotify(`ذخیره تنظیمات چاپ ناموفق بود: ${message}`, 'error');
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      setSavingPrintLayout(false);
    }
  }

  function normalizePrintNumber(value: string): string {
    return value
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[٫،]/g, '.')
      .replace(/,/g, '.')
      .replace(/[−–—﹣－]/g, '-')
      .trim();
  }

  function togglePrintOffsetSign(key: keyof LetterPrintLayout, axis: 'x' | 'y') {
    const profiles = 'profiles' in printLayout ? printLayout.profiles : {
      a4_letterhead: printLayout, a4_plain: printLayout, a5_letterhead: printLayout, a5_plain: printLayout,
    };
    const current = profiles[activePrintProfile]?.[key]?.[axis] ?? 0;
    const next = current === 0 ? -1 : -current;
    changePrintOffset(key, axis, String(next));
    setPrintOffsetDrafts(drafts => ({ ...drafts, [activePrintProfile + ':' + key + ':' + axis]: String(next) }));
  }

  function changePrintOffset(key: keyof LetterPrintLayout, axis: 'x' | 'y', value: string) {
    const normalized = normalizePrintNumber(value);
    const parsed = normalized === '' ? 0 : Number(normalized);
    if (!Number.isFinite(parsed)) return;
    setPrintLayout(current => {
      const profiles = 'profiles' in current
        ? { ...current.profiles }
        : { a4_letterhead: current, a4_plain: current, a5_letterhead: current, a5_plain: current };
      const currentProfile = profiles[activePrintProfile] ?? {};
      profiles[activePrintProfile] = {
        ...currentProfile,
        [key]: { ...(currentProfile[key] ?? {}), [axis]: Math.max(-30, Math.min(30, parsed)) },
      };
      return { profiles };
    });
  }

  function handlePrint(includeLetterhead: boolean) {
    if (!letter) return;
    printLetter({
      letterNo: letter.letter_no,
      date: letter.letter_date ?? todayIso(),
      subject: letter.subject,
      body: letter.body,
      correspondent: letter.correspondent ?? undefined,
      attachment: letter.attachment_path,
      direction: letter.direction,
      includeLetterhead,
      paperSize,
      managerApproved: Boolean(letter.manager_signed_at),
      managerName: managerName ?? 'مدیر سازمان',
      managerSignature: managerSignature ?? null,
      printLayout,
    });
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-[18px]" onClick={() => !busy && onClose()}>
      <div className="panel w-full max-w-[640px] max-h-[90vh] animate-pop-in overflow-y-auto" onClick={event => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">{isEdit ? 'ویرایش نامه' : 'نامه جدید'}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} aria-label="بستن">
            <X size={16} />
          </button>
        </div>

        {isLocked && !printLayoutOnly && <p className="mb-3 rounded-lg bg-gold-50 p-3 text-xs leading-6 text-gold-800">این نامه پس از تأیید مدیر قفل شده است؛ برای اصلاح، باید نسخه اصلاحی یا نامه پیرو ثبت شود.</p>}
        <form onSubmit={handleSubmit} className="flex flex-col gap-[13px]">
          <fieldset disabled={printLayoutOnly} className="flex flex-col gap-[13px] border-0 p-0 m-0 min-w-0">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-[7px]">
              <label htmlFor="letter-number" className="text-xs text-ink-600">{direction === 'outgoing' ? (isEdit ? 'شماره نامه خروجی (قابل ویرایش)' : 'شماره نامه خروجی (تخصیص خودکار)') : 'شماره نامه وارده'}</label>
              <input id="letter-number" type="text" inputMode="numeric" disabled={isLocked || (direction === 'outgoing' && !isEdit)} value={letterNo} onChange={e => setLetterNo(e.target.value)} placeholder={direction === 'outgoing' ? (isEdit ? 'شماره جدید را وارد کنید' : 'پس از ثبت، خودکار تعیین می‌شود') : 'شماره درج‌شده روی نامه'} className="field-input" />
            </div>
            <div className="flex flex-col gap-[7px]">
              <label htmlFor="letter-attachment" className="text-xs text-ink-600">شرح پیوست (اختیاری)</label>
              <input id="letter-attachment" type="text" disabled={isLocked} value={attachment} onChange={e => setAttachment(e.target.value)} className="field-input" />
            </div>
          </div>

          <LetterAttachments
            letterId={savedLetterId}
            queuedFiles={pendingAttachments}
            onQueuedFilesChange={setPendingAttachments}
            canUpload={!isLocked}
            documentType={attachmentType}
            onDocumentTypeChange={setAttachmentType}
          />

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="letter-direction" className="text-xs text-ink-600">نوع نامه</label>
            <select id="letter-direction" disabled={isEdit} value={direction} onChange={e => setDirection(e.target.value as 'incoming' | 'outgoing')} className="field-input">
              <option value="outgoing">نامه خروجی</option>
              <option value="incoming">نامه ورودی</option>
            </select>
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="letter-priority" className="text-xs text-ink-600">درجه فوریت و مهلت اقدام</label>
            <select id="letter-priority" disabled={isLocked} value={priority} onChange={e => setPriority(e.target.value as LetterPriority)} className="field-input">
              <option value="normal">{`عادی — ${priorityDays.normal} روز کاری`}</option>
              <option value="urgent">{`فوری — ${priorityDays.urgent} روز کاری`}</option>
              <option value="immediate">{`آنی — ${priorityDays.immediate} روز کاری`}</option>
            </select>
            <p className="text-[11px] text-ink-500">مهلت از زمان ارجاع به کارشناس محاسبه می‌شود؛ پنجشنبه، جمعه و تعطیلات ثبت‌شده در تقویم سازمان از روزهای کاری محاسبه نمی‌شوند.</p>
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="letter-paper-size" className="text-xs text-ink-600">اندازه کاغذ چاپ</label>
            <select id="letter-paper-size" value={paperSize} onChange={e => {
              const nextSize = e.target.value as 'A4' | 'A5';
              setPaperSize(nextSize);
              setActivePrintProfile(current => `${nextSize.toLowerCase()}_${current.endsWith('_plain') ? 'plain' : 'letterhead'}` as LetterPrintProfileKey);
            }} className="field-input">
              <option value="A4">A4 — ۲۱۰ × ۲۹۷ میلی‌متر</option>
              <option value="A5">A5 — ۱۴۸ × ۲۱۰ میلی‌متر</option>
            </select>
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="letter-subject" className="text-xs text-ink-600">موضوع</label>
            <input id="letter-subject" type="text" required disabled={isLocked} value={subject} onChange={e => setSubject(e.target.value)} className="field-input" />
          </div>

          {direction === 'outgoing' && (
            <div className="flex flex-col gap-[7px] rounded-xl border border-brand-100 bg-brand-50/50 p-3">
              <label htmlFor="letter-recipient-type" className="text-xs font-semibold text-ink-700">نوع مخاطب نامه</label>
              <select id="letter-recipient-type" disabled={isLocked} value={recipientType} onChange={event => {
                const next = event.target.value as 'external' | 'driver';
                setRecipientType(next);
                if (next === 'external') { setSelectedDriverId(''); }
                else { setCorrespondent(drivers.find(item => item.id === selectedDriverId)?.name ?? ''); }
              }} className="field-input">
                <option value="external">مخاطب خارج از فهرست رانندگان</option>
                <option value="driver">نامه اختصاصی برای یک راننده</option>
              </select>
              {recipientType === 'driver' ? (
                <>
                  <label htmlFor="letter-driver-search" className="text-xs text-ink-600">جست‌وجوی راننده گیرنده</label>
                  <input id="letter-driver-search" type="search" disabled={isLocked} value={driverSearch} onChange={event => setDriverSearch(event.target.value)} placeholder="نام راننده را وارد کنید…" className="field-input"/>
                  <label htmlFor="letter-driver-recipient" className="text-xs text-ink-600">انتخاب راننده گیرنده</label>
                  <select id="letter-driver-recipient" required disabled={isLocked} value={selectedDriverId} onChange={event => {
                    const id = event.target.value;
                    setSelectedDriverId(id);
                    setCorrespondent(drivers.find(item => item.id === id)?.name ?? '');
                  }} className="field-input">
                    <option value="">انتخاب راننده…</option>
                    {drivers.filter(item => (!item.status || !['غیرفعال', 'فروخته‌شده', 'بازنشسته', 'قطع فعالیت'].includes(item.status)) && item.name.toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa'))).map(item => (
                      <option key={item.id} value={item.id}>{item.name}{item.status ? ` — ${item.status}` : ''}</option>
                    ))}
                  </select>
                  <p className="text-[11px] leading-5 text-ink-500">این نامه پس از تأیید و ثبت صدور، فقط در کارتابل نامه‌های دریافتی همین راننده نمایش داده می‌شود.</p>
                </>
              ) : (
                <div className="flex flex-col gap-[7px]">
                  <label htmlFor="letter-correspondent" className="text-xs text-ink-600">گیرنده</label>
                  <input id="letter-correspondent" type="text" disabled={isLocked} value={correspondent} onChange={e => setCorrespondent(e.target.value)} className="field-input" />
                </div>
              )}
            </div>
          )}
          {direction === 'incoming' && (
            <div className="flex flex-col gap-[7px]">
              <label htmlFor="letter-correspondent" className="text-xs text-ink-600">فرستنده</label>
              <input id="letter-correspondent" type="text" disabled={isLocked} value={correspondent} onChange={e => setCorrespondent(e.target.value)} className="field-input" />
            </div>
          )}

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="letter-date" className="text-xs text-ink-600">تاریخ نامه</label>
            <div className={isLocked ? "pointer-events-none opacity-60" : ""}><JalaliDateInput id="letter-date" value={letterDate} onChange={setLetterDate} /></div>
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="minute-template" className="text-xs text-ink-600">مینوت‌های آماده برای استفاده در نامه</label>
            <div className="flex flex-wrap gap-2">
              <select
                id="minute-template"
                value={selectedTemplateId}
                disabled={isLocked || availableTemplates.length === 0}
                onChange={event => {
                  const templateId = event.target.value;
                  setSelectedTemplateId(templateId);
                  const template = availableTemplates.find(item => item.id === templateId);
                  if (template) setBody(template.body);
                }}
                className="field-input min-w-0 flex-1"
              >
                <option value="">انتخاب مینوت آماده…</option>
                {availableTemplates.map(template => <option key={template.id} value={template.id}>{template.title}</option>)}
              </select>
              <button type="button" className="btn btn-secondary" disabled={isLocked || !body.trim()} onClick={() => void saveMinuteTemplate()}>
                <BookmarkPlus size={15} /> ذخیره مینوت
              </button>
            </div>
            {selectedTemplateId && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary" disabled={isLocked || !body.trim()} onClick={() => void updateMinuteTemplate()}>به‌روزرسانی الگو با متن فعلی</button>
                <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={() => void deleteMinuteTemplate()}>
                  <Trash2 size={14} /> حذف الگو
                </button>
              </div>
            )}
            <p className="text-[11px] text-ink-500">الگوهای ذخیره‌شده بین کاربران مجاز دبیرخانه مشترک‌اند. انتخاب الگو فقط متن همین نامه را پر می‌کند و متن اصلی الگو را تغییر نمی‌دهد.</p>
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="letter-body" className="text-xs text-ink-600">متن نامه / مینوت</label>
            <textarea id="letter-body" rows={8} disabled={isLocked} value={body} onChange={e => setBody(e.target.value)} className="field-input" />
          </div>

          </fieldset>

          {isEdit && canManagePrintLayout && (
            <section className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink-800">تنظیم اختصاصی چاپ همین نامه</h3>
                  <p className="mt-1 text-[11px] leading-5 text-ink-600">فقط موقعیت شماره، تاریخ، پیوست، طرح بالایی و بلوک متن قابل تغییر است. مهر، امضا، لوگو و ساختار اصلی قفل هستند.</p>
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => setShowPrintLayout(value => !value)}>
                  {showPrintLayout ? 'بستن تنظیمات' : 'ویرایش موقعیت‌ها'}
                </button>
              </div>
              {showPrintLayout && (
                <div className="mt-3 flex flex-col gap-3">
                  <label className="flex flex-col gap-1 text-xs text-ink-600">قالب چاپی که تنظیم می‌کنید
                    <select className="field-input" value={activePrintProfile} onChange={event => {
                      const next = event.target.value as LetterPrintProfileKey;
                      setActivePrintProfile(next);
                      setPaperSize(next.startsWith('a5_') ? 'A5' : 'A4');
                    }}>
                      <option value="a4_letterhead">A4 با سربرگ</option>
                      <option value="a4_plain">A4 بدون سربرگ</option>
                      <option value="a5_letterhead">A5 با سربرگ</option>
                      <option value="a5_plain">A5 بدون سربرگ</option>
                    </select>
                  </label>
                  {([
                    ['number', 'شماره نامه'],
                    ['date', 'تاریخ'],
                    ['attachment', 'پیوست'],
                    ['motto', 'طرح بالای کادر'],
                    ['content', 'بلوک متن نامه'],
                  ] as const).map(([key, label]) => (
                    <div key={key} className="grid grid-cols-[1fr_92px_92px] items-center gap-2">
                      <span className="text-xs font-medium text-ink-700">{label}</span>
                      <label className="text-[10px] text-ink-500">افقی (میلی‌متر)
                        <div className="mt-1 flex items-center gap-1">
                        <input aria-label={label + ' جابه‌جایی افقی'} type="text" inputMode="text" dir="ltr" value={printOffsetDrafts[activePrintProfile + ':' + key + ':x'] ?? String(activeProfileLayout[key]?.x ?? 0)} onChange={event => {
                          const value = event.target.value;
                          setPrintOffsetDrafts(current => ({ ...current, [activePrintProfile + ':' + key + ':x']: value }));
                          const normalized = normalizePrintNumber(value);
                          if (normalized !== '' && normalized !== '-' && normalized !== '.' && normalized !== '-.' && Number.isFinite(Number(normalized))) changePrintOffset(key, 'x', value);
                        }} onBlur={event => {
                          const value = event.target.value;
                          if (value.trim() !== '') changePrintOffset(key, 'x', value);
                          setPrintOffsetDrafts(current => { const next = { ...current }; delete next[activePrintProfile + ':' + key + ':x']; return next; });
                        }} className="field-input min-w-0 flex-1 !px-2 !py-1" />
                        <button type="button" aria-label="تغییر علامت جابه‌جایی افقی" title="تغییر علامت مثبت/منفی" className="btn btn-secondary !px-2 !py-1" onClick={() => togglePrintOffsetSign(key, 'x')}>±</button>
                        </div>
                      </label>
                      <label className="text-[10px] text-ink-500">عمودی (میلی‌متر)
                        <div className="mt-1 flex items-center gap-1">
                        <input aria-label={label + ' جابه‌جایی عمودی'} type="text" inputMode="text" dir="ltr" value={printOffsetDrafts[activePrintProfile + ':' + key + ':y'] ?? String(activeProfileLayout[key]?.y ?? 0)} onChange={event => {
                          const value = event.target.value;
                          setPrintOffsetDrafts(current => ({ ...current, [activePrintProfile + ':' + key + ':y']: value }));
                          const normalized = normalizePrintNumber(value);
                          if (normalized !== '' && normalized !== '-' && normalized !== '.' && normalized !== '-.' && Number.isFinite(Number(normalized))) changePrintOffset(key, 'y', value);
                        }} onBlur={event => {
                          const value = event.target.value;
                          if (value.trim() !== '') changePrintOffset(key, 'y', value);
                          setPrintOffsetDrafts(current => { const next = { ...current }; delete next[activePrintProfile + ':' + key + ':y']; return next; });
                        }} className="field-input min-w-0 flex-1 !px-2 !py-1" />
                        <button type="button" aria-label="تغییر علامت جابه‌جایی عمودی" title="تغییر علامت مثبت/منفی" className="btn btn-secondary !px-2 !py-1" onClick={() => togglePrintOffsetSign(key, 'y')}>±</button>
                        </div>
                      </label>
                    </div>
                  ))}
                  <p className="text-[10px] leading-5 text-ink-500">عدد مثبت، حرکت به راست/پایین و عدد منفی، حرکت به چپ/بالا است. محدوده هر جابه‌جایی ۳۰ میلی‌متر است.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-secondary" onClick={() => handlePrint(activePrintProfile.endsWith('_letterhead'))}>پیش‌نمایش قالب انتخاب‌شده</button>
                    <button type="button" className="btn" disabled={savingPrintLayout} onClick={() => void savePrintLayout()}>{savingPrintLayout ? 'در حال ذخیره…' : 'ذخیره تنظیمات همین نامه'}</button>
                    <button type="button" className="btn btn-secondary" disabled={savingPrintLayout} onClick={() => setPrintLayout(current => ({ profiles: { ...('profiles' in current ? current.profiles : {}), [activePrintProfile]: {} } }))}>بازگشت همین قالب به حالت اولیه</button>
                  </div>
                </div>
              )}
            </section>
          )}

          {error && <p className="text-sm text-error-500">{error}</p>}

          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn" disabled={busy || isLocked}>
              <Save size={16} />
              {busy ? 'لطفاً صبر کنید…' : 'ذخیره'}
            </button>
            {isEdit && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => handlePrint(true)}>
                  <Printer size={16} />
                  چاپ با سربرگ
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => handlePrint(false)}>
                  <Printer size={16} />
                  چاپ بدون سربرگ
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export function letterDateText(letter: LetterRecord): string {
  return letter.letter_date ? formatPersianDate(letter.letter_date) : formatPersianDate(letter.created_at);
}
