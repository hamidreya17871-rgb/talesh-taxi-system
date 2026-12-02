import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { CalendarClock, ClipboardCheck, FileImage, FileVideo, MapPin, Plus, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';

type Inspector = { user_id: string; full_name: string };
type Evidence = {
  id: string;
  mission_id: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
};
type DisplayEvidence = Evidence & { signedUrl: string | null };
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

const EVIDENCE_BUCKET = 'inspection-mission-evidence';
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_VIDEO_SIZE = 40 * 1024 * 1024;
const MAX_EVIDENCE_FILES = 10;
const ALLOWED_EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'];

const STATUS_LABELS: Record<string, string> = {
  'تخصیص‌یافته': 'تخصیص‌یافته',
  'در حال انجام': 'در حال انجام',
  'انجام شد': 'انجام شد',
  'لغو شد': 'لغو شد',
};

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

// datetime-local values have no timezone. Interpret them explicitly as Tehran wall time
// instead of the device timezone, then send an unambiguous UTC timestamp to Postgres.
function tehranDateTimeToIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day || check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) return null;
  return new Date(`${value}:00+03:30`).toISOString();
}

export default function InspectionMissionsPanel({ profile }: { profile: Profile }) {
  const isManager = profile.role === 'manager' || profile.role === 'admin';
  const [inspectors, setInspectors] = useState<Inspector[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [evidenceByMission, setEvidenceByMission] = useState<Record<string, DisplayEvidence[]>>({});
  const [inspectorId, setInspectorId] = useState('');
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [location, setLocation] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploadingMissionId, setUploadingMissionId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [missionResult, inspectorResult] = await Promise.all([
      supabase.from('inspection_missions')
        .select('id,inspector_user_id,title,purpose,location,scheduled_for,status,result_note,started_at,completed_at')
        .order('scheduled_for', { ascending: false }),
      isManager
        ? supabase.from('profiles').select('user_id,full_name')
            .eq('role', 'expert').eq('is_organization_inspector', true)
            .eq('is_disciplinary_committee', false)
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
    const missionRows = (missionResult.data ?? []) as Mission[];
    setMissions(missionRows);
    setInspectors((inspectorResult.data ?? []) as Inspector[]);
    if (missionRows.length === 0) {
      setEvidenceByMission({});
      return;
    }

    const { data: evidenceRows, error: evidenceError } = await supabase
      .from('inspection_mission_evidence')
      .select('id,mission_id,file_path,file_name,mime_type,file_size,created_at')
      .in('mission_id', missionRows.map(item => item.id))
      .order('created_at', { ascending: true });
    if (evidenceError) {
      setError('فهرست مستندات مأموریت دریافت نشد؛ مهاجرت پیوست‌های بازرسی باید نصب شود.');
      setEvidenceByMission({});
      return;
    }
    const signedRows = await Promise.all(((evidenceRows ?? []) as Evidence[]).map(async item => {
      const { data, error: signedError } = await supabase.storage
        .from(EVIDENCE_BUCKET).createSignedUrl(item.file_path, 180);
      return { ...item, signedUrl: signedError ? null : data?.signedUrl ?? null };
    }));
    const grouped: Record<string, DisplayEvidence[]> = {};
    for (const item of signedRows) grouped[item.mission_id] = [...(grouped[item.mission_id] ?? []), item];
    setEvidenceByMission(grouped);
  }, [isManager]);

  useEffect(() => { void load(); }, [load]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isManager || !inspectorId || !scheduledFor) return;
    const scheduledAt = tehranDateTimeToIso(scheduledFor);
    if (!scheduledAt) {
      setError('تاریخ و ساعت مأموریت معتبر نیست؛ زمان را بر اساس ساعت رسمی تهران انتخاب کنید.');
      return;
    }
    setBusy(true);
    setError('');
    const { error: assignError } = await supabase.rpc('create_inspection_mission', {
      p_inspector_user_id: inspectorId,
      p_title: title.trim(),
      p_purpose: purpose.trim(),
      p_location: location.trim(),
      p_scheduled_for: scheduledAt,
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

  async function uploadEvidence(mission: Mission, event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    const existing = evidenceByMission[mission.id]?.length ?? 0;
    if (existing + files.length > MAX_EVIDENCE_FILES) {
      setError(`برای هر مأموریت حداکثر ${MAX_EVIDENCE_FILES} مستند مجاز است.`);
      return;
    }
    for (const file of files) {
      const limit = file.type.startsWith('video/') ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
      if (!ALLOWED_EVIDENCE_TYPES.includes(file.type) || file.size <= 0 || file.size > limit) {
        setError(file.type.startsWith('video/')
          ? 'فقط فیلم MP4، WebM یا MOV تا سقف ۴۰ مگابایت مجاز است.'
          : 'فقط تصویر JPG، PNG یا WebP تا سقف ۸ مگابایت مجاز است.');
        return;
      }
    }

    setUploadingMissionId(mission.id);
    setError('');
    setNotice('');
    let uploaded = 0;
    for (const file of files) {
      const safeName = file.name.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-100) || 'evidence';
      const path = `${mission.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: storageError } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, file, {
        contentType: file.type,
        cacheControl: '60',
        upsert: false,
      });
      if (storageError) continue;
      const { error: rowError } = await supabase.from('inspection_mission_evidence').insert({
        mission_id: mission.id,
        uploaded_by: profile.user_id,
        file_path: path,
        file_name: file.name,
        mime_type: file.type,
        file_size: file.size,
      });
      if (rowError) {
        await supabase.storage.from(EVIDENCE_BUCKET).remove([path]);
        continue;
      }
      uploaded += 1;
    }
    setUploadingMissionId(null);
    if (uploaded === files.length) setNotice(`${uploaded} مستند به مأموریت پیوست شد.`);
    else setError(`از ${files.length} فایل انتخابی، ${uploaded} فایل ثبت شد؛ موارد ناموفق را دوباره بررسی کنید.`);
    await load();
  }

  async function openEvidence(item: DisplayEvidence) {
    if (!item.signedUrl) {
      setError('دریافت پیوند امن فایل انجام نشد؛ فهرست را تازه‌سازی کنید.');
      return;
    }
    window.open(item.signedUrl, '_blank', 'noopener,noreferrer');
  }

  const inspectorNames = new Map(inspectors.map(item => [item.user_id, item.full_name]));

  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={19} className="text-brand-600" />
          <div>
            <h3 className="font-bold">مأموریت‌های میدانی بازرسی</h3>
            <p className="text-xs text-ink-600">تخصیص مأموریت، ثبت شروع، گزارش نتیجه، عکس و فیلم مستند و سابقه اقدامات</p>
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
          <label className="flex flex-col gap-1 text-xs text-ink-600">زمان برنامه‌ریزی‌شده (ساعت رسمی تهران)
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
      {notice && <p role="status" className="text-sm text-success-700">{notice}</p>}
      {missions.length === 0 && <p className="text-sm text-ink-600">مأموریتی برای نمایش وجود ندارد.</p>}
      <div className="flex flex-col gap-3">
        {missions.map(mission => {
          const assignedToMe = mission.inspector_user_id === profile.user_id;
          const canUpdate = isManager || assignedToMe;
          const evidence = evidenceByMission[mission.id] ?? [];
          const canAttach = canUpdate && mission.status !== 'انجام شد' && mission.status !== 'لغو شد';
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

            <div className="mt-3 flex flex-col gap-2">
              <strong className="text-xs">مستندات میدانی ({evidence.length})</strong>
              {evidence.map(item => (
                <button key={item.id} type="button" disabled={!item.signedUrl} onClick={() => void openEvidence(item)} className="flex items-center gap-2 text-right text-xs text-brand-700 underline disabled:opacity-50">
                  {item.mime_type.startsWith('video/') ? <FileVideo size={14} /> : <FileImage size={14} />}
                  <span>{item.file_name} · {formatBytes(item.file_size)}</span>
                </button>
              ))}
              {canAttach && <div className="flex flex-wrap gap-2">
                <label className="btn btn-secondary w-fit cursor-pointer">
                  <Upload size={14} /> انتخاب عکس یا فیلم
                  <input type="file" className="hidden" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" disabled={uploadingMissionId === mission.id} onChange={event => void uploadEvidence(mission, event)} />
                </label>
                <label className="btn btn-secondary w-fit cursor-pointer">
                  <FileImage size={14} /> عکس‌برداری میدانی
                  <input type="file" className="hidden" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={uploadingMissionId === mission.id} onChange={event => void uploadEvidence(mission, event)} />
                </label>
              </div>}
            </div>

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
