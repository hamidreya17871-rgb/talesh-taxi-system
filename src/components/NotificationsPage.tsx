import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Bell, BookOpen, FileText, MessageSquare, RefreshCw, Trash2, Upload, ExternalLink } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import StaffMessagesPage from '@/components/StaffMessagesPage';
import DriverMessagesPage from '@/components/DriverMessagesPage';
import RecordsPage from '@/components/RecordsPage';
import type { FleetRecord } from '@/lib/fleetConfig';
import type { Profile } from '@/lib/staff';

type Circular = { id: string; title: string; description: string | null; file_path: string; file_name: string; created_at: string };
type Notification = { id: string; title: string; body: string; created_at: string; read_at: string | null; notification_type: string; letter_id: string | null };
type Props = {
  profile: Profile;
  drivers: FleetRecord[];
  reminders: FleetRecord[];
  onCreateReminder: () => void;
  onEditReminder: (record: FleetRecord) => void;
  onDeleteReminder: (record: FleetRecord) => void;
  onReviewReminder: (record: FleetRecord) => void;
  onExportReminders: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  onSignatureInboxClick: () => void;
};
type Tab = 'announcements' | 'reminders' | 'circulars' | 'messages';

export default function NotificationsPage(props: Props) {
  const { profile, drivers, reminders, onNotify } = props;
  const [tab, setTab] = useState<Tab>(() => profile.role === 'driver' ? 'messages' : 'announcements');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [circulars, setCirculars] = useState<Circular[]>([]);
  const [loading, setLoading] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const [circularError, setCircularError] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [deletingNotificationId, setDeletingNotificationId] = useState<string | null>(null);
  const isSystemAdmin = profile.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    const [noticeResult, circularResult] = await Promise.all([
      supabase.from('staff_notifications').select('id,title,body,created_at,read_at,notification_type,letter_id').order('created_at', { ascending: false }).limit(100),
      supabase.from('organization_circulars').select('id,title,description,file_path,file_name,created_at').order('created_at', { ascending: false }),
    ]);
    if (noticeResult.error) setNotificationError('دریافت اعلان‌ها انجام نشد؛ دسترسی جدول اعلان‌ها و اتصال سرور بررسی شود.');
    else { setNotifications((noticeResult.data ?? []) as Notification[]); setNotificationError(''); }
    if (circularResult.error) setCircularError('دریافت بخشنامه‌ها انجام نشد؛ ساختار پایگاه داده و دسترسی فایل‌ها بررسی شود.');
    else { setCirculars((circularResult.data ?? []) as Circular[]); setCircularError(''); }
    setLoading(false);
  }, [onNotify]);

  useEffect(() => { void load(); }, [load]);

  async function deleteNotification(item: Notification) {
    if (!window.confirm('این اعلان حذف شود؟')) return;
    setDeletingNotificationId(item.id);
    const { data, error } = await supabase.from('staff_notifications').delete().eq('id', item.id).select('id').maybeSingle();
    setDeletingNotificationId(null);
    if (error || !data?.id) { onNotify('حذف اعلان انجام نشد؛ دسترسی حساب کاربری را بررسی کنید.', 'error'); return; }
    setNotifications(rows => rows.filter(row => row.id !== item.id));
    onNotify('اعلان حذف شد.');
  }

  async function markRead(item: Notification) {
    if (!item.read_at) {
      const now = new Date().toISOString();
      const { error } = await supabase.from('staff_notifications').update({ read_at: now }).eq('id', item.id);
      if (!error) setNotifications(rows => rows.map(row => row.id === item.id ? { ...row, read_at: now } : row));
    }
  }

  async function uploadCircular(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !file) {
      onNotify('عنوان بخشنامه و فایل آن را انتخاب کنید.', 'error');
      return;
    }
    const mimeByExtension: Record<string, string> = {
      pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
      doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      txt: 'text/plain',
    };
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const contentType = mimeByExtension[extension];
    if (file.size > 40 * 1024 * 1024 || !contentType || (file.type && file.type !== contentType && file.type !== 'application/octet-stream')) {
      onNotify('نوع فایل پشتیبانی نمی‌شود یا حجم آن بیش از ۴۰ مگابایت است.', 'error');
      return;
    }
    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      const safeName = file.name.replace(/[^\w.\-\u0600-\u06FF]/g, '_');
      const path = `${crypto.randomUUID()}-${safeName}`;
      const upload = await supabase.storage.from('organization-circulars').upload(path, file, { contentType, upsert: false });
      if (upload.error) throw new Error(`بارگذاری فایل ناموفق بود: ${upload.error.message}`);
      uploadedPath = path;
      const insert = await supabase.from('organization_circulars').insert({
        title: title.trim(), description: description.trim() || null, file_path: path, file_name: file.name,
      }).select('id').single();
      if (insert.error || !insert.data?.id) {
        throw new Error(`ثبت مشخصات بخشنامه ناموفق بود: ${insert.error?.message ?? 'شناسه ثبت‌شده دریافت نشد'}`);
      }
      setTitle('');
      setDescription('');
      setFile(null);
      const input = document.getElementById('circular-file') as HTMLInputElement | null;
      if (input) input.value = '';
      uploadedPath = null;
      onNotify('بخشنامه با موفقیت بارگذاری شد.');
      void load();
    } catch (error) {
      if (uploadedPath) await supabase.storage.from('organization-circulars').remove([uploadedPath]);
      onNotify(error instanceof Error ? error.message : 'بارگذاری بخشنامه انجام نشد؛ اتصال و دسترسی مدیر را بررسی کنید.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function openCircular(item: Circular) {
    const { data, error } = await supabase.storage.from('organization-circulars').createSignedUrl(item.file_path, 300);
    if (error || !data?.signedUrl) {
      onNotify(`بازکردن فایل بخشنامه ممکن نشد: ${error?.message ?? 'نشانی فایل ایجاد نشد'}`, 'error');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function removeCircular(item: Circular) {
    if (!isSystemAdmin || !window.confirm(`بخشنامه «${item.title}» حذف شود؟`)) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from('organization_circulars').delete().eq('id', item.id).select('id').maybeSingle();
      if (error) throw new Error(`حذف بخشنامه از فهرست انجام نشد: ${error.message}`);
      if (!data?.id) throw new Error('بخشنامه حذف نشد؛ دسترسی مدیر یا وضعیت پایگاه داده را بررسی کنید.');
      const storageResult = await supabase.storage.from('organization-circulars').remove([item.file_path]);
      if (storageResult.error) {
        onNotify(`بخشنامه از فهرست حذف شد، اما پاک‌سازی فایل انجام نشد: ${storageResult.error.message}`, 'error');
      } else {
        onNotify('بخشنامه و فایل آن حذف شد.');
      }
      void load();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'حذف بخشنامه انجام نشد.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const tabs: { key: Tab; label: string; icon: typeof Bell }[] = [
    { key: 'announcements', label: 'اعلان‌ها', icon: Bell },
    { key: 'reminders', label: 'یادآوری‌ها', icon: RefreshCw },
    { key: 'circulars', label: 'بخشنامه‌ها', icon: BookOpen },
    { key: 'messages', label: 'پیام‌ها', icon: MessageSquare },
  ];

  return <section className="flex flex-col gap-4" dir="rtl">
    <header>
      <h2 className="text-lg font-bold">{'پیام‌ها، بخشنامه‌ها و یادآوری‌ها'}</h2>
      <p className="mt-1 text-sm text-ink-600">{'پیام‌های سازمان، اطلاعیه‌ها، موعدهای پیگیری و بخشنامه‌های رسمی در این صفحه قرار دارند؛ مکاتبات در بخش جداگانه مدیریت می‌شود.'}</p>
    </header>
    <div className="flex flex-wrap gap-2 rounded-xl border border-ink-200 bg-white p-2">
      {tabs.map(({ key, label, icon: Icon }) => <button key={key} type="button" onClick={() => setTab(key)}
        className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${tab === key ? 'bg-brand-700 font-bold text-white' : 'text-ink-700 hover:bg-ink-50'}`}>
        <Icon size={16}/>{label}
      </button>)}
    </div>

    {tab === 'announcements' && <div className="flex flex-col gap-3">
      <div className="flex justify-end"><button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/>به‌روزرسانی</button></div>
      {notificationError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{notificationError}</p>}
      {loading && notifications.length === 0 && <p className="py-10 text-center text-sm text-ink-500">در حال دریافت اعلان‌ها…</p>}
      {!loading && !notificationError && notifications.length === 0 && <div className="panel text-center text-sm text-ink-500">اعلانی برای نمایش وجود ندارد.</div>}
      {notifications.map(item => <article key={item.id} className={item.read_at ? 'panel flex flex-col gap-2' : 'panel flex flex-col gap-2 border-r-4 border-r-gold-400'}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{item.title}</h3><time className="text-xs text-ink-500">{new Date(item.created_at).toLocaleString('fa-IR')}</time></div>
        <p className="whitespace-pre-line text-sm leading-7 text-ink-700">{item.body}</p>
        {['manager', 'admin'].includes(profile.role) && item.notification_type === 'letter_referral' && item.title === 'نامه در انتظار امضای مدیر' && (
          <button type="button" className="btn self-start" onClick={() => { void markRead(item); props.onSignatureInboxClick(); }}><FileText size={14} /> ورود به کارتابل امضای مدیر</button>
        )}
        <div className="flex flex-wrap gap-2">
          {!item.read_at && <button type="button" className="btn-tiny self-start" onClick={() => void markRead(item)}>علامت‌گذاری به‌عنوان خوانده‌شده</button>}
          <button type="button" className="btn-tiny btn-tiny-danger self-start" disabled={deletingNotificationId === item.id} onClick={() => void deleteNotification(item)}><Trash2 size={13}/>{deletingNotificationId === item.id ? 'در حال حذف…' : 'حذف اعلان'}</button>
        </div>
      </article>)}
    </div>}

    {tab === 'reminders' && <RecordsPage entity="reminders" records={reminders}
      readOnly={profile.role === 'driver'}
      onCreate={props.onCreateReminder} onEdit={props.onEditReminder} onDelete={props.onDeleteReminder}
      onReview={props.onReviewReminder} onExport={props.onExportReminders}/>}

    {tab === 'circulars' && <div className="flex flex-col gap-4">
      {isSystemAdmin && <form className="panel flex flex-col gap-3" onSubmit={uploadCircular}>
        <div className="flex items-center gap-2"><Upload size={18} className="text-brand-600"/><h3 className="font-bold">بارگذاری بخشنامه جدید</h3></div>
        <label className="flex flex-col gap-1 text-sm">عنوان بخشنامه<input className="field-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required/></label>
        <label className="flex flex-col gap-1 text-sm">توضیحات (اختیاری)<textarea className="field-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} maxLength={2000}/></label>
        <label className="flex flex-col gap-1 text-sm">فایل بخشنامه (PDF، تصویر، Word، Excel، PowerPoint یا متن؛ حداکثر ۴۰ مگابایت)<input id="circular-file" className="field-input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,application/pdf,image/jpeg,image/png,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain" onChange={e => setFile(e.target.files?.[0] ?? null)} required/></label>
        <button type="submit" className="btn self-start" disabled={busy}><Upload size={15}/>{busy ? 'در حال بارگذاری…' : 'بارگذاری و انتشار'}</button>
      </form>}
      <div className="flex items-center justify-between gap-2"><h3 className="font-bold">بخشنامه‌های منتشرشده</h3><button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/>به‌روزرسانی</button></div>
      {circularError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{circularError}</p>}
      {!circularError && circulars.length === 0 && <div className="panel text-center text-sm text-ink-500">هنوز بخشنامه‌ای بارگذاری نشده است.</div>}
      {circulars.map(item => <article key={item.id} className="panel flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3"><FileText size={22} className="shrink-0 text-brand-600"/><div className="min-w-0"><h4 className="font-bold">{item.title}</h4>{item.description && <p className="mt-1 text-sm text-ink-600">{item.description}</p>}<p className="mt-1 text-xs text-ink-500">{item.file_name} · {new Date(item.created_at).toLocaleDateString('fa-IR')}</p></div></div>
        <div className="flex shrink-0 gap-2"><button type="button" className="btn btn-secondary" onClick={() => void openCircular(item)}><ExternalLink size={14}/>مشاهده فایل</button>
          {isSystemAdmin && <button type="button" className="btn-tiny btn-tiny-danger" disabled={busy} onClick={() => void removeCircular(item)}><Trash2 size={14}/>حذف</button>}
        </div>
      </article>)}
    </div>}

    {tab === 'messages' && (profile.role === 'driver'
      ? <DriverMessagesPage driverId={profile.driver_id} profile={profile} onNotify={onNotify}/>
      : <StaffMessagesPage drivers={drivers} canDelete={isSystemAdmin || profile.role === 'manager'} onNotify={onNotify}/>)}
  </section>;
}
