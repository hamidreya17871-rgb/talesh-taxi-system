import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Inbox, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPersianDate } from '@/lib/format';

type Attachment = { path: string; name: string; mime_type: string; size: number };
type Delivery = {
  id: string;
  body: string;
  created_at: string;
  letter_no: number;
  letter_subject: string;
  letter_date: string | null;
  letter_body: string;
  attachments: Attachment[];
  isRead: boolean;
};

export default function DriverOfficialLetters({ driverId }: { driverId: string | null }) {
  const [letters, setLetters] = useState<Delivery[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    if (!driverId) {
      setLetters([]);
      setError('پرونده راننده به حساب کاربری متصل نیست.');
      return;
    }
    const { data, error: loadError } = await supabase
      .from('driver_messages')
      .select('id, body, created_at, letter_no, letter_subject, letter_date, letter_body, attachments')
      .eq('recipient_driver_id', driverId)
      .eq('message_type', 'official_letter')
      .order('created_at', { ascending: false });
    if (loadError || !Array.isArray(data)) {
      setError('نامه‌های اداری دریافت نشد. پس از نصب به‌روزرسانی پایگاه داده دوباره تلاش کنید.');
      return;
    }
    const ids = data.map(row => row.id);
    const reads = ids.length
      ? await supabase.from('driver_message_reads').select('message_id').eq('driver_id', driverId).in('message_id', ids)
      : { data: [], error: null };
    if (reads.error) {
      setError('وضعیت مشاهده نامه‌ها دریافت نشد.');
      return;
    }
    const readIds = new Set((reads.data ?? []).map(row => row.message_id));
    setLetters(data.map(row => ({
      ...row,
      attachments: Array.isArray(row.attachments) ? row.attachments as Attachment[] : [],
      isRead: readIds.has(row.id),
    })) as Delivery[]);
  }, [driverId]);

  useEffect(() => { void load(); }, [load]);

  async function openLetter(letter: Delivery) {
    setExpandedId(current => current === letter.id ? null : letter.id);
    if (letter.isRead || !driverId) return;
    setBusyId(letter.id);
    const { error: readError } = await supabase.from('driver_message_reads').insert({
      message_id: letter.id,
      driver_id: driverId,
    });
    setBusyId(null);
    if (readError && readError.code !== '23505') {
      setError('ثبت مشاهده نامه انجام نشد؛ دوباره تلاش کنید.');
      return;
    }
    setLetters(current => current?.map(item => item.id === letter.id ? { ...item, isRead: true } : item) ?? null);
  }

  async function downloadAttachment(file: Attachment) {
    setBusyId(file.path);
    const { data, error: urlError } = await supabase.storage.from('archive-documents').createSignedUrl(file.path, 60);
    setBusyId(null);
    if (urlError || !data?.signedUrl) {
      setError('دریافت پیوند امن پیوست ممکن نشد.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  const unread = (letters ?? []).filter(item => !item.isRead).length;

  return (
    <section className="panel flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-bold"><FileText size={18} /> نامه‌های اداری اختصاصی</h3>
          <p className="mt-1 text-xs text-ink-600">نامه‌های رسمی که دبیرخانه مستقیماً برای شما ارسال کرده است.</p>
          {unread > 0 && <p className="mt-1 text-xs font-bold text-brand-700">{unread} نامه خوانده‌نشده</p>}
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> به‌روزرسانی</button>
      </header>

      {error && <p className="text-sm text-error-500">{error}</p>}
      {letters === null && !error && <p className="py-4 text-center text-sm text-ink-500">در حال دریافت نامه‌ها…</p>}
      {letters && letters.length === 0 && !error && (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-ink-500">
          <Inbox size={24} />
          <p className="text-sm">نامه اداری اختصاصی برای شما ارسال نشده است.</p>
        </div>
      )}
      {letters?.map(letter => (
        <article key={letter.id} className={`rounded-xl border p-3 ${letter.isRead ? 'border-ink-200' : 'border-brand-300 bg-brand-50/40'}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-ink-500">نامه شماره {letter.letter_no} · {letter.letter_date ? formatPersianDate(letter.letter_date) : 'بدون تاریخ'}</p>
              <h4 className="mt-1 font-bold">{letter.letter_subject}</h4>
            </div>
            <span className="rounded-full bg-ink-100 px-2 py-1 text-[11px] text-ink-600">{letter.isRead ? 'مشاهده‌شده' : 'جدید'}</span>
          </div>
          <p className="mt-1 text-xs text-ink-500">دریافت: {new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }).format(new Date(letter.created_at))}</p>
          <button type="button" className="btn-tiny mt-3" disabled={busyId === letter.id} onClick={() => void openLetter(letter)}>
            {busyId === letter.id ? 'در حال ثبت…' : expandedId === letter.id ? 'بستن متن نامه' : 'مشاهده متن نامه'}
          </button>
          {expandedId === letter.id && (
            <div className="mt-3 border-t border-ink-200 pt-3">
              <p className="whitespace-pre-wrap text-sm leading-8">{letter.letter_body}</p>
              {letter.attachments.length > 0 && (
                <div className="mt-4 flex flex-col gap-2">
                  <p className="text-xs font-bold">پیوست‌های نامه</p>
                  {letter.attachments.map(file => (
                    <button key={file.path} type="button" className="btn btn-secondary self-start" disabled={busyId === file.path} onClick={() => void downloadAttachment(file)}>
                      <Download size={14} />{busyId === file.path ? 'در حال آماده‌سازی…' : file.name}
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-3 flex items-center gap-2 text-xs text-brand-700">ثبت مشاهده نامه در سوابق دبیرخانه انجام می‌شود.</p>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
