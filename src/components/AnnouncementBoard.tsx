import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FileText, Megaphone, Paperclip, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import { formatMessageDateTime } from '@/lib/messages';

type Props = {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};
type Announcement = {
  id: string;
  title: string;
  category: string;
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  published_at: string | null;
  created_at: string;
};
type AnnouncementView = Announcement & { attachmentUrl: string | null };

const CATEGORIES = ['بخشنامه', 'مصوبه', 'لیست کرایه', 'اطلاعیه', 'سایر'];
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export default function AnnouncementBoard({ profile, onNotify }: Props) {
  const canManage = profile.role === 'manager' || profile.role === 'admin';
  const isDriver = profile.role === 'driver';
  const [items, setItems] = useState<AnnouncementView[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('بخشنامه');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('organization_announcements')
      .select('id,title,category,body,attachment_path,attachment_name,published_at,created_at')
      .order('published_at', { ascending: false });
    if (isDriver) query = query.eq('status', 'published');
    const { data, error } = await query;
    if (error) {
      onNotify('اعلان‌ها دریافت نشدند؛ پس از نصب تغییر پایگاه داده دوباره تلاش کنید.', 'error');
      setItems([]);
      setLoading(false);
      return;
    }
    const rows = (data ?? []) as Announcement[];
    const views = await Promise.all(rows.map(async row => {
      if (!row.attachment_path) return { ...row, attachmentUrl: null };
      const { data: signed } = await supabase.storage.from('organization-announcements')
        .createSignedUrl(row.attachment_path, 3600, { download: row.attachment_name ?? true });
      return { ...row, attachmentUrl: signed?.signedUrl ?? null };
    }));
    setItems(views);
    setLoading(false);
  }, [isDriver, onNotify]);

  useEffect(() => { void load(); }, [load]);

  function resetForm() {
    setTitle(''); setCategory('بخشنامه'); setBody(''); setFile(null); setComposing(false);
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !title.trim() || !body.trim()) return;
    if (file && (!ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_SIZE)) {
      onNotify('فایل باید PDF، تصویر، Word یا Excel و حداکثر ۲۰ مگابایت باشد.', 'error');
      return;
    }
    setBusy(true);
    let attachmentPath: string | null = null;
    if (file) {
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'file';
      attachmentPath = `${profile.user_id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('organization-announcements')
        .upload(attachmentPath, file, { contentType: file.type, upsert: false });
      if (uploadError) {
        setBusy(false);
        onNotify('بارگذاری فایل انجام نشد؛ دسترسی یا اندازه فایل را بررسی کنید.', 'error');
        return;
      }
    }
    const { error } = await supabase.from('organization_announcements').insert({
      title: title.trim(), category, body: body.trim(),
      attachment_path: attachmentPath, attachment_name: file?.name ?? null,
      status: 'published', created_by: profile.user_id,
      published_by: profile.user_id, published_at: new Date().toISOString(),
    });
    if (error) {
      if (attachmentPath) await supabase.storage.from('organization-announcements').remove([attachmentPath]);
      setBusy(false);
      onNotify('انتشار اعلان انجام نشد.', 'error');
      return;
    }
    setBusy(false);
    resetForm();
    onNotify('اعلان با موفقیت منتشر شد.');
    await load();
  }

  async function remove(item: AnnouncementView) {
    if (!canManage || !window.confirm(`«${item.title}» حذف شود؟ این اقدام برای رانندگان نیز قابل بازگشت نیست.`)) return;
    setBusy(true);
    const { error } = await supabase.from('organization_announcements').delete().eq('id', item.id);
    if (error) {
      setBusy(false);
      onNotify('حذف اعلان انجام نشد.', 'error');
      return;
    }
    if (item.attachment_path) {
      const { error: fileError } = await supabase.storage.from('organization-announcements').remove([item.attachment_path]);
      if (fileError) onNotify('اعلان حذف شد، اما پاک‌سازی فایل پیوست کامل نشد.', 'error');
    }
    setBusy(false);
    onNotify('اعلان حذف شد.');
    await load();
  }

  return (
    <section className="flex flex-col gap-5" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold"><Megaphone size={19}/> اعلان‌ها و اطلاعیه‌های سازمان</h2>
          <p className="mt-1 text-sm text-ink-600">بخشنامه‌ها، مصوبات، فهرست کرایه و سایر اطلاعیه‌های رسمی</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={16}/> به‌روزرسانی</button>
          {canManage && <button type="button" className="btn" onClick={() => setComposing(v => !v)}><Megaphone size={16}/> انتشار اعلان</button>}
        </div>
      </header>

      {composing && canManage && <form onSubmit={publish} className="panel flex flex-col gap-3">
        <h3 className="font-bold">انتشار اطلاعیه جدید</h3>
        <label className="field-wrap"><span>عنوان</span><input className="field-input" maxLength={180} required value={title} onChange={e=>setTitle(e.target.value)} placeholder="مثلاً بخشنامه جدید نرخ کرایه" /></label>
        <label className="field-wrap"><span>نوع اعلان</span><select className="field-input" value={category} onChange={e=>setCategory(e.target.value)}>{CATEGORIES.map(value=><option key={value}>{value}</option>)}</select></label>
        <label className="field-wrap"><span>متن / توضیحات</span><textarea className="field-input min-h-32" maxLength={12000} required value={body} onChange={e=>setBody(e.target.value)} placeholder="متن اطلاعیه را وارد کنید…" /></label>
        <label className="field-wrap"><span>پیوست اختیاری (PDF، تصویر، Word یا Excel؛ حداکثر ۲۰ مگابایت)</span><input className="field-input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx" onChange={e=>setFile(e.target.files?.[0] ?? null)} /></label>
        {file && <p className="text-xs text-ink-600">فایل انتخاب‌شده: {file.name}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn" type="submit" disabled={busy || !title.trim() || !body.trim()}><UploadCloud size={16}/>{busy?'در حال انتشار…':'انتشار برای رانندگان و کارکنان'}</button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={resetForm}>انصراف</button>
        </div>
      </form>}

      {loading && <p className="py-12 text-center text-ink-600">در حال دریافت اعلان‌ها…</p>}
      {!loading && items?.length === 0 && <div className="panel py-12 text-center text-ink-600">هنوز اطلاعیه‌ای منتشر نشده است.</div>}
      {!loading && !!items?.length && <div className="grid gap-3 md:grid-cols-2">
        {items.map(item=><article key={item.id} className="panel flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">{item.category}</span>
            <time className="text-xs text-ink-500">{item.published_at ? formatMessageDateTime(item.published_at) : '—'}</time>
          </div>
          <h3 className="font-bold">{item.title}</h3>
          <p className="whitespace-pre-wrap text-sm leading-7">{item.body}</p>
          {item.attachment_path && <div className="flex items-center gap-2 border-t border-ink-100 pt-3">
            <Paperclip size={15}/>
            {item.attachmentUrl ? <a className="text-sm font-semibold text-brand-700 underline" href={item.attachmentUrl} target="_blank" rel="noreferrer">{item.attachment_name ?? 'دریافت پیوست'}</a> : <span className="text-xs text-error-500">دریافت پیوست در دسترس نیست</span>}
          </div>}
          {canManage && <div className="flex justify-end border-t border-ink-100 pt-2">
            <button type="button" className="btn-tiny btn-tiny-danger" disabled={busy} onClick={()=>void remove(item)}><Trash2 size={13}/> حذف اعلان</button>
          </div>}
        </article>)}
      </div>}
      {!isDriver && !canManage && <p className="text-xs text-ink-500">این بخش برای مشاهده اطلاعیه‌های منتشرشده است.</p>}
    </section>
  );
}
