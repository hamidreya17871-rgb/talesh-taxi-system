import { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import ProfileAvatar from '@/components/ProfileAvatar';

type ActivityEvent = {
  id: number;
  actor_id: string | null;
  actor_name_snapshot: string | null;
  actor_role_snapshot: string | null;
  old_status: string | null;
  new_status: string;
  event_type: string;
  event_at: string;
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'مدیرکل سامانه',
  manager: 'مدیر سازمان',
  expert: 'کارشناس',
  driver: 'راننده / بازرس خط',
};

export default function ReportActivity({ reportId }: { reportId: string }) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error } = await supabase.from('line_violation_report_events')
        .select('id,actor_id,actor_name_snapshot,actor_role_snapshot,old_status,new_status,event_type,event_at')
        .eq('report_id', reportId).order('event_at', { ascending: true });
      if (active && !error) setEvents((data ?? []) as ActivityEvent[]);
      if (active) setLoaded(true);
    })();
    return () => { active = false; };
  }, [reportId]);

  if (!loaded || events.length === 0) return null;

  return (
    <div className="mt-2 rounded-xl border border-ink-100 bg-ink-50/70 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-bold text-ink-700">
        <Clock3 size={14} /> سابقه اقدامات و گردش پرونده
      </div>
      <ol className="flex flex-col gap-3">
        {events.map(event => {
          const actorName = event.actor_name_snapshot || 'کاربر ثبت‌کننده';
          const role = event.actor_role_snapshot ? ROLE_LABELS[event.actor_role_snapshot] || event.actor_role_snapshot : 'سمت ثبت نشده';
          const action = event.event_type === 'created'
            ? 'ثبت اولیه گزارش'
            : event.old_status !== event.new_status
              ? `تغییر وضعیت به «${event.new_status}»`
              : 'ثبت یا تکمیل اطلاعات رسیدگی';
          return (
            <li key={event.id} className="flex items-start gap-2">
              <ProfileAvatar userId={event.actor_id} name={actorName} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">{actorName} <span className="font-normal text-ink-500">· {role}</span></p>
                <p className="mt-0.5 text-xs text-ink-700">{action}</p>
                <time className="mt-0.5 block text-[10px] text-ink-500">{new Date(event.event_at).toLocaleString('fa-IR')}</time>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
