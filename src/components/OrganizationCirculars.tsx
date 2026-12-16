import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, FileText, RefreshCw, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toStorageProxyUrl } from '@/lib/storageProxy';
import type { Profile } from '@/lib/staff';

type Circular = {
  id: string;
  title: string;
  description: string | null;
  file_path: string;
  file_name: string;
  uploaded_by: string;
  created_at: string;
};

const BUCKET = 'organization-circulars';
const MAX_FILE_SIZE = 40 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
]);

export default function OrganizationCirculars({ profile, onNotify }: {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}) {
  const [items, setItems] = useState<Circular[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('organization_circulars')
      .select('id,title,description,file_path,file_name,uploaded_by,created_at')
      .order('created_at', { ascending: false });
    if (error) onNotify('دریافت بخشنامه‌ها انجام نشد؛ دسترسی و اتصال را بررسی کنید.', 'error');
    else setItems((data ?? []) as Circular[]);
    setLoading(false);
  }, [onNotify]);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.role !== 'admin') return;
    if (!title.trim() || !file) {
      onNotify('عنوان و فایل بخشنامه را انتخاب کنید.', 'error');
      return;
    }
    if (!ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_SIZE) {
      onNotify('نوع فایل پشتیبانی نمی‌شود یا حجم آن بیشتر از ۴۰ مگابایت است.', 'error');
      return;
    }
    setBusy(true);
    const safeName = file.name.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'circular';
    const path = `${profile.user_id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (uploadError) {
      setBusy(false);
      onNotify(`بارگذاری فایل انجام نشد: ${uploadError.message}`, 'error');
      return;
    }
    const { error: insertError } = await supabase.from('organization_circulars').insert({
      title: title.trim(),
      description: description.trim() || null,
      file_path: path,
      file_name: file.name,
      uploaded_by: profile.user_id,
    });
    if (insertError) {
      await supabase.storage.from(BUCKET).remove([path]);
      setBusy(false);
      onNotify(`ثبت بخشنامه انجام نشد: ${insertError.message}`, 'error');
      return;
    }
    setTitle('');
    setDescription('');
    setFile(null);
    const picker = document.getElementById('organization-circular-file') as HTMLInputElement | null;
    if (picker) picker.value = '';
    setBusy(false);
    onNotify('بخشنامه با موفقیت بارگذاری و ثبت شد.');
    await load();
  }

  async function open(item: Circular) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(item.file_path, 180);
    if (error || !data?.signedUrl) {
      onNotify('بازکردن فایل بخشنامه ممکن نشد؛ فایل یا دسترسی آن را بررسی کنید.', 'error');
      return;
    }
    const proxyUrl = toStorageProxyUrl(data.signedUrl);
    if (!proxyUrl) {
      onNotify('مسیر امن دریافت فایل در دسترس نیست.', 'error');
      return;
    }
    window.open(proxyUrl, '_blank', 'noopener,noreferrer');
  }

  async function remove(item: Circular) {
    if (profile.role !== 'admin' || !window.confirm(`بخشنامه «${item.title}» حذف شود؟`)) return;
    setBusy(true);
    const { error: rowError } = await supabase.from('organization_circulars').delete().eq('id', item.id);
    if (rowError) {
      setBusy(false);
      onNotify(`حذف بخشنامه انجام نشد: ${rowError.message}`, 'error');
      return;
    }
    const { error: fileError } = await supabase.storage.from(BUCKET).remove([item.file_path]);
    setBusy(false);
    onNotify(fileError ? 'رکورد بخشنامه حذف شد، اما پاک‌سازی فایل نیازمند بررسی مدیر فنی است.' : 'بخشنامه حذف شد.', fileError ? 'error' : 'success');
    await load();
  }

  return (
    <section className="panel flex flex-col gap-4" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">بخشنامه‌ها و اطلاعیه‌های سازمان</h3>
          <p className="mt-1 text-xs text-ink-600">فایل‌ها در مخزن خصوصی ذخیره می‌شوند و فقط کاربران مجاز می‌توانند آن‌ها را مشاهده کنند.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} /> تازه‌سازی
        </button>
      </div>
      {profile.role === 'admin' && (
        <form onSubmit={submit} className="grid gap-3 rounded-xl border border-ink-100 p-3">
          <label className="flex flex-col gap-1 text-xs text-ink-600">عنوان بخشنامه
            <input className="field-input" value={title} onChange={event => setTitle(event.target.value)} maxLength={240} required />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">توضیحات (اختیاری)
            <textarea className="field-input" value={description} onChange={event => setDescription(event.target.value)} rows={2} maxLength={2000} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">انتخاب فایل (PDF، تصویر، Word، Excel، PowerPoint یا TXT؛ حداکثر ۴۰ مگابایت)
            <input id="organization-circular-file" className="field-input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" onChange={event => setFile(event.target.files?.[0] ?? null)} required />
          </label>
          <button type="submit" className="btn self-start" disabled={busy || !file || !title.trim()}>
            <Upload size={15} /> {busy ? 'در حال بارگذاری…' : 'بارگذاری و ثبت بخشنامه'}
          </button>
        </form>
      )}
      {loading ? <p className="py-4 text-center text-sm text-ink-600">در حال دریافت فهرست…</p> : items.length === 0 ? (
        <p className="text-sm text-ink-600">هنوز بخشنامه‌ای ثبت نشده است.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map(item => (
            <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-100 p-3">
              <div className="flex min-w-0 items-center gap-2">
                <FileText size={18} className="shrink-0 text-brand-700" />
                <div className="min-w-0">
                  <p className="font-semibold">{item.title}</p>
                  <p className="mt-1 text-xs text-ink-500">{item.file_name} · {new Date(item.created_at).toLocaleDateString('fa-IR')}</p>
                  {item.description && <p className="mt-1 text-xs text-ink-600">{item.description}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className="btn-tiny" onClick={() => void open(item)}><ExternalLink size={13} /> مشاهده / دریافت</button>
                {profile.role === 'admin' && <button type="button" className="btn-tiny text-error-600" disabled={busy} onClick={() => void remove(item)}><Trash2 size={13} /> حذف</button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
