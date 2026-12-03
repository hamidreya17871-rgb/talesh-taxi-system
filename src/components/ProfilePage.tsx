import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Camera, CheckCircle2, KeyRound, PenLine, Phone, ShieldCheck, UserRound } from 'lucide-react';
import PasswordChangeModal from '@/components/PasswordChangeModal';
import ProfileSignatureModal from '@/components/ProfileSignatureModal';
import { formatPersianDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { ROLE_LABELS, type Profile } from '@/lib/staff';

type Props = { profile: Profile };

export default function ProfilePage({ profile }: Props) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signature, setSignature] = useState(profile.signature_data_url ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    void (async () => {
      const { data, error } = await supabase.from('profile_photos').select('storage_path').eq('user_id', profile.user_id).maybeSingle();
      if (!active || error || !data?.storage_path) return;
      const { data: blob, error: downloadError } = await supabase.storage.from('driver-avatars').download(data.storage_path);
      if (!active || downloadError || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setAvatarUrl(objectUrl);
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [profile.user_id]);

  async function uploadAvatar(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      window.alert('فقط تصویر JPG، PNG یا WebP مجاز است.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      window.alert('حجم تصویر نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }
    setAvatarBusy(true);
    try {
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
      const { data: previousPhoto } = await supabase.from('profile_photos').select('storage_path').eq('user_id', profile.user_id).maybeSingle();
      const path = profile.user_id + '/profile-' + Date.now() + '.' + extension;
      const { error: uploadError } = await supabase.storage.from('driver-avatars').upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false });
      if (uploadError) throw uploadError;
      const { error: saveError } = await supabase.from('profile_photos').upsert({
        user_id: profile.user_id,
        driver_id: profile.driver_id,
        storage_path: path,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
      if (saveError) {
        await supabase.storage.from('driver-avatars').remove([path]);
        throw saveError;
      }
      if (previousPhoto?.storage_path && previousPhoto.storage_path !== path) {
        // Remove the previous private image only after the new metadata is saved.
        await supabase.storage.from('driver-avatars').remove([previousPhoto.storage_path]);
      }
      const { data: blob, error: downloadError } = await supabase.storage.from('driver-avatars').download(path);
      if (downloadError || !blob) throw downloadError ?? new Error('تصویر بارگذاری شد اما دریافت آن ممکن نشد.');
      setAvatarUrl(previous => {
        if (previous?.startsWith('blob:')) URL.revokeObjectURL(previous);
        return URL.createObjectURL(blob);
      });
      window.dispatchEvent(new Event('profile-photo-updated'));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'بارگذاری تصویر انجام نشد. دوباره تلاش کنید.');
    } finally {
      setAvatarBusy(false);
      if (avatarInput.current) avatarInput.current.value = '';
    }
  }


  const details = [
    { label: 'نام و نام خانوادگی', value: profile.full_name, icon: UserRound },
    { label: 'شماره همراه', value: profile.phone || 'ثبت نشده', icon: Phone },
    { label: 'نقش کاربری', value: ROLE_LABELS[profile.role], icon: ShieldCheck },
    { label: 'وضعیت حساب', value: profile.is_active && profile.approval_status === 'approved' ? 'فعال و تأییدشده' : 'نیازمند بررسی', icon: CheckCircle2 },
    { label: 'تاریخ ایجاد حساب', value: formatPersianDate(profile.created_at), icon: CalendarDays },
  ];

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-5" dir="rtl">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-white to-brand-50 p-5">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => avatarInput.current?.click()} disabled={avatarBusy} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-brand-200 bg-brand-50 text-brand-700">
            {avatarUrl ? <img src={avatarUrl} alt="تصویر پروفایل" className="h-full w-full object-cover"/> : <UserRound className="mx-auto" size={30}/>}
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/55 py-1 text-[10px] text-white"><Camera size={11}/>{avatarBusy ? 'در حال بارگذاری' : 'تغییر عکس'}</span>
          </button>
          <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={event => void uploadAvatar(event.target.files?.[0])}/>
          <input id="profile-camera-input" type="file" accept="image/jpeg,image/png,image/webp" capture="user" className="hidden" onChange={event => void uploadAvatar(event.target.files?.[0])}/>
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold text-brand-900">پروفایل کاربری</h2>
            <p className="mt-1 text-sm text-ink-600">{profile.full_name} · {ROLE_LABELS[profile.role]}</p>
          </div>
        </div>
      </header>

      <section className="panel flex flex-col gap-2 p-5">
        <h3 className="font-bold">تصویر شناسایی</h3>
        <p className="text-sm text-ink-600">یک عکس واضح از چهره خود ثبت کنید تا مدیران و کارشناسان سازمان بتوانند شما را در پرونده رانندگان شناسایی کنند. تصویر فقط برای کاربران مجاز داخل سامانه قابل مشاهده است.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn self-start" onClick={() => document.getElementById('profile-camera-input')?.click()} disabled={avatarBusy}><Camera size={15}/>{avatarBusy ? 'در حال بارگذاری…' : 'عکس گرفتن با دوربین'}</button>
          <button type="button" className="btn btn-secondary self-start" onClick={() => avatarInput.current?.click()} disabled={avatarBusy}>{avatarUrl ? 'انتخاب عکس از گالری' : 'انتخاب فایل عکس'}</button>
        </div>
        <p className="text-xs text-ink-500">در تلفن همراه، گزینه دوربین دوربین جلو را باز می‌کند؛ در صورت پشتیبانی مرورگر. عکس انتخابی فقط پس از بارگذاری موفق جایگزین تصویر قبلی می‌شود.</p>
      </section>

      <section className="panel p-5">
        <h3 className="mb-4 font-bold">مشخصات حساب</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {details.map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex min-w-0 items-center gap-3 rounded-xl border border-ink-100 bg-ink-50/60 p-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-700"><Icon size={18}/></span>
              <div className="min-w-0"><p className="text-xs text-ink-500">{label}</p><p className="mt-1 break-words text-sm font-semibold">{value}</p></div>
            </div>
          ))}
          {profile.role === 'driver' && profile.driver_id && (
            <div className="rounded-xl border border-ink-100 bg-ink-50/60 p-3"><p className="text-xs text-ink-500">شناسه پرونده راننده</p><p className="mt-1 break-all text-xs font-semibold" dir="ltr">{profile.driver_id}</p></div>
          )}
        </div>
      </section>

      <section className="panel flex flex-col gap-3 p-5">
        <div><h3 className="font-bold">امنیت حساب</h3><p className="mt-1 text-sm text-ink-600">برای حفظ امنیت، رمز عبور خود را محرمانه نگه دارید و در صورت نیاز از این قسمت تغییر دهید.</p></div>
        <button type="button" className="btn self-start" onClick={() => setPasswordOpen(true)}><KeyRound size={16}/> تغییر رمز عبور</button>
      </section>

      {(profile.role === 'admin' || profile.role === 'manager' || profile.role === 'expert') && (
        <section className="panel flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <div><h3 className="font-bold">امضای کاربری</h3><p className="mt-1 text-sm text-ink-600">امضای ذخیره‌شده شما برای گردش و تأیید اسناد سازمانی در دسترس خواهد بود.</p></div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><PenLine size={19}/></span>
          </div>
          {signature ? <img src={signature} alt="امضای ذخیره‌شده کاربر" className="max-h-24 max-w-[260px] rounded-lg border border-ink-100 bg-white object-contain p-2"/> : <p className="rounded-lg bg-gold-50 p-3 text-sm text-gold-800">هنوز امضایی ثبت نشده است.</p>}
          <button type="button" className="btn self-start" onClick={() => setSignatureOpen(true)}><PenLine size={16}/>{signature ? 'طراحی یا تغییر امضا' : 'طراحی و ثبت امضا'}</button>
        </section>
      )}

      {passwordOpen && <PasswordChangeModal onClose={() => setPasswordOpen(false)} />}
      {signatureOpen && <ProfileSignatureModal profile={{ ...profile, signature_data_url: signature }} onClose={() => setSignatureOpen(false)} onSaved={setSignature}/>}
    </section>
  );
}
