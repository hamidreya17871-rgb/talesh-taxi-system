import { useState, type FormEvent } from 'react';
import { Check, Copy, UserPlus, X } from 'lucide-react';
import { callStaffApi } from '@/lib/staffApi';
import { normalizePhone, isValidPhone } from '@/lib/phone';
import PlateInput from '@/components/PlateInput';
import { ARCHIVE_BUCKET, ARCHIVE_DOCUMENT_TYPE_LABELS, ARCHIVE_DOCUMENT_TYPES, archiveFileExtension, validateArchiveFile, type ArchiveDocumentType } from '@/lib/archive';
import { supabase } from '@/lib/supabase';
import { uploadDriverPhoto, validateDriverPhoto } from '@/lib/driverPhotos';

type Activation = { driver_id: string; name: string; phone: string; activation_code: string; expires_at: string };
type Props = { onClose: () => void; onCreated: (activation: Activation) => void; onNotify: (message: string, kind?: 'success' | 'error') => void };

export default function SingleDriverModal({ onClose, onCreated, onNotify }: Props) {
  const [name, setName] = useState('');
  const [nationalCode, setNationalCode] = useState('');
  const [phone, setPhone] = useState('');
  const [auxiliaryDriverName, setAuxiliaryDriverName] = useState('');
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('');
  const [row, setRow] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [driverPhoto, setDriverPhoto] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState<ArchiveDocumentType>('identity');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Activation | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const mobile = normalizePhone(phone);
    const national = normalizePhone(nationalCode);
    if (!isValidPhone(mobile)) return setError('شماره موبایل معتبر نیست.');
    if (!/^\d{10}$/.test(national)) return setError('کد ملی باید ۱۰ رقم باشد.');
    if (files.length > 10) return setError('در هر نوبت حداکثر ۱۰ مدرک انتخاب کنید.');
    const photoError = validateDriverPhoto(driverPhoto);
    if (photoError) return setError(photoError);
    for (const file of files) {
      const fileError = validateArchiveFile(file);
      if (fileError) return setError(file.name + ': ' + fileError);
    }

    setBusy(true);
    setError(null);
    try {
      const result = await callStaffApi<Activation>('create-driver-single', {
        full_name: name.trim(), national_code: national, phone: mobile, auxiliary_driver_name: auxiliaryDriverName.trim(), plate, model: model.trim(), taxi_row_no: normalizePhone(row),
      });
      let failedUploads = 0;
      if (driverPhoto) {
        try {
          await uploadDriverPhoto(result.driver_id, driverPhoto);
        } catch (photoCause) {
          onNotify('پرونده ایجاد شد، اما عکس راننده بارگذاری نشد: ' + (photoCause instanceof Error ? photoCause.message : 'خطای نامشخص'), 'error');
        }
      }
      for (const file of files) {
        const extension = archiveFileExtension(file);
        if (!extension) { failedUploads += 1; continue; }
        const path = `driver/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from(ARCHIVE_BUCKET).upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (uploadError) { failedUploads += 1; continue; }
        const { error: insertError } = await supabase.from('archive_documents').insert({
          category: 'driver',
          driver_id: result.driver_id,
          vehicle_id: null,
          title: file.name,
          file_path: path,
          file_name: file.name,
          mime_type: file.type,
          document_type: documentType,
        });
        if (insertError) {
          await supabase.storage.from(ARCHIVE_BUCKET).remove([path]);
          failedUploads += 1;
        }
      }
      if (failedUploads) {
        onNotify(`حساب راننده ایجاد شد؛ بارگذاری ${failedUploads} مدرک ناموفق بود. مدارک را از بخش بایگانی دوباره بارگذاری کنید.`, 'error');
      } else {
        onNotify(files.length ? 'پرونده راننده، حساب کاربری و مدارک انتخاب‌شده ثبت شد.' : 'پرونده راننده و حساب کاربری در انتظار تأیید ایجاد شد.');
      }
      setCreated(result);
      onCreated(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت راننده انجام نشد.');
    } finally {
      setBusy(false);
    }
  }

  async function copyActivationCode() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.activation_code);
      onNotify('کد فعال‌سازی کپی شد.');
    } catch {
      onNotify('کپی خودکار ممکن نشد؛ کد را انتخاب و کپی کنید.', 'error');
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/50 p-4" onClick={() => !busy && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="single-driver-title" className="panel max-h-[92vh] w-full max-w-xl overflow-y-auto" onClick={event => event.stopPropagation()}>
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 id="single-driver-title" className="text-lg font-bold">{created ? 'ثبت راننده انجام شد' : 'افزودن تکی راننده'}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} aria-label="بستن"><X size={16}/></button>
        </header>
        {created ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <p className="flex items-center gap-2 font-bold"><Check size={17}/> پرونده و حساب راننده ایجاد شد.</p>
              <p className="mt-2">نام: {created.name}</p>
              <p dir="ltr" className="mt-1 text-right">موبایل: {created.phone}</p>
              <p className="mt-1">حساب تا زمان تأیید سازمان فعال نخواهد شد.</p>
            </div>
            <label className="field-wrap">
              <span>کد فعال‌سازی یک‌بارمصرف — محرمانه تحویل راننده شود</span>
              <input className="field-input text-center font-bold tracking-widest" dir="ltr" readOnly value={created.activation_code} onFocus={event => event.currentTarget.select()}/>
            </label>
            <p className="text-xs text-ink-600">اعتبار تا: {new Date(created.expires_at).toLocaleString('fa-IR')}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => void copyActivationCode()}><Copy size={16}/> کپی کد فعال‌سازی</button>
              <button type="button" className="btn btn-secondary" onClick={onClose}>بستن</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">نام و نام خانوادگی
              <input required maxLength={100} className="field-input" value={name} onChange={e => setName(e.target.value)}/>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">نام راننده کمکی (اختیاری)
              <input maxLength={100} className="field-input" value={auxiliaryDriverName} onChange={e => setAuxiliaryDriverName(e.target.value)}/>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-600">کد ملی
              <input required inputMode="numeric" maxLength={10} dir="ltr" className="field-input" value={nationalCode} onChange={e => setNationalCode(e.target.value)}/>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-600">شماره موبایل
              <input required inputMode="tel" dir="ltr" className="field-input" value={phone} onChange={e => setPhone(e.target.value)}/>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">شماره پلاک
              <PlateInput id="single-driver-plate" value={plate} onChange={setPlate} required/>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-600">نوع / مدل خودرو
              <input required maxLength={100} className="field-input" value={model} onChange={e => setModel(e.target.value)}/>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-600">ردیف تاکسی
              <input required maxLength={20} className="field-input" value={row} onChange={e => setRow(e.target.value)}/>
            </label>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <label className="text-xs text-ink-600" htmlFor="single-driver-photo">عکس پرسنلی راننده (JPG / PNG / WebP، حداکثر ۵ مگابایت)</label>
              <input id="single-driver-photo" type="file" accept="image/jpeg,image/png,image/webp" className="field-input" onChange={event => {
                const file = event.target.files?.[0] ?? null;
                const validation = validateDriverPhoto(file);
                if (validation) { setDriverPhoto(null); setError(validation); event.target.value = ''; return; }
                setError(null);
                setDriverPhoto(file);
              }}/>
              {driverPhoto && <p className="text-xs text-ink-600">عکس انتخاب‌شده: {driverPhoto.name}</p>}
              <label className="text-xs text-ink-600" htmlFor="single-driver-document-type">نوع مدارک پیوست</label>
              <select id="single-driver-document-type" className="field-input" value={documentType} onChange={e => setDocumentType(e.target.value as ArchiveDocumentType)}>
                {ARCHIVE_DOCUMENT_TYPES.filter(type => ['identity','license','vehicle_card','insurance','other'].includes(type)).map(type => <option key={type} value={type}>{ARCHIVE_DOCUMENT_TYPE_LABELS[type]}</option>)}
              </select>
              <label className="text-xs text-ink-600" htmlFor="single-driver-documents">بارگذاری مدارک راننده (اختیاری؛ PDF/JPG/PNG، حداکثر ۱۰ مگابایت برای هر فایل)</label>
              <input id="single-driver-documents" type="file" multiple accept="application/pdf,image/jpeg,image/png" className="field-input" onChange={e => setFiles(Array.from(e.target.files ?? []))}/>
              {files.length > 0 && <p className="text-xs text-ink-600">{files.length} فایل انتخاب شده: {files.map(file => file.name).join('، ')}</p>}
            </div>
            <p className="text-xs leading-6 text-ink-500 sm:col-span-2">پس از ثبت، کد فعال‌سازی یک‌بارمصرف نمایش داده می‌شود. حساب راننده تا زمان بررسی و تأیید سازمان فعال نخواهد شد. مدارک به پرونده راننده در بایگانی پیوست می‌شوند.</p>
            {error && <p className="text-sm text-error-500 sm:col-span-2">{error}</p>}
            <div className="flex gap-2 sm:col-span-2">
              <button type="submit" className="btn" disabled={busy}><UserPlus size={16}/>{busy ? 'در حال ثبت و بارگذاری…' : 'ثبت راننده و مدارک'}</button>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>انصراف</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
