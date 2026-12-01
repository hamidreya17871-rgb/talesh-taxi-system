import { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, CalendarDays, Users, Car, BadgeCheck, FileText, Flag, MessageSquare, Archive, UserCog, Settings, Bell, UserCircle, Clock3, Newspaper, MoonStar, ExternalLink, Settings2 } from 'lucide-react';
import OrganizationContactCard from '@/components/OrganizationContactCard';
import DashboardStats from '@/components/DashboardStats';
import Notice from '@/components/Notice';
import ExpertsPanel from '@/components/ExpertsPanel';
import StatusBadge from '@/components/StatusBadge';
import { ENTITY_KEYS, entityConfigs, type FleetData, type PageKey } from '@/lib/fleetConfig';
import { LICENSE_PENDING_STATUS } from '@/lib/driverLicenses';
import { buildFleetStats } from '@/lib/fleetStats';
import { formatNumber, formatPersianDate, isPastDate } from '@/lib/format';
import { LEAVE_STATUS_LABELS, type LeaveRequest } from '@/lib/leave';
import { supabase } from '@/lib/supabase';

type DashboardProps = {
  data: FleetData;
  isManager: boolean;
  canInspect: boolean;
  onNavigate: (page: PageKey) => void;
};

const quickActions: { page: PageKey; title: string; description: string; icon: typeof UserPlus; emphasis?: boolean }[] = [
  { page: 'requests', title: 'ثبت‌نام جدید', description: 'مشاهده و بررسی درخواست‌های ثبت‌نام', icon: UserPlus, emphasis: true },
  { page: 'leave', title: 'درخواست‌های مرخصی', description: 'ثبت درخواست و پیگیری مرخصی‌ها', icon: CalendarDays, emphasis: true },
  { page: 'drivers', title: 'مالکان خودرو', description: 'پرونده مالکان و رانندگان', icon: Users },
  { page: 'vehicles', title: 'خودروها', description: 'مشاهده و مدیریت ناوگان', icon: Car },
  { page: 'licenses', title: 'صدور پروانه', description: 'پروانه‌ها و مدارک تمدید', icon: BadgeCheck },
  { page: 'violations', title: 'کمیته انضباطی', description: 'سوابق تخلفات و رسیدگی‌ها', icon: Flag },
  { page: 'messages', title: 'پیام‌ها و یادآوری‌ها', description: 'اعلان‌ها و پیگیری موعدها', icon: MessageSquare },
  { page: 'secretariat', title: 'دبیرخانه', description: 'ثبت و پیگیری مکاتبات اداری', icon: FileText },
  { page: 'archive', title: 'بایگانی', description: 'دسترسی به اسناد و سوابق', icon: Archive },
  { page: 'profile', title: 'پروفایل من', description: 'مشاهده اطلاعات حساب کاربری', icon: UserCircle },
  { page: 'users', title: 'مدیریت کاربران', description: 'مدیریت حساب‌ها و دسترسی‌ها', icon: UserCog },
  { page: 'settings', title: 'پشتیبان‌گیری', description: 'تهیه و بازیابی نسخه پشتیبان', icon: Settings },
  { page: 'reminders', title: 'یادآوری‌ها', description: 'موعدهای مهم سازمان', icon: Bell },
];


