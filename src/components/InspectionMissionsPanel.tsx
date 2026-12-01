import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, ClipboardCheck, MapPin, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';

type Inspector = { user_id: string; full_name: string };
type Mission = {
  id: string;
  inspector_user_id: string;
  title: string;
  purpose: string;
  location: string;
  scheduled_for: string;
  status: string;
  result_note: string | null;
  started_at: string | null;
  completed_at: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  'تخصیص‌یافته': 'تخصیص‌یافته',
  'در حال انجام': 'در حال انجام',
  'انجام شد': 'انجام شد',
  'لغو شد': 'لغو شد',
};

export default function InspectionMissionsPanel({ profile }: { profile: Profile }) {
  const isManager = profile.role === 'manager';
  const [inspectors, setInspectors] = useState<Inspector[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [inspectorId, setInspectorId] = useState('');
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [location, setLocation] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [missionResult, inspectorResult] = await Promise.all([
      supabase.from('inspection_missions')
        .select('id,inspector_user_id,title,purpose,location,scheduled_for,status,result_note,started_at,completed_at')
        .order('scheduled_for', { ascending: false }),
      isManager
        ? supabase.from('profiles').select('user_id,full_name')
            .eq('role', 'expert').eq('is_organization_inspector', true)
            .eq('is_active', true).eq('approval_status', 'approved').order('full_name')
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (missionResult.error) {
      setError('مأموریت‌های بازرسی دریافت نشد؛ مهاجرت مأموریت‌های میدانی باید نصب شود.');
      return;
    }
    if (inspectorResult.error) {
      setError('فهرست بازرسان مجاز دریافت نشد.');
      return;
    }
    setMissions((missionResult.data ?? []) as Mission[]);
    setInspectors((inspectorResult.data ?? []) as Inspector[]);
  }, [isManager]);

  useEffect(() => { void load(); }, [load]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isManager || !inspectorId || !scheduledFor) return;
    setBusy(true);
    setError('');
    const { error: assignError } = await supabase.rpc('create_inspection_mission', {
      p_inspector_user_id: inspectorId,
      p_title: title.trim(),
      p_purpose: purpose.trim(),
      p_location: location.trim(),
      p_scheduled_for: new Date(scheduledFor).toISOString(),
    });
    setBusy(false);
    if (assignError) {
      setError('تخصیص مأموریت انجام نشد؛ فقط مدیر سازمان می‌تواند مأموریت را به بازرس فعال و تأییدشده بسپارد.');
      return;
    }
    setInspectorId('');
    setTitle('');
    setPurpose('');
    setLocation('');
    setScheduledFor('');
    await load();
  }

  async function transition(mission: Mission, nextStatus: string) {
    const note = (notes[mission.id] ?? '').trim();
    const minLength = nextStatus === 'انجام شد' ? 10 : 5;
    if (note.length < minLength) {
      setError(`برای این اقدام حداقل ${minLength} نویسه توضیح لازم است.`);
      return;
    }
    setBusyId(mission.id);
    setError('');
    const { error: transitionError } = await supabase.rpc('transition_inspection_mission', {
      p_mission_id: mission.id,
      p_new_status: nextStatus,
      p_note: note,
    });
    setBusyId(null);
    if (transitionError) {
      setError('ثبت وضعیت مأموریت انجام نشد؛ دسترسی یا مرحله فعلی مأموریت را بررسی کنید.');
      return;
    }
    setNotes(current => ({ ...current, [mission.id]: '' }));
    await load();
  }

  const inspectorNames = new Map(inspectors.map(item => [item.user_id, item.full_name]));

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">مأموریت‌های میدانی بازرسی</h3>
            <p className="text-xs text-ink-600">تخصیص مأموریت، ثبت شروع، گزارش نتیجه و نگهداری سابقه اقدامات</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15} /> تازه‌سازی</button>
      </div>

      {isManager && (
        <form onSubmit={assign} className="grid gap-3 sm:grid-cols-2">
          <h4 className="font-bold sm:col-span-2">تخصیص مأموریت جدید</h4>
          <label className="flex flex-col gap-1 text-xs text-ink-600">بازرس مسئول
            <select className="field-input" required value={inspectorId} onChange={event => setInspectorId(event.target.value)}>
              <option value="">انتخاب بازرس فعال</option>
              {inspectors.map(item => <option key={item.user_id} value={item.user_id}>{item.full_name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">زمان برنامه‌ریزی‌شده
            <input className="field-input" type="datetime-local" required value={scheduledFor} onChange={event => setScheduledFor(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">عنوان مأموریت
            <input className="field-input" required minLength={3} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600">محل مأموریت
            <input className="field-input" required minLength={3} maxLength={240} value={location} onChange={event => setLocation(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-600 sm:col-span-2">هدف و شرح مأموریت
            <textarea className="field-input" required minLength={10} maxLength={2000} rows={3} value={purpose} onChange={event => setPurpose(event.target.value)} />
          </label>
          <div className="sm:col-span-2"><button type="submit" className="btn" disabled={busy || inspectors.length === 0}><Plus size={15} /> {busy ? 'در حال تخصیص…' : 'تخصیص مأموریت'}</button></div>
          {inspectors.length === 0 && <p className="text-xs text-ink-500 sm:col-span-2">بازرس سازمان فعال و تأییدشده‌ای برای تخصیص یافت نشد.</p>}
        </form>
      )}

      {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
      {missions.length === 0 && <p className="text-sm text-ink-600">مأموریتی برای نمایش وجود ندارد.</p>}
      <div className="flex flex-col gap-3">
        {missions.map(mission => {
          const assignedToMe = mission.inspector_user_id === profile.user_id;
          const canUpdate = isManager || assignedToMe;
          return <article key={mission.id} className="rounded-xl border border-ink-100 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{mission.title}</strong>
              <span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{STATUS_LABELS[mission.status] ?? mission.status}</span>
            </div>
            {isManager && <p className="mt-1 text-xs text-ink-600">بازرس: {inspectorNames.get(mission.inspector_user_id) ?? 'بازرس تخصیص‌یافته'}</p>}
            <p className="mt-2 flex items-center gap-1 text-xs text-ink-600"><MapPin size={13} /> {mission.location}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{mission.purpose}</p>
            <p className="mt-2 flex items-center gap-1 text-xs text-ink-500"><CalendarClock size={13} /> {formatPersianDate(mission.scheduled_for)}</p>
            {mission.result_note && <p className="mt-2 rounded-lg bg-ink-50 p-2 text-xs text-ink-700">آخرین گزارش: {mission.result_note}</p>}
            {canUpdate && mission.status !== 'انجام شد' && mission.status !== 'لغو شد' && <div className="mt-3 flex flex-col gap-2">
              <textarea className="field-input" rows={2} maxLength={2000} placeholder={mission.status === 'در حال انجام' ? 'گزارش نتیجه مأموریت (حداقل ۱۰ نویسه)' : 'شرح اقدام (حداقل ۵ نویسه)'} value={notes[mission.id] ?? ''} onChange={event => setNotes(current => ({ ...current, [mission.id]: event.target.value }))} />
              <div className="flex flex-wrap gap-2">
                {mission.status === 'تخصیص‌یافته' && <button type="button" className="btn btn-secondary" disabled={busyId === mission.id} onClick={() => void transition(mission, 'در حال انجام')}><ClipboardCheck size={14} /> شروع مأموریت</button>}
                {mission.status === 'در حال انجام' && <button type="button" className="btn" disabled={busyId === mission.id} onClick={() => void transition(mission, 'انجام شد')}><ClipboardCheck size={14} /> ثبت نتیجه و اتمام</button>}
                {isManager && <button type="button" className="btn btn-secondary" disabled={busyId === mission.id} onClick={() => void transition(mission, 'لغو شد')}>لغو مأموریت</button>}
              </div>
            </div>}
          </article>;
        })}
      </div>
    </section>
  );
}
