import { useEffect, useState } from 'react';
import { Plus, ShieldCheck, UserPlus, CalendarDays, Users, Car, BadgeCheck, FileText, Flag, MessageSquare, Archive, UserCog, Settings, UserCircle } from 'lucide-react';
import OrganizationContactCard from '@/components/OrganizationContactCard';
import TaxiLostItemsPanel from '@/components/TaxiLostItemsPanel';
import type { Profile } from '@/lib/staff';
import DashboardStats from '@/components/DashboardStats';
import DailyInformationPanel from '@/components/DailyInformationPanel';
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
  profile: Profile;
  isManager: boolean;
  canManageNews: boolean;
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
  { page: 'messages', title: 'اعلان‌ها، یادآوری‌ها و بخشنامه‌ها', description: 'یک پنجره یکپارچه برای اطلاعیه‌ها و موعدهای مهم', icon: MessageSquare },
  { page: 'secretariat', title: 'دبیرخانه', description: 'ثبت و پیگیری مکاتبات اداری', icon: FileText },
  { page: 'archive', title: 'بایگانی', description: 'دسترسی به اسناد و سوابق', icon: Archive },
  { page: 'profile', title: 'پروفایل من', description: 'مشاهده اطلاعات حساب کاربری', icon: UserCircle },
  { page: 'users', title: 'مدیریت کاربران', description: 'مدیریت حساب‌ها و دسترسی‌ها', icon: UserCog },
  { page: 'settings', title: 'پشتیبان‌گیری', description: 'تهیه و بازیابی نسخه پشتیبان', icon: Settings },
];

const quickActionGroups = [
 { title: 'ناوگان و رانندگان', pages: ['requests','drivers','vehicles','licenses'] },
 { title: 'نظارت و رسیدگی', pages: ['violations'] },
 { title: 'امور اداری', pages: ['leave','messages','secretariat','archive'] },
 { title: 'مدیریت سامانه', pages: ['users','settings'] },
];
const LEAVE_LOAD_ERROR = 'اطلاعات مرخصی‌ها دریافت نشد.';

function countDueRecords(data: FleetData): number {
  return ENTITY_KEYS.reduce((total, key) => {
    const dateFields = entityConfigs[key].dateFields ?? [];
    return total + data[key].filter(record => dateFields.some(field => isPastDate(record[field]))).length;
  }, 0);
}

export default function Dashboard({ data, profile, isManager, canManageNews, canInspect, onNavigate }: DashboardProps) {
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
      <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-brand-100 bg-gradient-to-l from-white via-white to-brand-50 p-5 shadow-[0_3px_16px_#163c3208] max-[650px]:items-start max-[650px]:p-4">
        <div className="flex min-w-0 items-center gap-3">
          <img src="/talesh-taxi-logo.webp" alt="نشان سازمان تاکسیرانی تالش" className="h-20 w-20 shrink-0 object-contain max-[650px]:h-14 max-[650px]:w-14" />
          <div className="min-w-0">
          <h2 className="mb-1 text-[22px] font-extrabold text-brand-900 max-[650px]:text-lg">داشبورد مدیریت</h2>
          <p className="text-ink-600 max-[650px]:text-xs max-[650px]:leading-[1.8]">
            نمای یکپارچه وضعیت ناوگان، درخواست‌ها و امور اداری تاکسیرانی تالش
          </p>
          </div>
        </div>
        <button type="button" className="btn max-[650px]:hidden" onClick={() => onNavigate('drivers')}>
          <Plus size={18} />
          مدیریت مالکان و خودروها
        </button>
      </div>

      <DailyInformationPanel canManage={canManageNews} />

      <DashboardStats stats={stats} />

      <TaxiLostItemsPanel mode="staff" profile={profile} />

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
          <div className="flex flex-col gap-2">
            {quickActionGroups.map((group, index) => {
              const actions = quickActions.filter(action => group.pages.includes(action.page))
                .filter(action => action.page !== 'users' || isManager)
                .filter(action => action.page !== 'settings' || isManager)
                .filter(action => action.page !== 'secretariat' || isManager)
                .filter(action => action.page !== 'archive' || isManager);
              if (actions.length === 0) return null;
              return <details key={group.title} open={index === 0} className="overflow-hidden rounded-xl border border-ink-200 bg-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-bold hover:bg-brand-50">
                  <span>{group.title}</span><span className="text-xs font-normal text-ink-500">{actions.length} بخش</span>
                </summary>
                <div className="grid grid-cols-2 gap-2 border-t border-ink-100 p-3">
                  {actions.map(({ page, title, description, icon: Icon, emphasis }) => <button key={page} type="button" onClick={() => onNavigate(page)} className={`group flex min-h-[86px] flex-col items-start rounded-lg border p-3 text-right transition hover:border-brand-300 hover:bg-brand-50 ${emphasis ? 'border-brand-200 bg-brand-50/60' : 'border-ink-100 bg-white'}`}>
                    <span className="mb-2 grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon size={17}/></span>
                    <span className="font-bold text-sm">{title}</span><span className="mt-0.5 text-[11px] leading-5 text-ink-600">{description}</span>
                  </button>)}
                </div>
              </details>;
            })}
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