function DailyInfoPanel() {
  const [now, setNow] = useState(() => new Date());
  const [source, setSource] = useState(() => localStorage.getItem('talesh-news-source') || 'https://www.shahrekhabar.com/');
  const [customSource, setCustomSource] = useState('');
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const sources = [
    { label: 'شهرخبر', url: 'https://www.shahrekhabar.com/' },
    { label: 'ایرنا', url: 'https://www.irna.ir/' },
    { label: 'ایسنا', url: 'https://www.isna.ir/' },
    { label: 'مهر', url: 'https://www.mehrnews.com/' },
    { label: 'گیل‌خبر', url: 'https://gilkhabar.ir/' },
  ];
  function chooseSource(url: string) {
    setSource(url);
    localStorage.setItem('talesh-news-source', url);
  }
  return (
    <section className="mb-5 grid grid-cols-[.85fr_1.15fr] gap-4 max-[850px]:grid-cols-1" dir="rtl">
      <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-[#102d50] to-[#1d5970] p-5 text-white shadow-[0_8px_24px_#123b3520]">
        <div className="mb-4 flex items-center justify-between"><span className="text-sm font-extrabold">امروز در تالش</span><Clock3 size={19} className="text-cyan-200" /></div>
        <p className="text-3xl font-black tabular-nums">{now.toLocaleTimeString('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })}</p>
        <p className="mt-2 text-sm text-cyan-100">{now.toLocaleDateString('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3"><MoonStar size={17} className="mb-2 text-amber-200"/><p className="text-xs font-bold">اوقات شرعی</p><p className="mt-1 text-[10px] leading-5 text-cyan-100">برای نمایش دقیق، سرویس معتبر شهر تالش باید متصل شود.</p></div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3"><span className="text-lg">📍</span><p className="mt-1 text-xs font-bold">موقعیت</p><p className="mt-1 text-[10px] text-cyan-100">تالش · استان گیلان</p></div>
        </div>
      </div>
      <div className="rounded-2xl border border-ink-200 bg-white p-5 shadow-[0_5px_20px_#102d500c]">
        <div className="mb-3 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-700"><Newspaper size={18}/></span><div><h3 className="font-extrabold">رسانه و اخبار روز</h3><p className="text-[11px] text-ink-600">انتخاب منبع خبری دلخواه</p></div></div><Settings2 size={18} className="text-ink-500"/></div>
        <label className="mb-2 block text-xs font-bold text-ink-600" htmlFor="talesh-news-source">منبع خبر</label>
        <select id="talesh-news-source" className="field-input !min-h-10 !text-sm" value={source} onChange={event => chooseSource(event.target.value)}>
          {sources.map(item => <option key={item.url} value={item.url}>{item.label}</option>)}
          {!sources.some(item => item.url === source) && <option value={source}>منبع سفارشی</option>}
        </select>
        <div className="mt-2 flex gap-2"><input className="field-input !min-h-10 !text-xs" value={customSource} onChange={event => setCustomSource(event.target.value)} placeholder="نشانی سایت خبری دلخواه (https://...)"/><button type="button" className="btn !min-h-10 !px-3 !text-xs" onClick={() => { try { const url = new URL(customSource); if (url.protocol === 'https:') chooseSource(url.toString()); } catch { /* Invalid URL: do not change saved source. */ } }}>ثبت</button></div>
        <a href={source} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-extrabold text-sky-800 hover:bg-sky-100">باز کردن اخبار منبع انتخابی <ExternalLink size={14}/></a>
        <p className="mt-3 text-[10px] leading-5 text-ink-500">در این مرحله لینک منبع خبری قابل تغییر است؛ نمایش تیترهای زنده نیازمند اتصال RSS یا API مجاز هر رسانه است و هنوز فعال نشده است.</p>
      </div>
    </section>
  );
}

const LEAVE_LOAD_ERROR = 'اطلاعات مرخصی‌ها دریافت نشد.';

function countDueRecords(data: FleetData): number {
  return ENTITY_KEYS.reduce((total, key) => {
    const dateFields = entityConfigs[key].dateFields ?? [];
    return total + data[key].filter(record => dateFields.some(field => isPastDate(record[field]))).length;
  }, 0);
}

export default function Dashboard({ data, isManager, canInspect, onNavigate }: DashboardProps) {
  const [leaves, setLeaves] = useState<LeaveRequest[] | null>(null);
  const [pendingLeaveCount, setPendingLeaveCount] = useState(0);
  const [leaveError, setLeaveError] = useState(false);
  const dueCount = countDueRecords(data);
  const pendingLicenseCount = data.licenses.filter(license => license.status === LICENSE_PENDING_STATUS).length;

  useEffect(() => {
    let active = true;
    (async () => {
      const [recent, pending] = await Promise.all([
        supabase
          .from('leave_requests')
          .select('*, drivers(name)')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      ]);
      if (!active) return;
      if (recent.error || pending.error || !Array.isArray(recent.data)) {
        setLeaveError(true);
        return;
      }
      setLeaves(recent.data as LeaveRequest[]);
      setPendingLeaveCount(pending.count ?? 0);
    })();
    return () => {
      active = false;
    };
  }, []);

  const stats = buildFleetStats(data, pendingLeaveCount);

  return (
    <>
      <section className="talesh-hero mb-6 overflow-hidden rounded-[26px] text-white shadow-[0_18px_48px_#102d5030]">
        <div className="relative grid min-h-[250px] grid-cols-[1.4fr_.8fr] items-stretch max-[760px]:grid-cols-1">
          <div className="relative z-10 flex flex-col justify-center p-8 max-[650px]:p-5">
            <div className="mb-4 flex items-center gap-3">
              <img src="/talesh-taxi-logo.webp" alt="نشان سازمان تاکسیرانی تالش" className="h-[58px] w-[58px] rounded-2xl bg-white p-1 object-contain shadow-lg" />
              <div>
                <p className="text-xs font-semibold tracking-wide text-cyan-100">شهرداری تالش · سازمان حمل‌ونقل و تاکسیرانی</p>
                <p className="mt-1 text-sm font-bold text-white/90">سامانه یکپارچه مدیریت شهری</p>
              </div>
            </div>
            <p className="mb-2 text-sm font-medium text-cyan-100">به فضای مدیریت هوشمند خوش آمدید</p>
            <h2 className="text-3xl font-black leading-[1.5] max-[650px]:text-2xl">داشبورد مدیریت تاکسیرانی تالش</h2>
            <p className="mt-2 max-w-xl text-sm leading-7 text-slate-100/85">نمایی یکپارچه از ناوگان، خدمات رانندگان و فرایندهای اداری سازمان</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" className="rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-slate-900 shadow-lg transition hover:-translate-y-0.5" onClick={() => onNavigate('drivers')}>مدیریت ناوگان</button>
              <span className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm text-white/90 backdrop-blur">تالش · گیلان</span>
            </div>
          </div>
          <div className="relative min-h-[210px] overflow-hidden max-[760px]:min-h-[130px]">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_35%,#9be7e0aa,transparent_38%),linear-gradient(135deg,#3b8795,#163c5b_65%,#102d50)]" />
            <div className="absolute -left-12 -top-20 h-72 w-72 rounded-full border border-white/15" />
            <div className="absolute -left-2 -top-10 h-56 w-56 rounded-full border border-white/15" />
            <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-[#0a263f]/75 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-3">
              <div className="rounded-2xl border border-white/20 bg-white/10 p-3 backdrop-blur-md">
                <p className="text-[11px] text-cyan-100">هویت بومی</p><p className="mt-1 text-sm font-extrabold">میراث و طبیعت تالش</p>
              </div>
              <div className="text-5xl drop-shadow-lg" aria-hidden="true">🌿</div>
            </div>
          </div>
        </div>
      </section>

      <DashboardStats stats={stats} />
      <DailyInfoPanel />

      {canInspect && (
        <button
          type="button"
          onClick={() => onNavigate('inspection')}
          className="mb-5 flex w-full items-center justify-between gap-3 rounded-xl border border-brand-200 bg-white p-4 text-right shadow-sm transition hover:border-brand-400 hover:bg-brand-50/40"
        >
          <span className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-100 text-brand-700"><ShieldCheck size={20} /></span>
            <span>
              <span className="block font-bold text-brand-900">کارتابل بازرسی سازمان</span>
              <span className="mt-1 block text-xs text-ink-600">گزارش‌های بازرس‌های خط و گزارش‌های مردمی</span>
            </span>
          </span>
          <span className="text-sm font-semibold text-brand-700">ورود</span>
        </button>
      )}

      <div className="grid grid-cols-[1.15fr_1fr] items-start gap-4 max-[1000px]:grid-cols-1">
        <section className="panel min-w-0 p-5 max-[650px]:p-4">
          <div className="mb-[17px] flex items-center justify-between gap-3">
            <h3 className="text-base font-bold">دسترسی سریع</h3>
            <span className="text-sm text-ink-600">مدیریت اطلاعات</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {quickActions
              .filter(action => action.page !== 'users' || isManager)
              .filter(action => action.page !== 'settings' || isManager)
              .filter(action => action.page !== 'secretariat' || isManager)
              .filter(action => action.page !== 'archive' || isManager)
              .map(({ page, title, description, icon: Icon, emphasis }) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => onNavigate(page)}
                  className={`group flex min-h-[112px] flex-col items-start rounded-xl border p-4 text-right transition duration-200 hover:-translate-y-0.5 hover:shadow-sm max-[650px]:min-h-[104px] max-[650px]:p-3 ${emphasis ? 'border-brand-300 bg-brand-50/70 hover:border-brand-500' : 'border-ink-200 bg-white hover:border-brand-300 hover:bg-brand-50'}`}
                >
                  <span className={`mb-3 grid h-9 w-9 place-items-center rounded-xl ${emphasis ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-700 group-hover:bg-brand-600 group-hover:text-white'}`}>
                    <Icon size={18} />
                  </span>
                  <span className="block font-bold">{title}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-ink-600">{description}</span>
                </button>
              ))}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-[17px]">
          <section className="panel p-5 max-[650px]:p-4">
            <div className="mb-[17px] flex items-center justify-between gap-3">
              <h3 className="text-base font-bold">آخرین مرخصی‌ها</h3>
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('leave')}>
                مشاهده همه
              </button>
            </div>
            {leaveError && <p className="py-[30px] text-center text-error-500">{LEAVE_LOAD_ERROR}</p>}
            {!leaveError && leaves && leaves.length === 0 && (
              <p className="py-[30px] text-center text-ink-600">درخواست مرخصی ثبت نشده است.</p>
            )}
            {leaves?.map(leave => (
              <div key={leave.id} className="flex items-center justify-between gap-3 border-b border-ink-200 py-3 last:border-0">
                <div className="min-w-0">
                  <p className="truncate font-bold">{leave.drivers?.name ?? 'راننده'}</p>
                  <p className="text-xs text-ink-600">
                    {leave.leave_type} · {formatPersianDate(leave.start_date)} تا {formatPersianDate(leave.end_date)}
                  </p>
                </div>
                <StatusBadge status={LEAVE_STATUS_LABELS[leave.status]} />
              </div>
            ))}
          </section>

          <button type="button" onClick={() => onNavigate('messages')} className="panel flex w-full items-center justify-between gap-3 text-right transition hover:border-brand-300 hover:bg-brand-50/40">
            <span>
              <span className="block font-bold">پیام‌ها و یادآوری‌ها</span>
              <span className="mt-1 block text-xs text-ink-600">پیگیری موعدها و پیام‌های سازمان در یک بخش</span>
            </span>
            <span className="rounded-lg bg-brand-50 px-3 py-2 text-sm font-bold text-brand-700">ورود</span>
          </button>

          <section className="panel">
            <div className="mb-[17px]">
              <h3 className="text-base font-bold">وضعیت اطلاعات</h3>
            </div>
            <Notice title={`${formatNumber(data.vehicles.length)} خودرو`} detail="در سامانه ثبت شده" />
            <Notice title={`${formatNumber(dueCount)} مورد دارای تاریخ منقضی`} detail="بر اساس تاریخ‌های واردشده" />
            {pendingLicenseCount > 0 && (
              <Notice title={`${formatNumber(pendingLicenseCount)} پروانه در انتظار تأیید`} detail="ثبت‌شده توسط راننده و نیازمند بررسی کارشناس" />
            )}
            <p className="mt-3 text-xs text-ink-600">اطلاعات روی سرور ذخیره می‌شوند و از هر دستگاهی در دسترس هستند.</p>
          </section>
          <OrganizationContactCard />
          {isManager && <ExpertsPanel onNavigate={onNavigate} />}
        </div>
      </div>
    </>
  );
}
