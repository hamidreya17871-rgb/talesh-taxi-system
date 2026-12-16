import { useState, type FormEvent } from 'react';
import { ExternalLink, FileUp, FileText, Upload } from 'lucide-react';
import StatusBadge from '@/components/StatusBadge';
import type { FleetRecord } from '@/lib/fleetConfig';
import { formatPersianDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { toStorageProxyUrl } from '@/lib/storageProxy';

type Props = {
  documents: FleetRecord[];
  driverId: string | null;
  driverName: string;
  onNotify: (message: string, tone?: 'error') => void;
  onUploaded: () => void;
};

const BUCKET = 'driver-renewal-documents';
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};
const CATEGORIES = ['کارت ملی', 'گواهینامه رانندگی', 'کارت خودرو', 'بیمه شخص ثالث', 'معاینه فنی', 'عکس پرسنلی', 'سایر مدارک'];

export default function DriverRenewalDocuments({ documents, driverId, driverName, onNotify, onUploaded }: Props) {
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [number, setNumber] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const ownDocuments = documents.filter(item => item.driver_id === driverId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!driverId) {
      onNotify('پرونده راننده به حساب شما متصل نیست؛ با سازمان تماس بگیرید.', 'error');
      return;
    }
    if (!file) {
      onNotify('لطفاً تصویر یا فایل مدرک را انتخاب کنید.', 'error');
      return;
    }
    const extension = TYPES[file.type];
    if (!extension) {
      onNotify('فقط فایل PDF، JPG یا PNG قابل قبول است.', 'error');
      return;
    }
    if (file.size > MAX_BYTES) {
      onNotify('حجم فایل نباید بیش از ۱۰ مگابایت باشد.', 'error');
      return;
    }

    setBusy(true);
    const path = driverId + '/' + crypto.randomUUID() + '.' + extension;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (uploadError) {
      setBusy(false);
      onNotify('بارگذاری فایل انجام نشد؛ اتصال و مجوز بارگذاری را بررسی کنید.', 'error');
      return;
    }

    const { error: insertError } = await supabase.from('documents').insert({
      title: category,
      related_to: driverName,
      number: number.trim() || null,
      expires_on: expiresOn || null,
      status: 'در انتظار بررسی',
      notes: notes.trim() || null,
      driver_id: driverId,
      file_path: path,
    });
    if (insertError) {
      await supabase.storage.from(BUCKET).remove([path]);
      setBusy(false);
      onNotify('ثبت مدرک انجام نشد؛ فایل موقت بارگذاری‌شده پاک شد و اطلاعات قبلی محفوظ است.', 'error');
      return;
    }

    setBusy(false);
    setCategory(CATEGORIES[0]);
    setNumber('');
    setExpiresOn('');
    setNotes('');
    setFile(null);
    onNotify('مدرک با موفقیت ارسال شد و در انتظار بررسی کارشناس است.');
    onUploaded();
  }

  async function openFile(record: FleetRecord) {
    if (typeof record.file_path !== 'string' || !record.file_path) return;
    setOpeningId(record.id);
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(record.file_path, 300);
    setOpeningId(null);
    if (error || !data?.signedUrl) {
      onNotify('فایل مدرک باز نشد؛ دوباره تلاش کنید.', 'error');
      return;
    }
    const proxyUrl = toStorageProxyUrl(data.signedUrl);
    if (!proxyUrl) {
      onNotify('مسیر امن دریافت فایل در دسترس نیست.', 'error');
      return;
    }
    window.open(proxyUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <section className="flex flex-col gap-5" dir="rtl">
      <header>
        <h2 className="text-xl font-bold">مدارک موردنیاز تمدید پروانه</h2>
        <p className="mt-1 text-sm text-ink-600">مدارک را به‌صورت PDF یا تصویر ارسال کنید. هر فایل فقط برای پرونده راننده خودتان ثبت می‌شود.</p>
      </header>

      {!driverId ? (
        <div className="panel text-sm text-error-500">پرونده راننده به حساب شما متصل نیست.</div>
      ) : (
        <form className="panel flex flex-col gap-3" onSubmit={submit}>
          <h3 className="flex items-center gap-2 font-bold"><FileUp size={18}/> بارگذاری مدرک جدید</h3>
          <label className="field-wrap">
            <span>نوع مدرک</span>
            <select className="field-input" value={category} onChange={event => setCategory(event.target.value)} required>
              {CATEGORIES.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-wrap">
              <span>شماره مدرک (اختیاری)</span>
              <input className="field-input" value={number} onChange={event => setNumber(event.target.value)} />
            </label>
            <label className="field-wrap">
              <span>تاریخ انقضا (در صورت وجود)</span>
              <input className="field-input" type="date" value={expiresOn} onChange={event => setExpiresOn(event.target.value)} />
            </label>
          </div>
          <label className="field-wrap">
            <span>توضیحات (اختیاری)</span>
            <textarea className="field-input min-h-20" value={notes} onChange={event => setNotes(event.target.value)} />
          </label>
          <label className="field-wrap">
            <span>فایل مدرک (PDF، JPG یا PNG، حداکثر ۱۰ مگابایت)</span>
            <input className="field-input" type="file" accept="application/pdf,image/jpeg,image/png" onChange={event => setFile(event.target.files?.[0] ?? null)} required />
          </label>
          <div>
            <button type="submit" className="btn" disabled={busy}>
              <Upload size={16}/>
              {busy ? 'در حال بارگذاری…' : 'ارسال مدرک برای بررسی'}
            </button>
          </div>
        </form>
      )}

      <section className="panel flex flex-col gap-3">
        <h3 className="font-bold">مدارک ارسال‌شده ({ownDocuments.length})</h3>
        {ownDocuments.length === 0 ? (
          <p className="py-5 text-center text-sm text-ink-600">هنوز مدرکی برای تمدید ارسال نکرده‌اید.</p>
        ) : ownDocuments.map(record => (
          <article key={record.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-200 p-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileText size={22} className="shrink-0 text-brand-700"/>
              <div className="min-w-0">
                <b>{String(record.title ?? 'مدرک')}</b>
                <p className="mt-1 text-xs text-ink-600">شماره: {String(record.number ?? '—')} · انقضا: {record.expires_on ? formatPersianDate(String(record.expires_on)) : '—'}</p>
                {record.notes && <p className="mt-1 break-words text-xs text-ink-600">{String(record.notes)}</p>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={record.status}/>
              {record.file_path && <button type="button" className="btn btn-secondary" disabled={openingId === record.id} onClick={() => void openFile(record)}><ExternalLink size={15}/>{openingId === record.id ? 'در حال باز شدن…' : 'مشاهده فایل'}</button>}
            </div>
          </article>
        ))}
      </section>
    </section>
  );
}
