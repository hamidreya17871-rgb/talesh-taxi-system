import { Printer, X } from 'lucide-react';
import type { LetterRecord } from '@/components/LetterFormModal';
import LetterAttachments from '@/components/LetterAttachments';
import { printLetter } from '@/lib/letterhead';
import { letterDateText } from '@/components/LetterFormModal';

type Props = {
  letter: LetterRecord;
  paperSize: 'A4' | 'A5';
  managerName?: string;
  managerSignature?: string | null;
  onClose: () => void;
};

export default function LetterPreviewModal({ letter, paperSize, managerName, managerSignature, onClose }: Props) {
  function handlePrint(includeLetterhead: boolean) {
    printLetter({
      letterNo: letter.letter_no,
      date: letter.letter_date ?? letter.created_at,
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
      printLayout: letter.print_layout,
    });
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink-900/60 p-3 sm:p-6" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="letter-preview-title"
        className="panel flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden"
        onClick={event => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-ink-100 pb-3">
          <div className="min-w-0">
            <h2 id="letter-preview-title" className="font-bold">مشاهده نامه شماره {letter.letter_no}</h2>
            <p className="mt-1 truncate text-xs text-ink-500">{letter.subject || 'بدون موضوع'}</p>
          </div>
          <button type="button" className="btn btn-secondary shrink-0" onClick={onClose} aria-label="بستن پنجره">
            <X size={17} /> بستن
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full px-3 py-1 ${letter.direction === 'incoming' ? 'bg-blue-50 text-blue-700' : 'bg-brand-50 text-brand-700'}`}>
              {letter.direction === 'incoming' ? 'نامه وارده' : 'نامه صادره'}
            </span>
            <span className="rounded-full bg-ink-100 px-3 py-1">{letter.status}</span>
            <span className="text-ink-500">{letterDateText(letter)}</span>
          </div>
          <div className="grid gap-3 rounded-lg bg-ink-50 p-3 text-sm sm:grid-cols-2">
            <p><span className="text-ink-500">شماره نامه:</span> {letter.letter_no}</p>
            <p><span className="text-ink-500">{letter.direction === 'incoming' ? 'فرستنده:' : 'گیرنده:'}</span> {letter.correspondent || '—'}</p>
            <p><span className="text-ink-500">موضوع:</span> {letter.subject || '—'}</p>
            <p><span className="text-ink-500">فوریت:</span> {letter.priority === 'immediate' ? 'آنی' : letter.priority === 'urgent' ? 'فوری' : 'عادی'}</p>
            {letter.response_due_at && <p><span className="text-ink-500">مهلت پاسخ:</span> {new Date(letter.response_due_at).toLocaleDateString('fa-IR')}</p>}
            {letter.sent_at && <p><span className="text-ink-500">تاریخ ابلاغ:</span> {new Date(letter.sent_at).toLocaleString('fa-IR')} {letter.sent_method ? `· ${letter.sent_method}` : ''}</p>}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold">متن نامه</h3>
            <div className="whitespace-pre-wrap rounded-lg border border-ink-200 p-4 text-sm leading-8">{letter.body || 'متنی برای این نامه ثبت نشده است.'}</div>
          </div>
          {letter.attachment_path && <p className="text-sm"><span className="font-semibold">شرح پیوست:</span> {letter.attachment_path}</p>}
          <div>
            <h3 className="mb-2 text-sm font-bold">فایل‌های پیوست</h3>
            <LetterAttachments letterId={letter.id} queuedFiles={[]} onQueuedFilesChange={() => undefined} canUpload={false} canDelete={false} />
          </div>
          {(letter.expert_reviewed_at || letter.manager_signed_at || letter.manager_order_note || letter.delivery_receipt_path) && (
            <div className="rounded-lg border border-ink-200 p-3 text-xs leading-6">
              <h3 className="mb-1 font-bold">سوابق اقدام</h3>
              {letter.expert_reviewed_at && <p>تاریخ بررسی کارشناس: {new Date(letter.expert_reviewed_at).toLocaleString('fa-IR')}</p>}
              {letter.manager_signed_at && <p>تاریخ تأیید مدیر: {new Date(letter.manager_signed_at).toLocaleString('fa-IR')}</p>}
              {letter.manager_order_note && <p>دستور مدیر: {letter.manager_order_note}</p>}
              {letter.delivery_receipt_path && <p>رسید ابلاغ در پرونده پیوست شده است.</p>}
            </div>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap gap-2 border-t border-ink-100 pt-3">
          <button type="button" className="btn btn-secondary" onClick={() => handlePrint(true)}><Printer size={15} /> چاپ با سربرگ</button>
          <button type="button" className="btn btn-secondary" onClick={() => handlePrint(false)}><Printer size={15} /> چاپ بدون سربرگ</button>
        </footer>
      </section>
    </div>
  );
}
