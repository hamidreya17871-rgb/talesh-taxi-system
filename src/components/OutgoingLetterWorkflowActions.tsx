import { useState } from 'react';
import { CheckCircle2, FileCheck2, FileUp, Send, Eye } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { LetterRecord } from '@/components/LetterFormModal';
import type { Profile } from '@/lib/staff';

type Props = {
  letter: LetterRecord;
  profile: Profile;
  onSaved: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  managerUserId?: string | null;
};

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const ALLOWED_RECEIPT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function localDateTimeValue(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function OutgoingLetterWorkflowActions({ letter, profile, onSaved, onNotify, managerUserId }: Props) {
  const [orderNote, setOrderNote] = useState('');
  const [sentMethod, setSentMethod] = useState('');
  const [sentAt, setSentAt] = useState(() => localDateTimeValue());
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (letter.direction !== 'outgoing' || profile.role === 'driver') return null;

  async function update(expectedStatus: string, payload: Record<string, unknown>, success: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    const { data, error: updateError } = await supabase
      .from('letters')
      .update(payload)
      .eq('id', letter.id)
      .eq('status', expectedStatus)
      .select('id')
      .maybeSingle();
    setBusy(false);
    if (updateError || !data) {
      setError(updateError ? `ثبت عملیات ناموفق بود: ${updateError.message}` : 'وضعیت نامه تغییر کرده یا فهرست به‌روز نیست؛ فهرست را به‌روزرسانی کنید.');
      return false;
    }
    onNotify(success);
    onSaved();
    return true;
  }

  async function submitForManagerSignature() {
    setBusy(true);
    setError(null);
    const { error: referralError } = await supabase.rpc('submit_outgoing_letter_to_manager', {
      p_letter_id: letter.id,
    });
    setBusy(false);
    if (referralError) {
      setError(referralError.message || 'ارجاع نامه به مدیر انجام نشد.');
      return;
    }
    onNotify('نامه پس از بررسی کارشناسی به کارتابل مدیر برای امضاء ارجاع شد.');
    onSaved();
  }

  function validateReceipt(file: File): string | null {
    if (!ALLOWED_RECEIPT_TYPES.includes(file.type)) return 'فقط فایل PDF، JPG یا PNG قابل بارگذاری است.';
    if (file.size > MAX_RECEIPT_BYTES) return 'حجم رسید نباید بیشتر از ۱۰ مگابایت باشد.';
    return null;
  }

  async function uploadReceipt(): Promise<string | null> {
    if (!receiptFile) return null;
    const validationError = validateReceipt(receiptFile);
    if (validationError) {
      setError(validationError);
      return null;
    }
    const safeName = receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `letters/${letter.id}/delivery-receipt-${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from('archive-documents')
      .upload(path, receiptFile, { contentType: receiptFile.type, upsert: false });
    if (uploadError) {
      setError('بارگذاری رسید انجام نشد. دسترسی و اتصال را بررسی کنید.');
      return null;
    }
    return path;
  }

  async function dispatchLetter() {
    if (!sentMethod.trim()) {
      setError('روش ابلاغ را وارد کنید.');
      return;
    }
    const dispatchDate = new Date(sentAt);
    if (!sentAt || Number.isNaN(dispatchDate.getTime())) {
      setError('تاریخ و ساعت ابلاغ معتبر نیست.');
      return;
    }
    setBusy(true);
    setError(null);
    const uploadedPath = await uploadReceipt();
    if (receiptFile && !uploadedPath) {
      setBusy(false);
      return;
    }
    const ok = await update('امضا شده', {
      status: 'صادر شده',
      sent_at: dispatchDate.toISOString(),
      sent_method: sentMethod.trim(),
      ...(uploadedPath ? { delivery_receipt_path: uploadedPath } : {}),
    }, 'صدور و روش ارسال نامه ثبت شد');
    setBusy(false);
    if (!ok && uploadedPath) {
      await supabase.storage.from('archive-documents').remove([uploadedPath]);
    }
  }

  async function attachReceiptToIssuedLetter() {
    setBusy(true);
    setError(null);
    const uploadedPath = await uploadReceipt();
    if (!uploadedPath) {
      setBusy(false);
      return;
    }
    const ok = await update('صادر شده', { delivery_receipt_path: uploadedPath }, 'رسید تحویل به پرونده نامه پیوست شد');
    setBusy(false);
    if (!ok) {
      await supabase.storage.from('archive-documents').remove([uploadedPath]);
    } else {
      setReceiptFile(null);
    }
  }

  async function openReceipt() {
    if (!letter.delivery_receipt_path) return;
    const { data, error: signedUrlError } = await supabase.storage
      .from('archive-documents')
      .createSignedUrl(letter.delivery_receipt_path, 60);
    if (signedUrlError || !data?.signedUrl) {
      setError('دریافت پیوند امن رسید ممکن نشد.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  const canExpertReview =
    profile.role === 'expert' &&
    profile.is_secretariat_expert === true &&
    profile.is_disciplinary_committee !== true &&
    ['ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا'].includes(letter.status);
  const isSigningManager = profile.role === 'manager' && (profile.user_id === managerUserId || profile.user_id === letter.manager_signed_by);
  const canManagerSign = isSigningManager && letter.status === 'در انتظار تأیید مدیر';
  const awaitingManagerSignature = profile.role === 'expert' && profile.is_secretariat_expert === true && letter.status === 'در انتظار تأیید مدیر';
  const canDispatch = profile.role === 'expert' && profile.is_secretariat_expert === true && letter.status === 'امضا شده' && Boolean(letter.manager_signed_at && letter.manager_signed_by);
  const canMarkAwaitingResponse = isSigningManager && letter.status === 'صادر شده';
  const canClose = isSigningManager && ['صادر شده', 'در انتظار پاسخ'].includes(letter.status);
  const canAttachReceipt = profile.role === 'expert' && profile.is_secretariat_expert === true && letter.status === 'صادر شده' && !letter.delivery_receipt_path;
  const awaitingSecretariatDispatch = letter.status === 'امضا شده' && Boolean(letter.manager_signed_at && letter.manager_signed_by);

  if (!canExpertReview && !awaitingManagerSignature && !canManagerSign && !canDispatch && !canMarkAwaitingResponse && !canClose && !canAttachReceipt && !letter.delivery_receipt_path && !awaitingSecretariatDispatch) return null;

  return (
    <div className="rounded-lg border border-ink-200 bg-ink-50 p-3 flex flex-col gap-3">
      <p className="text-xs font-bold text-ink-700">گردش تأیید نامه صادره</p>

      {canExpertReview && (
        <button
          type="button"
          className="btn btn-secondary self-start"
          disabled={busy}
          onClick={() => void submitForManagerSignature()}
        >
          <FileCheck2 size={15} />
          ارجاع رسمی به کارتابل مدیر برای امضاء
        </button>
      )}

      {canExpertReview && !managerUserId && <p className="text-xs text-ink-500">سامانه گیرنده امضاء را از اطلاعات معتبر مدیر سازمان در پایگاه داده تعیین می‌کند؛ اگر مدیر یا امضای او تنظیم نشده باشد، دلیل خطا نمایش داده می‌شود.</p>}

      {awaitingManagerSignature && <p className="rounded-md bg-gold-50 p-3 text-xs leading-6 text-gold-800">بررسی کارشناسی انجام شده و نامه در کارتابل امضای مدیر قرار دارد. پس از امضای مدیر، نسخه نهایی با امضا و مهر رسمی قابل چاپ خواهد بود.</p>}

      {canManagerSign && (
        <>
          <label className="flex flex-col gap-1 text-xs text-ink-600">
            دستور و توضیح مدیر (الزامی)
            <textarea
              rows={3}
              maxLength={3000}
              value={orderNote}
              onChange={event => setOrderNote(event.target.value)}
              className="field-input"
              placeholder="دستور مدیر برای تأیید و امضای نامه"
            />
          </label>
          <button
            type="button"
            className="btn self-start"
            disabled={busy || !orderNote.trim()}
            onClick={() => void update('در انتظار تأیید مدیر', {
              status: 'امضا شده',
              manager_signed_by: profile.user_id,
              manager_signed_at: new Date().toISOString(),
              manager_order_note: orderNote.trim(),
            }, 'تأیید و امضای داخلی مدیر ثبت شد')}
          >
            <CheckCircle2 size={15} />
            تأیید و امضای مدیر
          </button>
        </>
      )}

      {awaitingSecretariatDispatch && !canDispatch && (
        <p className="rounded-md bg-gold-50 p-3 text-xs leading-6 text-gold-800">این نامه امضای مدیر را دارد و آماده ابلاغ است؛ ثبت ابلاغ فقط با حساب فعال و تأییدشدهٔ کارشناس دبیرخانه امکان‌پذیر است. با حساب کارشناس دبیرخانه وارد شوید تا دکمهٔ «ثبت ابلاغ و انتقال به بایگانی» نمایش داده شود.</p>
      )}

      {canDispatch && (
        <>
          <p className="rounded-md bg-brand-50 p-3 text-xs leading-6 text-brand-800">پس از چاپ نسخه امضاشده، کارشناس دبیرخانه ابلاغ را ثبت می‌کند. با ثبت ابلاغ، تاریخ و روش آن در سوابق نامه درج و نامه به‌صورت خودکار به بایگانی منتقل می‌شود. بارگذاری رسید اختیاری است.</p>
          <label className="flex flex-col gap-1 text-xs text-ink-600">
            تاریخ و ساعت ابلاغ (الزامی)
            <input
              type="datetime-local"
              value={sentAt}
              onChange={event => setSentAt(event.target.value)}
              className="field-input"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">
            روش ابلاغ (الزامی)
            <input
              value={sentMethod}
              maxLength={120}
              onChange={event => setSentMethod(event.target.value)}
              className="field-input"
              placeholder="مثلاً پست، پیک، تحویل حضوری"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">
            رسید ارسال (اختیاری، PDF/JPG/PNG تا ۱۰ مگابایت)
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={event => setReceiptFile(event.target.files?.[0] ?? null)}
              className="field-input"
            />
          </label>
          <button
            type="button"
            className="btn self-start"
            disabled={busy || !sentMethod.trim()}
            onClick={() => void dispatchLetter()}
          >
            <Send size={15} />
            ثبت ابلاغ و انتقال به بایگانی
          </button>
        </>
      )}

      {canAttachReceipt && (
        <>
          <label className="flex flex-col gap-1 text-xs text-ink-600">
            بارگذاری رسید تحویل پس از ارسال (PDF/JPG/PNG تا ۱۰ مگابایت)
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={event => setReceiptFile(event.target.files?.[0] ?? null)}
              className="field-input"
            />
          </label>
          <button type="button" className="btn btn-secondary self-start" disabled={busy || !receiptFile} onClick={() => void attachReceiptToIssuedLetter()}>
            <FileUp size={15} />
            پیوست رسید به نامه صادرشده
          </button>
        </>
      )}

      {letter.delivery_receipt_path && (
        <button type="button" className="btn btn-secondary self-start" disabled={busy} onClick={() => void openReceipt()}>
          <Eye size={15} />
          مشاهده رسید تحویل
        </button>
      )}

      {canMarkAwaitingResponse && (
        <button
          type="button"
          className="btn btn-secondary self-start"
          disabled={busy}
          onClick={() => void update('صادر شده', { status: 'در انتظار پاسخ' }, 'نامه برای دریافت پاسخ در کارتابل پیگیری قرار گرفت')}
        >
          <Send size={15} />
          ثبت در انتظار پاسخ
        </button>
      )}

      {canClose && (
        <button
          type="button"
          className="btn btn-secondary self-start"
          disabled={busy}
          onClick={() => void update(letter.status, { status: 'مختومه' }, 'پرونده نامه مختومه شد')}
        >
          <CheckCircle2 size={15} />
          مختومه‌سازی نامه
        </button>
      )}

      {error && <p className="text-xs text-error-500">{error}</p>}
    </div>
  );
}
