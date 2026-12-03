import { AlertTriangle, ClipboardCheck, ShieldCheck } from 'lucide-react';
import CitizenReportsPanel from '@/components/CitizenReportsPanel';
import LineInspectorReports from '@/components/LineInspectorReports';
import InspectionMissionsPanel from '@/components/InspectionMissionsPanel';
import LineViolationDriverAssignmentPanel from '@/components/LineViolationDriverAssignmentPanel';
import type { Profile } from '@/lib/staff';

export default function InspectionPage({ profile }: { profile: Profile }) {
  return (
    <section className="flex flex-col gap-5">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-white to-brand-50 p-5">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand-100 text-brand-700"><ShieldCheck size={25} /></div>
          <div>
            <h2 className="text-xl font-extrabold text-brand-900">کارتابل بازرسی سازمان</h2>
            <p className="mt-1 text-sm text-ink-600">دریافت و بررسی گزارش‌های بازرس‌های خط و گزارش‌های مردمی</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-white/80 p-3">
            <div className="mb-1 flex items-center gap-2 text-sm font-bold"><ClipboardCheck size={17} /> گزارش‌های بازرسان خطوط</div>
            <p className="text-xs leading-6 text-ink-600">بررسی مستندات، ثبت نتیجه بررسی، تلاش برای سازش و ارجاع رسمی به مدیر یا کمیته انضباطی</p>
          </div>
          <div className="rounded-xl bg-white/80 p-3">
            <div className="mb-1 flex items-center gap-2 text-sm font-bold"><AlertTriangle size={17} /> گزارش‌های مردمی</div>
            <p className="text-xs leading-6 text-ink-600">رسیدگی به گزارش‌های ثبت‌شده شهروندان و تعیین وضعیت پیگیری</p>
          </div>
        </div>
      </header>
      <InspectionMissionsPanel profile={profile} />
      <LineInspectorReports profile={profile} mode="staff" />
      <LineViolationDriverAssignmentPanel profile={profile} />
      <CitizenReportsPanel profile={profile} />
    </section>
  );
}
