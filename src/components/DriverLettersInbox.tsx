import { useCallback, useEffect, useState } from 'react';
import { Check, Download, FileText, Inbox, Printer, RefreshCw } from 'lucide-react';
import { printLetter } from '@/lib/letterhead';
import { supabase } from '@/lib/supabase';
import { formatMessageDateTime } from '@/lib/messages';

const BUCKET = 'archive-documents';

type LetterRow = {
  id: string;
  letter_no: number;
  subject: string;
  body: string;
  correspondent: string | null;
  letter_date: string | null;
  sent_at: string | null;
  sent_method: string | null;
  delivery_receipt_path: string | null;
  manager_signed_at: string | null;
};

type Attachment = {
  id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  document_type: string;
};

type InboxLetter = LetterRow & {
  isRead: boolean;
  isExpanded: boolean;
  attachments: (Attachment & { url: string | null })[];
  receiptUrl: string | null;
};

type Props = { driverId: string | null };

export default function DriverLettersInbox({ driverId }: Props) {
  const [letters, setLetters] = useState<InboxLetter[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    if (!driverId) {
      setLetters(null);
      setError('پرونده راننده به حساب کاربری متصل نیست؛ با مدیر سازمان تماس بگیرید.');
      return;
    }

    const [lettersResult, readsResult] = await Promise.all([
      supabase
        .from('letters')
        .select('id, letter_no, subject, body, correspondent, letter_date, sent_at, sent_method, delivery_receipt_path, manager_signed_at')
        .eq('driver_id', driverId)
        .eq('direction', 'outgoing')
        .not('manager_signed_at', 'is', null)
        .not('sent_at', 'is', null)
        .in('status', ['صادر شده', 'در انتظار پاسخ', 'مختومه'])
        .order('sent_at', { ascending: false }),
      supabase.from('letter_delivery_reads').select('letter_id, read_at').eq('driver_id', driverId),
    ]);

    if (lettersResult.error || readsResult.error || !Array.isArray(lettersResult.data)) {
      setError('نامه‌های رسمی دریافت نشد. لطفاً دوباره تلاش کنید.');
      return;
    }

    const readIds = new Set((readsResult.data ?? []).map(row => row.letter_id as string));
    const hydrated = await Promise.all((lettersResult.data as LetterRow[]).map(async letter => {
      const [attachmentsResult, receiptResult] = await Promise.all([
        supabase.from('letter_attachments')
          .select('id, storage_path, file_name, mime_type, file_size, document_type')
          .eq('letter_id', letter.id)
          .order('created_at', { ascending: true }),
        letter.delivery_receipt_path
          ? supabase.storage.from(BUCKET).createSignedUrl(letter.delivery_receipt_path, 900)
          : Promise.resolve({ data: null, error: null }),
      ]);

      const attachments = await Promise.all((attachmentsResult.data ?? []).map(async item => {
        const { data } = await supabase.storage.from(BUCKET).createSignedUrl(item.storage_path, 900);
        return { ...item, url: data?.signedUrl ?? null } as Attachment & { url: string | null };
      }));

      return {
        ...letter,
        isRead: readIds.has(letter.id),
        isExpanded: false,
        attachments,
        receiptUrl: receiptResult.data?.signedUrl ?? null,
      };
    }));

    setLetters(hydrated);
  }, [driverId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openLetter(letter: InboxLetter) {
    setLetters(current => current?.map(item => item.id === letter.id ? { ...item, isExpanded: true } : item) ?? null);
    if (letter.isRead || !driverId) return;

    setBusyId(letter.id);
    const { error: insertError } = await supabase.from('letter_delivery_reads').insert({
      letter_id: letter.id,
      driver_id: driverId,
    });
    setBusyId(null);

    if (insertError && insertError.code !== '23505') {
      setError('ثبت مشاهده نامه انجام نشد؛ دوباره تلاش کنید.');
      return;
    }
    setLetters(current => current?.map(item => item.id === letter.id ? { ...item, isRead: true } : item) ?? null);
  }

  const unread = (letters ?? []).filter(letter => !letter.isRead).length;

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">نامه‌های رسمی دریافتی</h3>
          <p className="mt-1 text-xs text-ink-600">نامه‌های اختصاصی پس از امضای مدیر و ثبت ارسال در این قسمت قرار می‌گیرند.</p>
          {unread > 0 && <p className="mt-1 text-xs font-bold text-brand-700">{unread} نامه خوانده‌نشده</p>}
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>
          <RefreshCw size={15} /> به‌روزرسانی
        </button>
      </header>

      {letters === null && !error && <p className="py-10 text-center text-sm text-ink-500">در حال دریافت نامه‌ها…</p>}
      {error && <div className="panel text-center"><p className="mb-3 text-sm text-error-500">{error}</p><button type="button" className="btn" onClick={() => void load()}>تلاش دوباره</button></div>}

      {letters && letters.length === 0 && (
        <div className="panel flex flex-col items-center gap-3 py-10 text-center">
          <Inbox size={25} className="text-ink-400" />
          <p className="text-sm text-ink-600">هنوز نامه رسمی اختصاصی برای شما صادر و ارسال نشده است.</p>
        </div>
      )}

      {letters?.map(letter => (
        <article key={letter.id} className={`panel flex flex-col gap-3 ${!letter.isRead ? 'border-brand-300' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs text-brand-700">نامه رسمی</span>
              <span className="text-xs text-ink-600">شماره {letter.letter_no}</span>
              {!letter.isRead && <span className="rounded-full bg-gold-50 px-2 py-1 text-xs text-gold-700">جدید</span>}
            </div>
            <time className="text-xs text-ink-600">{letter.sent_at ? formatMessageDateTime(letter.sent_at) : '—'}</time>
          </div>
          <h4 className="font-bold">{letter.subject}</h4>
          <p className="text-xs text-ink-500">گیرنده: {letter.correspondent || 'شما'} · روش ارسال: {letter.sent_method || 'ثبت نشده'}</p>
          {letter.isExpanded ? (
            <>
              <div className="whitespace-pre-wrap rounded-lg bg-ink-50 p-3 text-sm leading-8">{letter.body || 'متن نامه ثبت نشده است.'}</div>
              {letter.attachments.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-bold">پیوست‌های نامه</p>
                  {letter.attachments.map(file => (
                    <div key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-100 p-2 text-xs">
                      <span className="flex items-center gap-2"><FileText size={15} />{file.file_name}</span>
                      {file.url ? <a className="btn-tiny" href={file.url} target="_blank" rel="noreferrer">مشاهده / چاپ</a> : <span className="text-error-500">فایل در دسترس نیست</span>}
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-tiny" onClick={() => printLetter({
                  letterNo: letter.letter_no,
                  date: letter.letter_date ?? letter.sent_at ?? new Date().toISOString(),
                  subject: letter.subject,
                  body: letter.body,
                  correspondent: letter.correspondent ?? 'راننده محترم',
                  direction: 'outgoing',
                  includeLetterhead: true,
                  paperSize: 'A4',
                  managerApproved: true,
                  managerName: 'مدیر سازمان',
                })}>
                  <Printer size={13} /> چاپ نامه با سربرگ
                </button>
                {letter.receiptUrl && <a className="btn-tiny" href={letter.receiptUrl} target="_blank" rel="noreferrer"><Download size={13} /> رسید ارسال / تحویل</a>}
              </div>
              {letter.isRead && <div className="flex items-center gap-2 text-xs text-brand-700"><Check size={14} /> مشاهده نامه ثبت شد</div>}
              <button type="button" className="btn-tiny self-start" onClick={() => setLetters(current => current?.map(item => item.id === letter.id ? { ...item, isExpanded: false } : item) ?? null)}>بستن نامه</button>
            </>
          ) : (
            <button type="button" className="btn-tiny self-start" disabled={busyId === letter.id} onClick={() => void openLetter(letter)}>
              {busyId === letter.id ? 'در حال ثبت مشاهده…' : 'بازکردن نامه'}
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
