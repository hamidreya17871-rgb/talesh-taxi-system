import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, ClipboardList, Flag, Route, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Summary = {
  openCitizenReports: number;
  openLineReports: number;
  pendingDriverRequests: number;
  pendingAppointments: number;
  activeMissions: number;
  linesWithShortage: number;
};



export default function OrganizationOperationsSummary() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const [citizen, lineReports, driverRequests, appointments, missions, lines, assignments] = await Promise.all([
        supabase.from('citizen_violation_reports').select('id', { count: 'exact', head: true }).neq('status', 'مختومه'),
        supabase.from('line_violation_reports').select('id', { count: 'exact', head: true }).in('status', [
          'ارسال‌شده','دریافت توسط بازرس سازمان','در حال بررسی',
          'در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع',
          'ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر',
        ]),
        supabase.from('driver_service_requests').select('id', { count: 'exact', head: true }).in('status', ['ثبت‌شده','در حال بررسی']),
        supabase.from('driver_appointments').select('id', { count: 'exact', head: true }).eq('status', 'در انتظار تأیید'),
        supabase.from('inspection_missions').select('id', { count: 'exact', head: true }).in('status', ['تخصیص‌یافته','در حال انجام']),
        supabase.from('taxi_lines').select('id,capacity,is_active').eq('is_active', true),
        supabase.from('taxi_line_assignments').select('line_id,drivers(status),vehicles(status)').is('valid_to', null),
      ]);
      if (!active) return;
      const failure = citizen.error || lineReports.error || driverRequests.error || appointments.error || missions.error || lines.error || assignments.error;
      if (failure) {
        setError('آمار عملیاتی کامل دریافت نشد؛ مهاجرت‌های مربوط به خطوط، خدمات رانندگان و مأموریت‌های بازرسی باید نصب باشند.');
        setSummary(null);
        return;
      }
      const activeVehiclesByLine: Record<string, number> = {};
      for (const assignment of assignments.data ?? []) {
        const driver = Array.isArray(assignment.drivers) ? assignment.drivers[0] : assignment.drivers;
        const vehicle = Array.isArray(assignment.vehicles) ? assignment.vehicles[0] : assignment.vehicles;
        if (driver?.status === 'فعال' && vehicle?.status === 'فعال') {
          activeVehiclesByLine[assignment.line_id] = (activeVehiclesByLine[assignment.line_id] ?? 0) + 1;
        }
      }
      const linesWithShortage = (lines.data ?? []).filter(line =>
        line.capacity !== null && line.capacity > (activeVehiclesByLine[line.id] ?? 0)
      ).length;
      setSummary({
        openCitizenReports: citizen.count ?? 0,
        openLineReports: lineReports.count ?? 0,
        pendingDriverRequests: driverRequests.count ?? 0,
        pendingAppointments: appointments.count ?? 0,
        activeMissions: missions.count ?? 0,
        linesWithShortage,
      });
      setError('');
    })();
    return () => { active = false; };
  }, []);

  if (error) return <section className="panel text-sm text-error-600">{error}</section>;
  if (!summary) return <section className="panel text-sm text-ink-500">در حال دریافت شاخص‌های عملیاتی…</section>;

  const items = [
    { label: 'شکایت‌های شهروندی باز', value: summary.openCitizenReports, icon: Flag },
    { label: 'پرونده‌های بازرسی باز', value: summary.openLineReports, icon: ShieldCheck },
    { label: 'درخواست‌های رانندگان در انتظار', value: summary.pendingDriverRequests, icon: ClipboardList },
    { label: 'نوبت‌های مراجعه در انتظار تأیید', value: summary.pendingAppointments, icon: CalendarDays },
    { label: 'مأموریت‌های بازرسی فعال', value: summary.activeMissions, icon: Route },
    { label: 'خطوط دارای کمبود تاکسی', value: summary.linesWithShortage, icon: AlertTriangle },
  ];

  return (
    <section className="panel flex flex-col gap-3">
      <div>
        <h3 className="font-bold">شاخص‌های عملیاتی سازمان</h3>
        <p className="mt-1 text-xs text-ink-600">نمای لحظه‌ای پرونده‌های باز، خدمات رانندگان، مأموریت‌ها و کمبود ناوگان</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {items.map(item => {
          const Icon = item.icon;
          return <div key={item.label} className="rounded-xl border border-ink-100 bg-white p-3">
            <span className="mb-2 grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon size={16}/></span>
            <p className="text-xl font-extrabold tabular-nums">{item.value.toLocaleString('fa-IR')}</p>
            <p className="mt-1 text-xs leading-5 text-ink-600">{item.label}</p>
          </div>;
        })}
      </div>
      {summary.linesWithShortage > 0 && <p className="flex items-center gap-2 rounded-lg bg-gold-50 p-2 text-xs text-gold-800"><AlertTriangle size={15}/> {summary.linesWithShortage.toLocaleString('fa-IR')} خط فعال کمتر از ظرفیت هدف تاکسی دارد.</p>}
    </section>
  );
}
