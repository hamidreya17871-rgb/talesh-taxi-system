import DriverLettersInbox from '@/components/DriverLettersInbox';
import DriverRequestsPanel from '@/components/DriverRequestsPanel';
import type { FleetRecord } from '@/lib/fleetConfig';
import type { Profile } from '@/lib/staff';

type Props = {
  profile: Profile;
  drivers: FleetRecord[];
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

export default function CorrespondencePage({ profile, onNotify }: Props) {
  const isDriver = profile.role === 'driver';

  return (
    <section className="flex flex-col gap-5" dir="rtl">
      <header>
        <h2 className="text-lg font-bold">مکاتبات</h2>
        <p className="mt-1 text-sm text-ink-600">
          {isDriver
            ? 'ارسال نامه و درخواست به سازمان و مشاهده نامه‌های رسمی صادرشده برای شما'
            : 'کارتابل نامه‌ها و درخواست‌های ارسالی رانندگان برای بررسی و پاسخ'}
        </p>
      </header>
      {isDriver && <DriverLettersInbox driverId={profile.driver_id} />}
      <DriverRequestsPanel profile={profile} onNotify={onNotify} />
    </section>
  );
}
