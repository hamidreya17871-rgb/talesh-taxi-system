import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, FilePlus2, Pencil, Printer, Send, ShieldCheck } from 'lucide-react';
import type { Profile } from '@/lib/staff';
import { formatPersianDate } from '@/lib/format';
import JalaliDateInput from '@/components/JalaliDateInput';
import { supabase } from '@/lib/supabase';
import PermitRenewalLetters from '@/components/PermitRenewalLetters';
import ArchiveUploadModal from '@/components/ArchiveUploadModal';
import { openLetterPrintWindow } from '@/lib/letterPage';

type Props = { profile: Profile; onNotify: (message: string, kind?: 'success' | 'error') => void };
type Row = Record<string, string | number | boolean | null | undefined> & { id: string; permit_status: string };
type Driver = { id: string; name: string | null; national_code: string | null; phone: string | null; address?: string | null };
type Vehicle = { id: string; driver_id: string | null; plate: string | null; model: string | null; taxi_row_no: string | null };

type Draft = {
  driver_id: string; vehicle_id: string; number: string; issued_on: string; expires_on: string;
  driver_first_name: string; driver_last_name: string; identity_number: string; driver_national_code: string;
  father_name: string; birth_date: string; birth_place: string; vehicle_type: string;
  taxi_row_no: string; vehicle_plate: string; usage_type: string; mission_location: string; notes: string;
};
const emptyDraft: Draft = {
  driver_id: '', vehicle_id: '', number: '', issued_on: '', expires_on: '',
  driver_first_name: '', driver_last_name: '', identity_number: '', driver_national_code: '',
  father_name: '', birth_date: '', birth_place: 'تالش', vehicle_type: '',
  taxi_row_no: '', vehicle_plate: '', usage_type: 'تاکسی', mission_location: 'درون‌شهری', notes: '',
};
const TEMPLATE_URL = '/taxi-permit-template.jpg';

function permitDuration(start: unknown, end: unknown) {
  if (!start || !end) return '';
  const from = new Date(String(start) + 'T00:00:00');
  const to = new Date(String(end) + 'T00:00:00');
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from) return '';
  let months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  if (to.getDate() < from.getDate()) months -= 1;
  if (months <= 0) return 'کمتر از یک ماه';
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  if (years && remainder) return years.toLocaleString('fa-IR') + ' سال و ' + remainder.toLocaleString('fa-IR') + ' ماه';
  if (years) return years.toLocaleString('fa-IR') + ' سال';
  return months.toLocaleString('fa-IR') + ' ماه';
}

function permitHistorySummary(value: unknown) {
  if (!Array.isArray(value)) return '';
  const labels: Record<string, string> = {
    submitted: 'ارسال برای تأیید',
    approved: 'تأیید نهایی مدیر',
    returned_for_correction: 'بازگشت برای اصلاح',
    correction_started: 'شروع اصلاح توسط صادرکننده',
    voided: 'ابطال پروانه',
    replacement_approved: 'تأیید پروانه جایگزین',
  };
  return value.map(entry => {
    if (!entry || typeof entry !== 'object') return '';
    const item = entry as Record<string, unknown>;
    const action = String(item.action ?? '');
    const date = typeof item.at === 'string' ? formatPersianDate(item.at.slice(0, 10)) : '';
    const reason = typeof item.reason === 'string' ? item.reason : '';
    return [labels[action] ?? action, date, reason].filter(Boolean).join(' · ');
  }).filter(Boolean).join(' ← ');
}

export default function TaxiPermitPage({ profile, onNotify }: Props) {
  const canIssue = profile.role === 'admin' || (profile.role === 'expert' && profile.is_license_expert === true);
  const canApprove = profile.role === 'manager';
  const canUploadDriverDocuments = profile.role === 'admin' || profile.role === 'manager' || (profile.role === 'expert' && profile.is_secretariat_expert === true);
  const [rows, setRows] = useState<Row[]>([]);
  const [legacyRows, setLegacyRows] = useState<Row[]>([]);
  const [schemaReady, setSchemaReady] = useState(false);
  const [renewalSchemaReady, setRenewalSchemaReady] = useState(false);
  const [schemaMessage, setSchemaMessage] = useState('');
  const canEditLegacy = profile.role === 'manager' || (profile.role === 'expert' && profile.is_license_expert === true) || (schemaReady && profile.role === 'admin');
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<Row | null>(null);
  const [replacing, setReplacing] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Row | null>(null);
  const [templateAvailable, setTemplateAvailable] = useState(false);
  const [legacyEditing, setLegacyEditing] = useState<Row | null>(null);
  const [legacyViewing, setLegacyViewing] = useState<Row | null>(null);
  const [legacySaving, setLegacySaving] = useState(false);
  const [legacyDraft, setLegacyDraft] = useState({ kind: '', number: '', owner: '', issued_on: '', expires_on: '', status: '', notes: '' });
  const [documentDriverId, setDocumentDriverId] = useState('');
  const [uploadingDriverDocuments, setUploadingDriverDocuments] = useState(false);
  const permitFormRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (editing) permitFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editing]);

  const load = useCallback(async () => {
    setLoading(true);
    const [permitResult, schemaResult, renewalSchemaResult, driverResult, vehicleResult, photoResult] = await Promise.all([
      supabase.from('licenses').select('*').order('created_at', { ascending: false }),
      supabase.from('licenses').select('id,permit_status,driver_first_name,driver_last_name,identity_number,driver_national_code,father_name,birth_date,birth_place,vehicle_id,vehicle_type,taxi_row_no,vehicle_plate,usage_type,mission_location,issued_by,submitted_at,rejection_reason,rejected_by,rejected_at,void_reason,voided_by,voided_at,replaces_license_id,workflow_history,approved_by,approved_at,approval_signature_data_url').limit(1),
      supabase.from('permit_renewal_letters').select('id').limit(0),
      supabase.from('drivers').select('id,name,national_code,phone,address').order('name'),
      supabase.from('vehicles').select('id,driver_id,plate,model,taxi_row_no').order('taxi_row_no'),
      supabase.from('profile_photos').select('driver_id,storage_path').not('driver_id', 'is', null),
    ]);
    setSchemaReady(!schemaResult.error);
    setRenewalSchemaReady(!renewalSchemaResult.error);
    setSchemaMessage(schemaResult.error ? 'ستون‌های گردش‌کار صدور پروانه در پایگاه داده نسخه اصلی نصب نشده‌اند. تا زمان نصب و بررسی مهاجرت رسمی، ثبت پروانه جدید متوقف می‌ماند.' : '');
    if (permitResult.error || driverResult.error || vehicleResult.error) {
      onNotify('اطلاعات پروانه‌ها دریافت نشد؛ پس از اعمال تغییرات پایگاه داده دوباره تلاش کنید.', 'error');
      setLoading(false);
      return;
    }
    const allLicenseRows = (permitResult.data ?? []).map(row => ({ ...row, permit_status: String(row.permit_status ?? 'legacy') })) as Row[];
    const activeStatuses = ['draft', 'submitted', 'approved', 'rejected', 'voided'];
    setRows(allLicenseRows.filter(row => activeStatuses.includes(String(row.permit_status ?? ''))));
    setLegacyRows(allLicenseRows.filter(row => !activeStatuses.includes(String(row.permit_status ?? ''))));
    setDrivers((driverResult.data ?? []) as Driver[]);
    setVehicles((vehicleResult.data ?? []) as Vehicle[]);
    if (photoResult.data?.length) {
      const photoRows = photoResult.data.filter(item => item.driver_id && item.storage_path);
      const signed = await supabase.storage.from('driver-avatars').createSignedUrls(photoRows.map(item => item.storage_path), 1800);
      if (!signed.error && signed.data) {
        const next: Record<string, string> = {};
        photoRows.forEach((item, index) => {
          const url = signed.data[index]?.signedUrl;
          if (item.driver_id && url) next[item.driver_id] = url;
        });
        setPhotos(next);
      }
    }
    setLoading(false);
  }, [onNotify]);

  useEffect(() => { void load(); }, [load]);

  // Preload the official background independently of the preview modal.
  // The modal only renders the template after this state becomes true.
  useEffect(() => {
    let active = true;
    const template = new Image();
    template.onload = () => { if (active) setTemplateAvailable(true); };
    template.onerror = () => { if (active) setTemplateAvailable(false); };
    template.src = TEMPLATE_URL;
    return () => {
      active = false;
      template.onload = null;
      template.onerror = null;
    };
  }, []);

  const selectedDriver = drivers.find(driver => driver.id === draft.driver_id) ?? null;
  const documentDriver = drivers.find(driver => driver.id === documentDriverId) ?? null;
  const driverVehicles = useMemo(() => vehicles.filter(vehicle => vehicle.driver_id === draft.driver_id), [vehicles, draft.driver_id]);

  function startNew() {
    if (!canIssue) return;
    setEditing(null);
    setReplacing(null);
    setDraft(emptyDraft);
  }
  function startReplacement(row: Row) {
    if (!canIssue || row.permit_status !== 'voided' || rows.some(item => item.replaces_license_id === row.id)) return;
    setEditing(null);
    setReplacing(row);
    setDraft({
      driver_id: String(row.driver_id ?? ''),
      vehicle_id: String(row.vehicle_id ?? ''),
      number: '',
      issued_on: '',
      expires_on: '',
      driver_first_name: String(row.driver_first_name ?? ''),
      driver_last_name: String(row.driver_last_name ?? ''),
      identity_number: String(row.identity_number ?? ''),
      driver_national_code: String(row.driver_national_code ?? ''),
      father_name: String(row.father_name ?? ''),
      birth_date: String(row.birth_date ?? ''),
      birth_place: String(row.birth_place ?? 'تالش'),
      vehicle_type: String(row.vehicle_type ?? ''),
      taxi_row_no: String(row.taxi_row_no ?? ''),
      vehicle_plate: String(row.vehicle_plate ?? ''),
      usage_type: String(row.usage_type ?? 'تاکسی'),
      mission_location: String(row.mission_location ?? 'درون‌شهری'),
      notes: String(row.notes ?? ''),
    });
  }

  function openSamplePreview() {
    // Synthetic values only: this preview never reads from or writes to Supabase.
    const portraitSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><rect width="300" height="400" fill="#e8eef2"/><circle cx="150" cy="125" r="66" fill="#b7c5cc"/><path d="M35 390c8-105 55-155 115-155s107 50 115 155" fill="#8fa5af"/><text x="150" y="365" text-anchor="middle" font-size="18" fill="#fff">TEST</text></svg>';
    setPreview({
      id: 'sample-preview',
      permit_status: 'draft',
      number: 'آزمایشی-۱۴۰۵-۰۰۱',
      issued_on: '2026-12-01',
      expires_on: '2027-12-01',
      owner: 'راننده نمونه',
      driver_name: 'راننده نمونه',
      driver_first_name: 'راننده',
      driver_last_name: 'نمونه',
      father_name: 'نام پدر نمونه',
      national_code: '۰۰۰۰۰۰۰۰۰۰',
      birth_date: '1990-01-01',
      birth_place: 'تالش',
      vehicle_type: 'سمند',
      taxi_row_no: '۱۲۳',
      vehicle_plate: 'ایران ۴۴ ـ ۱۲۳ الف ۶۷',
      usage_type: 'تاکسی شهری',
      mission_location: 'تالش',
      photo_url: 'data:image/svg+xml,' + encodeURIComponent(portraitSvg),
    });
  }

  function startEdit(row: Row) {
    if (!canIssue || (profile.role !== 'admin' && row.issued_by !== profile.user_id) || !['draft', 'rejected'].includes(row.permit_status)) {
      onNotify('ویرایش این پیش‌نویس برای حساب شما مجاز نیست.', 'error');
      return;
    }
    setEditing(row);
    setReplacing(null);
    setDraft({
      driver_id: String(row.driver_id ?? ''), vehicle_id: String(row.vehicle_id ?? ''),
      number: String(row.number ?? ''), issued_on: String(row.issued_on ?? ''), expires_on: String(row.expires_on ?? ''),
      driver_first_name: String(row.driver_first_name ?? drivers.find(d => d.id === row.driver_id)?.name?.trim().split(/\s+/)[0] ?? ''),
      driver_last_name: String(row.driver_last_name ?? drivers.find(d => d.id === row.driver_id)?.name?.trim().split(/\s+/).slice(1).join(' ') ?? ''),
      identity_number: String(row.identity_number ?? ''),
      driver_national_code: String(row.driver_national_code ?? drivers.find(d => d.id === row.driver_id)?.national_code ?? ''),
      father_name: String(row.father_name ?? ''), birth_date: String(row.birth_date ?? ''), birth_place: String(row.birth_place ?? 'تالش'),
      vehicle_type: String(row.vehicle_type ?? ''), taxi_row_no: String(row.taxi_row_no ?? ''),
      vehicle_plate: String(row.vehicle_plate ?? ''), usage_type: String(row.usage_type ?? 'تاکسی'),
      mission_location: String(row.mission_location ?? 'درون‌شهری'), notes: String(row.notes ?? ''),
    });
  }
  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedVehicle = vehicles.find(item => item.id === draft.vehicle_id && item.driver_id === draft.driver_id);
    if (!canIssue || !selectedDriver || !selectedVehicle || !draft.number.trim() || !draft.issued_on || !draft.expires_on || draft.expires_on <= draft.issued_on || !draft.driver_first_name.trim() || !draft.driver_last_name.trim() || !(draft.driver_national_code.trim() || selectedDriver.national_code?.trim()) || !draft.father_name.trim() || !draft.birth_date || draft.birth_date > new Date().toISOString().slice(0, 10) || !draft.birth_place.trim() || !(draft.vehicle_type.trim() || selectedVehicle.model?.trim()) || !(draft.taxi_row_no.trim() || selectedVehicle.taxi_row_no?.trim()) || !(draft.vehicle_plate.trim() || selectedVehicle.plate?.trim()) || !draft.usage_type.trim() || !draft.mission_location.trim()) { onNotify('تمام مشخصات هویتی، خودرو، شماره پروانه و تاریخ‌های معتبر را کامل کنید؛ تاریخ تولد نمی‌تواند در آینده باشد.', 'error'); return; }
    setSaving(true);
    const vehicle = vehicles.find(item => item.id === draft.vehicle_id);
    const payload = {
      kind: 'پروانه فعالیت تاکسیرانی',
      number: draft.number.trim() || null,
      owner: selectedDriver.name,
      driver_first_name: draft.driver_first_name.trim() || null,
      driver_last_name: draft.driver_last_name.trim() || null,
      identity_number: draft.identity_number.trim() || null,
      driver_national_code: draft.driver_national_code.trim() || selectedDriver.national_code || null,
      driver_id: selectedDriver.id,
      issued_on: draft.issued_on,
      expires_on: draft.expires_on,
      status: 'پیش‌نویس',
      permit_status: 'draft',
      replaces_license_id: replacing?.id ?? editing?.replaces_license_id ?? null,
      rejection_reason: null,
      issued_by: editing?.issued_by ?? profile.user_id,
      father_name: draft.father_name.trim() || null,
      birth_date: draft.birth_date || null,
      birth_place: draft.birth_place.trim() || null,
      vehicle_id: vehicle?.id ?? null,
      vehicle_type: draft.vehicle_type || vehicle?.model || null,
      taxi_row_no: draft.taxi_row_no || vehicle?.taxi_row_no || null,
      vehicle_plate: draft.vehicle_plate || vehicle?.plate || null,
      usage_type: draft.usage_type || null,
      mission_location: draft.mission_location || null,
      notes: draft.notes.trim() || null,
    };
    const result = editing
      ? await (profile.role === 'admin'
          ? supabase.from('licenses').update(payload).eq('id', editing.id).in('permit_status', ['draft', 'rejected']).select('*').single()
          : supabase.from('licenses').update(payload).eq('id', editing.id).eq('issued_by', profile.user_id).in('permit_status', ['draft', 'rejected']).select('*').single())
      : await supabase.from('licenses').insert(payload).select('*').single();
    setSaving(false);
    if (result.error || !result.data) {
      onNotify(result.error?.code === '23505' ? 'این شماره پروانه قبلاً برای پرونده دیگری ثبت شده است.' : `ذخیره پیش‌نویس انجام نشد: ${result.error?.message ?? 'خطای نامشخص'}`, 'error');
      return;
    }
    setEditing(null);
    setReplacing(null);
    setDraft(emptyDraft);
    onNotify(replacing ? 'پیش‌نویس پروانه جایگزین ذخیره شد؛ پس از تأیید مدیر، سابقه پروانه باطل‌شده محفوظ می‌ماند.' : 'پیش‌نویس پروانه ذخیره شد.');
    await load();
  }

  async function deleteDraft(row: Row) {
    if (!canIssue || (profile.role !== 'admin' && row.issued_by !== profile.user_id) || !['draft', 'rejected'].includes(row.permit_status)) return;
    if (!window.confirm(`پیش‌نویس پروانه شماره «${String(row.number ?? 'بدون شماره')}» حذف شود؟ این عملیات قابل بازگشت نیست.`)) return;
    const deleteQuery = supabase.from('licenses').delete().eq('id', row.id).in('permit_status', ['draft', 'rejected']);
    const result = profile.role === 'admin'
      ? await deleteQuery.select('id').maybeSingle()
      : await deleteQuery.eq('issued_by', profile.user_id).select('id').maybeSingle();
    if (result.error) {
      onNotify(`حذف پیش‌نویس انجام نشد: ${result.error.message}`, 'error');
      return;
    }
    if (!result.data?.id) {
      onNotify('پیش‌نویس حذف نشد؛ ممکن است مجوز حذف نصب نشده باشد یا وضعیت پرونده تغییر کرده باشد. پس از به‌روزرسانی پایگاه داده دوباره تلاش کنید.', 'error');
      return;
    }
    if (editing?.id === row.id) {
      setEditing(null);
      setDraft(emptyDraft);
    }
    onNotify('پیش‌نویس پروانه حذف شد.');
    await load();
  }

  async function submitForApproval(row: Row) {
    if (!canIssue || (profile.role !== 'admin' && row.issued_by !== profile.user_id) || !['draft', 'rejected'].includes(row.permit_status)) return;
    const { error } = await supabase.rpc('submit_taxi_permit_for_approval', { p_license_id: row.id });
    if (error) { onNotify(error.message || 'ارسال برای تأیید مدیر انجام نشد.', 'error'); return; }
    onNotify('پروانه برای تأیید مدیر سازمان ارسال شد.');
    await load();
  }

  async function approve(row: Row) {
    if (!canApprove || row.permit_status !== 'submitted') return;
    if (row.issued_by === profile.user_id) { onNotify('برای رعایت تفکیک وظایف، صادرکننده مجاز به تأیید پروانه خودش نیست.', 'error'); return; }
    if (!profile.signature_data_url) { onNotify('ابتدا امضای خود را در بخش پروفایل ثبت کنید.', 'error'); return; }
    if (!window.confirm('پروانه را با امضای ثبت‌شده خود تأیید و قفل می‌کنید؟')) return;
    const { error } = await supabase.rpc('decide_taxi_permit', { p_license_id: row.id, p_decision: 'approve', p_reason: null });
    if (error) { onNotify(error.message || 'تأیید پروانه انجام نشد.', 'error'); return; }
    onNotify('پروانه با امضای مدیر تأیید شد و مشخصات آن قفل گردید.');
    await load();
  }

  async function returnForCorrection(row: Row) {
    if (!canApprove || row.permit_status !== 'submitted' || row.issued_by === profile.user_id) return;
    const reason = window.prompt('علت بازگشت پروانه برای اصلاح را به‌طور روشن وارد کنید:')?.trim();
    if (!reason) { onNotify('برای بازگشت پروانه، ثبت علت الزامی است.', 'error'); return; }
    if (reason.length > 2000) { onNotify('علت بازگشت نباید بیش از ۲۰۰۰ نویسه باشد.', 'error'); return; }
    const { error } = await supabase.rpc('decide_taxi_permit', { p_license_id: row.id, p_decision: 'return', p_reason: reason });
    if (error) { onNotify(error.message || 'بازگشت پروانه برای اصلاح انجام نشد.', 'error'); return; }
    onNotify('پروانه همراه با علت ثبت‌شده برای اصلاح به صادرکننده بازگشت.');
    await load();
  }

  async function voidPermit(row: Row) {
    if (!canApprove || row.permit_status !== 'approved' || row.issued_by === profile.user_id) return;
    if (rows.some(item => item.replaces_license_id === row.id)) {
      onNotify('برای این پروانه قبلاً پرونده جایگزین ثبت شده است؛ ابطال مجدد مجاز نیست.', 'error');
      return;
    }
    const reason = window.prompt('علت ابطال پروانه را به‌طور روشن وارد کنید:')?.trim();
    if (!reason) { onNotify('برای ابطال پروانه، ثبت علت الزامی است.', 'error'); return; }
    if (reason.length > 2000) { onNotify('علت ابطال نباید بیش از ۲۰۰۰ نویسه باشد.', 'error'); return; }
    if (!window.confirm('پروانه با ثبت علت و حفظ سوابق و امضای قبلی باطل شود؟')) return;
    const { error } = await supabase.rpc('void_taxi_permit', { p_license_id: row.id, p_reason: reason });
    if (error) { onNotify(error.message || 'ابطال پروانه انجام نشد.', 'error'); return; }
    onNotify('پروانه با ثبت علت و حفظ سابقه تأیید و امضا باطل شد.');
    await load();
  }

  async function openPreview(row: Row) {
    const driver = drivers.find(item => item.id === row.driver_id);
    const { data: manager } = row.approved_by
      ? await supabase.from('profiles').select('full_name').eq('user_id', String(row.approved_by)).maybeSingle()
      : { data: null };
    const enriched = { ...row, driver_name: driver?.name ?? row.owner ?? '', national_code: row.driver_national_code ?? driver?.national_code ?? '', driver_phone: driver?.phone ?? '', driver_address: driver?.address ?? '', photo_url: photos[String(row.driver_id)] ?? '', approver_name: manager?.full_name ?? '' };
    setPreview(enriched);
  }

  function printPermit(row: Row) {
    if (row.id !== 'sample-preview' && row.permit_status !== 'approved') { onNotify('چاپ رسمی فقط برای پروانه تأییدشده مجاز است؛ پیش‌نویس و پرونده برگشتی اعتبار رسمی ندارند.', 'error'); return; }
    if (!templateAvailable) { onNotify('قالب رسمی هنوز بارگذاری نشده یا در دسترس نیست؛ چاپ متوقف شد تا برگه سفید صادر نشود.', 'error'); return; }
    const driverName = String(row.driver_name || row.owner || '');
    const values = [
      ['شماره پروانه', row.number], ['مدت اعتبار', permitDuration(row.issued_on, row.expires_on)],
      ['نام', row.driver_first_name || driverName.split(' ')[0] || ''], ['نام خانوادگی', row.driver_last_name || driverName.split(' ').slice(1).join(' ')],
      ['نام پدر', row.father_name], ['تاریخ صدور', row.issued_on ? formatPersianDate(String(row.issued_on)) : ''], ['شماره ملی', row.national_code], ['تاریخ تولد', row.birth_date ? formatPersianDate(String(row.birth_date)) : ''],
      ['محل صدور', row.birth_place], ['نوع خودرو', row.vehicle_type], ['ردیف خودرو', row.taxi_row_no],
      ['شماره پلاک', row.vehicle_plate], ['محل کاربری', row.usage_type], ['محل مأموریت', row.mission_location],
    ];
    const escaped = (value: unknown) => String(value ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
    const photo = row.photo_url ? '<img class="driver-photo" src="' + escaped(row.photo_url) + '">' : '';
    const signature = row.approval_signature_data_url ? '<img class="signature" src="' + escaped(row.approval_signature_data_url) + '">' : '';
    const statusText = row.id === 'sample-preview' ? 'نمونه آزمایشی ـ فاقد اعتبار' : row.permit_status === 'approved' ? 'تأیید و صادر شده' : row.permit_status === 'voided' ? 'باطل شده ـ فاقد اعتبار' : row.permit_status === 'rejected' ? 'بازگشت برای اصلاح ـ فاقد اعتبار' : row.permit_status === 'submitted' ? 'در انتظار تأیید ـ فاقد اعتبار' : 'پیش‌نویس ـ فاقد اعتبار';
    const stamp = row.permit_status === 'approved' ? '<div class="stamp-area">محل مهر سازمان</div>' : '';
    const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>پروانه فعالیت تاکسیرانی</title>
<style>@page{size:A4 landscape;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Tahoma,Arial,sans-serif;color:#102d65}.sheet{position:relative;width:297mm;height:210mm;overflow:hidden;background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}.template{position:absolute;inset:0;width:100%;height:100%;object-fit:fill}.issue-label{position:absolute;right:4.7%;top:48.5%;width:11.3%;height:3.5%;display:flex;align-items:center;justify-content:center;background:#fff;color:#123d83;font-size:9pt;font-weight:bold;white-space:nowrap}.values{position:absolute;right:18.5%;top:33%;width:15.2%;display:grid;grid-template-columns:1fr;gap:.4mm}.value{height:6mm;display:flex;align-items:center;justify-content:center;padding:0 1mm;border-radius:2mm;background:#b9d9ef;color:#123d83;font-size:9pt;font-weight:bold;white-space:nowrap;overflow:hidden}.vehicle{top:67.4%;gap:.4mm}.vehicle .value{height:6.5mm}.driver-photo{position:absolute;left:8%;top:25.5%;width:16.7%;height:31.5%;object-fit:cover;object-position:center;border-radius:4mm}.signature{position:absolute;left:30.5%;bottom:14%;width:4.5%;height:5%;object-fit:contain}.stamp-area{position:absolute;left:49.5%;bottom:14%;width:4.5%;height:6%;border:1px dashed #2458ad;border-radius:50%;display:flex;align-items:center;justify-content:center;text-align:center;font-size:8pt;color:#2458ad;background:#ffffff66}.status{position:absolute;right:7%;bottom:3%;font-size:8pt;color:#163e7a}.print-toolbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:center;gap:12px;padding:12px;background:#fff;box-shadow:0 2px 12px #0002;font-family:Tahoma,Arial,sans-serif}.print-toolbar button{border:0;border-radius:10px;padding:12px 20px;background:#08765e;color:#fff;font-size:15px;font-weight:bold;cursor:pointer}.print-toolbar .close{background:#e8eef2;color:#18324b}.print-help{font-size:12px;color:#46576a;text-align:center;padding:8px 12px;font-family:Tahoma,Arial,sans-serif}.print-ready{font-size:12px;color:#08765e;text-align:center;padding:4px;font-family:Tahoma,Arial,sans-serif}@media print{.print-toolbar,.print-help,.print-ready{display:none!important}body{margin:0}}@media screen{body{background:#e8edf4}.sheet{margin:16px auto;box-shadow:0 8px 28px #0003;max-width:100vw;height:auto;aspect-ratio:297/210}.values{gap:.12vw}.value{height:auto;min-height:0;font-size:.9vw}.vehicle .value{height:auto}.driver-photo{border-radius:1.4vw}.stamp-area{font-size:.8vw}}</style></head><body><nav class="print-toolbar"><button type="button" onclick="window.focus();window.print()">چاپ / ذخیره PDF</button><button type="button" class="close" onclick="window.history.back()">بستن</button></nav><div class="print-help">برای چاپ، دکمه سبز را بزنید؛ در پنجره چاپ، چاپگر یا «ذخیره به‌صورت PDF» را انتخاب کنید.</div><div class="print-ready" id="print-ready">در حال آماده‌سازی قالب…</div><main class="sheet"><img class="template" src="${new URL(TEMPLATE_URL, window.location.origin).toString()}" alt="قالب رسمی پروانه تاکسیرانی تالش"><div class="issue-label">تاریخ صدور :</div><div class="values">${values.slice(0,9).map(item => '<div class="value">' + escaped(item[1]) + '</div>').join('')}</div><div class="values vehicle">${values.slice(9,14).map(item => '<div class="value">' + escaped(item[1]) + '</div>').join('')}</div>${photo}${signature}${stamp}<div class="status">${escaped(statusText)}</div></main><script>window.addEventListener('load',()=>{const imgs=[...document.images];Promise.all(imgs.map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=r;i.onerror=r}))).then(()=>{const status=document.getElementById('print-ready');if(status)status.textContent=imgs.every(i=>i.naturalWidth>0)?'قالب آماده چاپ است.':'قالب یا تصویر پیوست کامل بارگذاری نشد؛ اتصال اینترنت را بررسی کنید.'})});</script></body></html>`;
    if (!openLetterPrintWindow(html)) onNotify('صفحه چاپ باز نشد. دوباره تلاش کنید.', 'error');
  }


  function startLegacyEdit(row: Row) {
    if (!canEditLegacy || row.permit_status !== 'legacy') return;
    setLegacyEditing(row);
    setLegacyDraft({
      kind: String(row.kind ?? ''), number: String(row.number ?? ''), owner: String(row.owner ?? ''),
      issued_on: String(row.issued_on ?? ''), expires_on: String(row.expires_on ?? ''),
      status: String(row.status ?? ''), notes: String(row.notes ?? ''),
    });
  }

  async function saveLegacyEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEditLegacy || !legacyEditing || legacyEditing.permit_status !== 'legacy') return;
    setLegacySaving(true);
    const { error } = await supabase.from('licenses').update({
      kind: legacyDraft.kind.trim() || null,
      number: legacyDraft.number.trim() || null,
      owner: legacyDraft.owner.trim() || null,
      issued_on: legacyDraft.issued_on || null,
      expires_on: legacyDraft.expires_on || null,
      status: legacyDraft.status.trim() || null,
      notes: legacyDraft.notes.trim() || null,
    }).eq('id', legacyEditing.id).select('id').single();
    setLegacySaving(false);
    if (error) {
      onNotify('ویرایش سابقه ذخیره نشد؛ مجوز ویرایش سوابق قدیمی در پایگاه داده را بررسی کنید.', 'error');
      return;
    }
    setLegacyEditing(null);
    onNotify('سابقه پروانه با حفظ رکورد اصلی به‌روزرسانی شد.');
    await load();
  }

  function printLegacyRecord(row: Row) {
    const escapeHtml = (value: unknown) => String(value ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
    const details = [
      ['نوع مدرک', row.kind], ['شماره', row.number], ['نام مالک / راننده', row.owner],
      ['تاریخ صدور', row.issued_on ? formatPersianDate(String(row.issued_on)) : '—'],
      ['تاریخ انقضا', row.expires_on ? formatPersianDate(String(row.expires_on)) : '—'],
      ['وضعیت ثبت‌شده', row.status], ['توضیحات', row.notes],
    ];
    const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برگه سوابق پروانه</title>
      <style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#172b4d}h2{text-align:center}p{font-size:12px;text-align:center;color:#8a3b12}.record{max-width:900px;margin:24px auto;border:1px solid #9aa8b8;border-radius:10px;padding:18px}table{width:100%;border-collapse:collapse}td{border:1px solid #cbd5e1;padding:12px;font-size:13px}td:first-child{width:30%;font-weight:bold;background:#f1f5f9}.actions{text-align:center;margin:18px}.actions button{padding:10px 24px;border:0;border-radius:8px;background:#176b57;color:white;font-size:14px}@media print{.actions{display:none}}</style></head><body>
      <div class="record"><h2>برگه سوابق پروانه / مدرک تاکسیرانی</h2><p>این برگه صرفاً بازنمایی اطلاعات سابقه موجود است و جایگزین پروانه رسمی صادرشده نیست.</p>
      <table>${details.map(([label,value]) => '<tr><td>'+escapeHtml(label)+'</td><td>'+escapeHtml(value)+'</td></tr>').join('')}</table>
      <div class="actions"><button onclick="window.focus();window.print()">چاپ / ذخیره PDF</button></div></div></body></html>`;
    if (!openLetterPrintWindow(html)) onNotify('صفحه چاپ سابقه باز نشد. دوباره تلاش کنید.', 'error');
  }

  const editable = rows.filter(row => (profile.role === 'admin' || row.issued_by === profile.user_id) && ['draft','rejected'].includes(row.permit_status));
  const waiting = rows.filter(row => row.permit_status === 'submitted');
  const approved = rows.filter(row => row.permit_status === 'approved');
  const voided = rows.filter(row => row.permit_status === 'voided');

  if (loading) return <div className="panel py-16 text-center text-ink-600">در حال بارگذاری پرونده‌های پروانه…</div>;

  return (
    <section className="flex flex-col gap-4" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold">صدور پروانه فعالیت تاکسیرانی</h2><p className="mt-1 text-sm text-ink-600">قالب پیش‌فرض A4 افقی · تأیید نهایی و امضای مدیر سازمان</p></div>
        {canIssue && <button type="button" className="btn" onClick={startNew} disabled={!schemaReady}><FilePlus2 size={16}/> صدور پروانه جدید</button>}
      </header>
      {canUploadDriverDocuments && (
        <section className="panel flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[220px] flex-1">
            <h3 className="font-bold">بارگذاری اسناد پرونده صدور پروانه</h3>
            <p className="mt-1 text-xs leading-6 text-ink-600">اسناد هویتی، پروانه، بیمه و مدارک پشتیبان به پرونده راننده در بایگانی پیوست می‌شوند و فایل اصلی حفظ خواهد شد.</p>
            <label className="field-wrap mt-2"><span>راننده</span><select className="field-input" value={documentDriverId} onChange={event => setDocumentDriverId(event.target.value)}><option value="">انتخاب راننده</option>{drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name ?? 'راننده'}</option>)}</select></label>
          </div>
          <button type="button" className="btn" disabled={!documentDriver} onClick={() => setUploadingDriverDocuments(true)}><FilePlus2 size={16}/> بارگذاری اسناد</button>
        </section>
      )}
      {schemaReady && renewalSchemaReady && <PermitRenewalLetters profile={profile} onNotify={onNotify} />}
      {schemaReady && !renewalSchemaReady && <section className="panel border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><b>بخش نامه‌های تمدید هنوز آماده نیست.</b><p className="mt-1">ساختار جداگانه نامه‌های تمدید هنوز در پایگاه داده نصب نشده یا دسترسی آن تأیید نشده است. تا بررسی کامل، این بخش پنهان می‌ماند و سوابق پروانه‌ها بدون تغییر قابل مشاهده‌اند.</p><button type="button" className="btn btn-secondary mt-3" onClick={() => void load()}>بررسی مجدد ساختار تمدید</button></section>}
      {!schemaReady && <section className="panel border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><b>صدور پروانه جدید موقتاً غیرفعال است.</b><p className="mt-1">{schemaMessage || 'ساختار جدید پایگاه داده هنوز نصب نشده است.'} سوابق قبلی در پایین صفحه حفظ می‌شوند و تا زمان تکمیل مهاجرت امن، هیچ پروانه جدیدی ثبت نمی‌شود.</p><p className="mt-2">وضعیت دسترسی حساب: {canIssue ? 'نقش شما مجاز به صدور است؛ مانع فعلی ساختار پایگاه داده است.' : 'نقش حساب شما مجوز صدور پروانه ندارد.'}</p><button type="button" className="btn btn-secondary mt-3" onClick={() => void load()}>بررسی مجدد ساختار پایگاه داده</button></section>}
      <section className="panel border border-sky-200 p-4 text-sm"><b>پیش‌نمایش آزمایشی قالب</b><p className="mt-1 text-ink-600">فقط اطلاعات ساختگی؛ بدون ذخیره در سامانه.</p><div className="mt-3"><button type="button" className="btn btn-secondary" onClick={openSamplePreview}><Printer size={15}/> باز کردن پیش‌نمایش آزمایشی</button></div></section>
      {canIssue && schemaReady && (
        <section ref={permitFormRef} className="panel p-4 scroll-mt-4">
          <h3 className="mb-3 font-bold">{editing ? 'ویرایش پیش‌نویس پروانه' : replacing ? 'صدور پروانه جایگزین' : 'پیش‌نویس جدید'}</h3>
          {editing && <p className="mb-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">در حال ویرایش پیش‌نویس شماره {String(editing.number ?? '—')} هستید. پس از اصلاح، «ذخیره تغییرات» را بزنید.</p>}{replacing && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">این پرونده جایگزین پروانه شماره {String(replacing.number ?? '—')} است. سابقه پروانه باطل‌شده حذف نمی‌شود.</p>}
          <form onSubmit={saveDraft} className="permit-form grid items-start gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="field-wrap"><span>راننده</span><select className="field-input" value={draft.driver_id} onChange={e=>{const d=drivers.find(x=>x.id===e.target.value);const parts=(d?.name??'').trim().split(/\s+/);update('driver_id',e.target.value);update('vehicle_id','');update('driver_first_name',parts[0]??'');update('driver_last_name',parts.slice(1).join(' '));update('driver_national_code',d?.national_code??'');}} required><option value="">انتخاب راننده</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="field-wrap"><span>نام</span><input className="field-input" value={draft.driver_first_name} onChange={e=>update('driver_first_name',e.target.value)} required /></label><label className="field-wrap"><span>نام خانوادگی</span><input className="field-input" value={draft.driver_last_name} onChange={e=>update('driver_last_name',e.target.value)} required /></label><label className="field-wrap"><span>شماره ملی</span><input className="field-input" value={draft.driver_national_code} onChange={e=>update('driver_national_code',e.target.value)} required /></label><label className="field-wrap"><span>خودرو</span><select required className="field-input" value={draft.vehicle_id} onChange={e=>{const v=vehicles.find(x=>x.id===e.target.value);update('vehicle_id',e.target.value);update('vehicle_type',v?.model??'');update('taxi_row_no',v?.taxi_row_no??'');update('vehicle_plate',v?.plate??'');}}><option value="">انتخاب خودرو</option>{driverVehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.model}</option>)}</select></label>
            <label className="field-wrap"><span>شماره پروانه</span><input className="field-input" value={draft.number} onChange={e=>update('number',e.target.value)} required /></label>
            <label className="field-wrap"><span>نام پدر</span><input className="field-input" value={draft.father_name} onChange={e=>update('father_name',e.target.value)} required /></label>
            
            <label className="field-wrap"><span>تاریخ تولد (شمسی)</span><JalaliDateInput id="permit-birth-date" value={draft.birth_date} onChange={value=>update('birth_date',value)} required /></label>
            <label className="field-wrap"><span>محل صدور</span><input className="field-input" value={draft.birth_place} onChange={e=>update('birth_place',e.target.value)} required /></label>
            <label className="field-wrap"><span>تاریخ صدور (شمسی)</span><JalaliDateInput id="permit-issued-date" value={draft.issued_on} onChange={value=>update('issued_on',value)} required /></label>
            <label className="field-wrap"><span>تاریخ انقضا (شمسی)</span><JalaliDateInput id="permit-expiry-date" value={draft.expires_on} onChange={value=>update('expires_on',value)} required /></label>
            <div className="sm:col-span-2 lg:col-span-3 border-t border-ink-200 pt-3 mt-2"><h4 className="font-bold text-sm">مشخصات خودرو</h4><p className="text-xs text-ink-600 mt-1">این بخش دقیقاً شامل پنج مشخصه خودرو است.</p></div>
            <label className="field-wrap"><span>نوع خودرو</span><input className="field-input" value={draft.vehicle_type} onChange={e=>update('vehicle_type',e.target.value)} required /></label>
            <label className="field-wrap"><span>ردیف خودرو</span><input className="field-input" value={draft.taxi_row_no} onChange={e=>update('taxi_row_no',e.target.value)} required /></label>
            <label className="field-wrap"><span>شماره پلاک</span><input className="field-input" value={draft.vehicle_plate} onChange={e=>update('vehicle_plate',e.target.value)} required /></label>
            <label className="field-wrap"><span>محل کاربری</span><input className="field-input" value={draft.usage_type} onChange={e=>update('usage_type',e.target.value)} required /></label>
            <label className="field-wrap"><span>محل مأموریت</span><input className="field-input" value={draft.mission_location} onChange={e=>update('mission_location',e.target.value)} required /></label>
            <div className="sm:col-span-2 lg:col-span-3 border-t border-ink-200 pt-3 mt-2"><h4 className="font-bold text-sm">یادداشت داخلی</h4><p className="text-xs text-ink-600 mt-1">این یادداشت جزو مشخصات خودرو و متن چاپی پروانه نیست.</p></div>
            <label className="field-wrap sm:col-span-2 lg:col-span-3"><span>توضیحات داخلی</span><textarea className="field-input min-h-20" value={draft.notes} onChange={e=>update('notes',e.target.value)} /></label>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3"><button className="btn" type="submit" disabled={saving}>{saving?'در حال ذخیره…':editing?'ذخیره تغییرات':'ذخیره پیش‌نویس'}</button>{editing && <button className="btn btn-secondary" type="button" onClick={startNew}>انصراف از ویرایش</button>}</div>
          </form>
        </section>
      )}
      {canApprove && <section className="panel p-4"><h3 className="mb-3 flex items-center gap-2 font-bold"><ShieldCheck size={18}/> کارتابل تأیید مدیر ({waiting.length})</h3>{waiting.length===0?<p className="text-sm text-ink-600">پروانه‌ای در انتظار تأیید نیست.</p>:<div className="grid gap-3 md:grid-cols-2">{waiting.map(row=><article key={row.id} className="rounded-xl border border-gold-200 p-3"><b>{row.owner||'راننده'}</b><p className="mt-1 text-xs text-ink-600">شماره پروانه: {row.number||'—'} · پلاک: {row.vehicle_plate||'—'}</p>{row.rejection_reason && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">علت اصلاح: {String(row.rejection_reason)}</p>}{row.void_reason && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">علت ابطال: {String(row.void_reason)}</p>}<div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-secondary" onClick={()=>void openPreview(row)} type="button"><Printer size={15}/> مشاهده چاپ</button><button className="btn" onClick={()=>void approve(row)} type="button" disabled={row.issued_by === profile.user_id} title={row.issued_by === profile.user_id ? "صادرکننده نمی‌تواند پروانه خودش را تأیید کند" : "تأیید و امضا"}><CheckCircle2 size={15}/> تأیید و امضا</button><button className="btn btn-secondary" onClick={()=>void returnForCorrection(row)} type="button" disabled={row.issued_by === profile.user_id}>بازگشت برای اصلاح</button></div></article>)}</div>}</section>}
      {legacyRows.length > 0 && <section className="panel p-4"><h3 className="mb-3 font-bold">سوابق قبلی پروانه‌ها و مدارک ({legacyRows.length})</h3><div className="grid gap-3 md:grid-cols-2">{legacyRows.map(row => <article key={row.id} className="rounded-xl border border-ink-200 p-3"><b>{String(row.owner ?? 'راننده')}</b><p className="mt-1 text-sm">{String(row.kind ?? 'پروانه / مدرک')} · شماره: {String(row.number ?? '—')}</p><p className="mt-1 text-xs text-ink-600">صدور: {row.issued_on ? formatPersianDate(String(row.issued_on)) : '—'} · انقضا: {row.expires_on ? formatPersianDate(String(row.expires_on)) : '—'}</p><p className="mt-1 text-xs text-ink-600">وضعیت قبلی: {String(row.status ?? '—')}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn btn-secondary" onClick={()=>setLegacyViewing(row)}>جزئیات</button><button type="button" className="btn btn-secondary" onClick={()=>printLegacyRecord(row)}><Printer size={14}/> چاپ سابقه</button>{canEditLegacy && <button type="button" className="btn btn-secondary" onClick={()=>startLegacyEdit(row)}><Pencil size={14}/> ویرایش سابقه</button>}</div></article>)}</div></section>}
      {canIssue && <PermitList title="پیش‌نویس‌های قابل ویرایش" rows={editable} onEdit={startEdit} onDelete={deleteDraft} onSubmit={submitForApproval} onPreview={openPreview} />}
      <PermitList title="پروانه‌های تأییدشده" rows={approved} onPreview={openPreview} onEdit={startEdit} onSubmit={submitForApproval} onVoid={voidPermit} />
      <PermitList title="پروانه‌های باطل‌شده و سوابق آن‌ها" rows={voided} onPreview={openPreview} onEdit={startEdit} onSubmit={submitForApproval} onReplace={startReplacement} hasReplacement={row => rows.some(item => item.replaces_license_id === row.id)} />
      {legacyViewing && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" onClick={()=>setLegacyViewing(null)}><div className="w-full max-w-xl rounded-2xl bg-white p-4" onClick={e=>e.stopPropagation()}><div className="mb-3 flex items-center justify-between"><b>جزئیات سابقه قدیمی</b><button type="button" className="btn btn-secondary" onClick={()=>setLegacyViewing(null)}>بستن</button></div><dl className="grid grid-cols-2 gap-3 text-sm">{[['نوع مدرک',legacyViewing.kind],['شماره',legacyViewing.number],['مالک / راننده',legacyViewing.owner],['تاریخ صدور',legacyViewing.issued_on],['تاریخ انقضا',legacyViewing.expires_on],['وضعیت',legacyViewing.status],['توضیحات',legacyViewing.notes]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-ink-50 p-2"><dt className="text-xs text-ink-600">{label}</dt><dd className="mt-1 break-words">{label === 'تاریخ صدور' || label === 'تاریخ انقضا' ? (value ? formatPersianDate(String(value)) : '—') : String(value??'—')}</dd></div>)}</dl></div></div>}
      {legacyEditing && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3"><form onSubmit={saveLegacyEdit} className="my-auto w-full max-w-2xl rounded-2xl bg-white p-4"><div className="mb-3 flex items-center justify-between"><b>ویرایش سابقه قدیمی (بدون تبدیل به پروانه رسمی)</b><button type="button" className="btn btn-secondary" onClick={()=>setLegacyEditing(null)}>بستن</button></div><div className="grid gap-3 sm:grid-cols-2">{[['kind','نوع مدرک'],['number','شماره'],['owner','نام مالک / راننده'],['issued_on','تاریخ صدور'],['expires_on','تاریخ انقضا'],['status','وضعیت']].map(([key,label])=><label key={key} className="field-wrap"><span>{label}</span>{key==='issued_on'||key==='expires_on' ? <JalaliDateInput id={`legacy-${key}`} value={legacyDraft[key as keyof typeof legacyDraft]} onChange={value=>setLegacyDraft(old=>({...old,[key]:value}))}/> : <input className="field-input" type="text" value={legacyDraft[key as keyof typeof legacyDraft]} onChange={e=>setLegacyDraft(old=>({...old,[key]:e.target.value}))}/>}</label>)}<label className="field-wrap sm:col-span-2"><span>توضیحات</span><textarea className="field-input min-h-20" value={legacyDraft.notes} onChange={e=>setLegacyDraft(old=>({...old,notes:e.target.value}))}/></label></div><div className="mt-4 flex gap-2"><button type="submit" className="btn" disabled={legacySaving}>{legacySaving?'در حال ذخیره…':'ذخیره تغییرات'}</button><button type="button" className="btn btn-secondary" onClick={()=>setLegacyEditing(null)}>انصراف</button></div></form></div>}
      {uploadingDriverDocuments && documentDriver && (
        <ArchiveUploadModal
          defaultCategory="driver"
          defaultDocumentType="license"
          allowedCategories={["driver"]}
          drivers={[{ id: documentDriver.id, label: documentDriver.name ?? 'راننده' }]}
          vehicles={[]}
          onClose={() => setUploadingDriverDocuments(false)}
          onSaved={() => { setUploadingDriverDocuments(false); onNotify('اسناد پرونده راننده در بایگانی ثبت شد.'); }}
        />
      )}
      {preview && <PermitPreview row={preview} templateAvailable={templateAvailable} onTemplateLoad={()=>setTemplateAvailable(true)} onTemplateError={()=>setTemplateAvailable(false)} onClose={()=>setPreview(null)} onPrint={()=>printPermit(preview)} />}
      <style>{`.permit-form .field-wrap{display:flex;min-width:0;min-height:76px;flex-direction:column;align-items:stretch;gap:7px;font-family:inherit;font-size:13px;font-weight:600;line-height:1.5;color:#46545e}.permit-form .field-wrap>span{display:flex;min-height:22px;align-items:center}.permit-form .field-input{box-sizing:border-box;width:100%;height:44px;min-height:44px;margin:0;padding:9px 12px;border-radius:10px;font-family:inherit;font-size:14px;font-weight:400;line-height:1.5;text-align:right}.permit-form textarea.field-input{height:auto;min-height:88px}.field-wrap{display:flex;flex-direction:column;gap:6px;font-size:12px;color:#59666f}.field-wrap .field-input{font-size:14px}.permit-preview{width:min(100%,1100px);aspect-ratio:297/210;position:relative;margin:auto;background:#fff;border:1px solid #d5dbe3;overflow:hidden}.permit-preview>img.base{width:100%;height:100%;object-fit:fill}.permit-preview .missing{position:absolute;inset:0;display:grid;place-items:center;background:#f5f8fc;color:#244a87;text-align:center;padding:30px}.permit-issue-label{position:absolute;right:4.7%;top:48.5%;width:11.3%;height:3.5%;display:flex;align-items:center;justify-content:center;background:#fff;color:#123d83;font-size:clamp(7px,.9vw,12px);font-weight:700;white-space:nowrap}.permit-preview-values{position:absolute;right:18.5%;top:33%;width:15.2%;display:grid;gap:.2%;height:27.5%;grid-template-rows:repeat(9,1fr);align-items:stretch;text-align:center;font-size:clamp(7px,1vw,14px);font-weight:700;color:#123d83}.permit-preview-values span{min-width:0;display:flex;align-items:center;justify-content:center;padding:0 1mm;border-radius:2mm;background:#b9d9ef;color:#123d83;white-space:nowrap;overflow:hidden}.permit-preview-values.vehicle{top:67.4%;height:16.4%;grid-template-rows:repeat(5,1fr)}.permit-preview-photo{position:absolute;left:8%;top:25.5%;width:16.7%;height:31.5%;object-fit:cover}.permit-preview-signature{position:absolute;left:30.5%;bottom:14%;width:4.5%;height:5%;object-fit:contain}.permit-preview-stamp{position:absolute;left:49.5%;bottom:14%;width:4.5%;height:6%;border:1px dashed #2458ad;border-radius:50%;display:grid;place-content:center;text-align:center;font-size:clamp(7px,.8vw,11px);color:#2458ad;background:#ffffff66}`}</style>
    </section>
  );
}

function PermitList({ title, rows, onEdit, onDelete, onSubmit, onPreview, onVoid, onReplace, hasReplacement }: { title: string; rows: Row[]; onEdit: (row: Row)=>void; onDelete?: (row: Row)=>void; onSubmit: (row: Row)=>void; onPreview: (row: Row)=>void; onVoid?: (row: Row)=>void; onReplace?: (row: Row)=>void; hasReplacement?: (row: Row)=>boolean }) {
  return <section className="panel p-4"><h3 className="mb-3 font-bold">{title} ({rows.length})</h3>{rows.length===0?<p className="text-sm text-ink-600">موردی ثبت نشده است.</p>:<div className="grid gap-3 md:grid-cols-2">{rows.map(row=><article key={row.id} className="rounded-xl border border-ink-200 p-3"><div className="flex items-center justify-between gap-2"><b>{row.owner||'راننده'}</b><span className="text-xs text-ink-600">{row.permit_status==='approved'?'صادرشده':row.permit_status==='voided'?'باطل‌شده':row.permit_status==='submitted'?'در انتظار مدیر':row.permit_status==='rejected'?'نیازمند اصلاح':'پیش‌نویس'}</span></div><p className="mt-1 text-xs text-ink-600">شماره: {row.number||'—'} · پلاک: {row.vehicle_plate||'—'}</p>{permitHistorySummary(row.workflow_history) && <p className="mt-2 text-xs text-ink-600">گردش تصمیم: {permitHistorySummary(row.workflow_history)}</p>}{row.rejection_reason && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">علت اصلاح: {String(row.rejection_reason)}</p>}{row.void_reason && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">علت ابطال: {String(row.void_reason)}</p>}{row.permit_status==='voided' && hasReplacement?.(row) && <p className="mt-2 text-xs text-ink-600">برای این پروانه، پرونده جایگزین ثبت شده است.</p>}{row.replaces_license_id && <p className="mt-2 text-xs text-brand-700">این پروانه به‌عنوان جایگزین ثبت شده است.</p>}<div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn btn-secondary" onClick={()=>onPreview(row)}><Printer size={14}/> پیش‌نمایش</button>{['draft','rejected'].includes(row.permit_status)&&<><button type="button" className="btn btn-secondary" onClick={()=>onEdit(row)}><Pencil size={14}/> ویرایش</button>{onDelete && <button type="button" className="btn btn-danger" onClick={()=>onDelete(row)}>حذف پیش‌نویس</button>}<button type="button" className="btn" onClick={()=>onSubmit(row)}><Send size={14}/> ارسال برای مدیر</button></>}{row.permit_status==='approved' && onVoid && <button type="button" className="btn btn-secondary" onClick={()=>onVoid(row)}>ابطال پروانه</button>}{row.permit_status==='voided' && onReplace && !hasReplacement?.(row) && <button type="button" className="btn" onClick={()=>onReplace(row)}>صدور پروانه جایگزین</button>}</div></article>)}</div>}</section>;
}

function PermitPreview({ row, templateAvailable, onTemplateLoad, onTemplateError, onClose, onPrint }: { row: Row; templateAvailable: boolean; onTemplateLoad: ()=>void; onTemplateError: ()=>void; onClose: ()=>void; onPrint: ()=>void }) {
  const driverName = String(row.driver_name || row.owner || '');
  const fields = [row.number, permitDuration(row.issued_on, row.expires_on), row.driver_first_name || driverName.split(' ')[0], row.driver_last_name || driverName.split(' ').slice(1).join(' '), row.father_name, row.issued_on ? formatPersianDate(String(row.issued_on)) : '', row.national_code, row.birth_date ? formatPersianDate(String(row.birth_date)) : '', row.birth_place, row.vehicle_type, row.taxi_row_no, row.vehicle_plate, row.usage_type, row.mission_location];
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" onClick={onClose}><div className="w-full max-w-6xl rounded-2xl bg-white p-3" onClick={e=>e.stopPropagation()}><div className="mb-3 flex justify-between gap-2"><b>{row.id === 'sample-preview' ? 'پیش‌نمایش آزمایشی پروانه A4 افقی — فاقد اعتبار' : 'پیش‌نمایش پروانه A4 افقی'}</b><div className="flex gap-2"><button className="btn" onClick={onPrint} type="button" disabled={!templateAvailable || (row.id !== 'sample-preview' && row.permit_status !== 'approved')}><Printer size={15}/> {row.permit_status === 'approved' || row.id === 'sample-preview' ? (templateAvailable ? 'چاپ / ذخیره PDF' : 'در انتظار بارگذاری قالب') : 'چاپ رسمی پس از تأیید'}</button><button className="btn btn-secondary" onClick={onClose} type="button">بستن</button></div></div><div className="permit-preview" dir="rtl">{templateAvailable?<><img className="base" src={TEMPLATE_URL} alt="قالب پروانه تاکسیرانی تالش" onLoad={onTemplateLoad} onError={onTemplateError}/><div className="permit-issue-label">تاریخ صدور :</div><div className="permit-preview-values">{fields.slice(0,9).map((value,index)=><span key={index}>{String(value??'')}</span>)}</div><div className="permit-preview-values vehicle">{fields.slice(9,14).map((value,index)=><span key={index}>{String(value??'')}</span>)}</div>{row.photo_url&&<img className="permit-preview-photo" src={String(row.photo_url)} alt="عکس راننده"/>}{row.approval_signature_data_url&&<img className="permit-preview-signature" src={String(row.approval_signature_data_url)} alt="امضای مدیر"/>}{row.permit_status==='approved'&&<div className="permit-preview-stamp">محل مهر سازمان</div>}</>:<div className="missing"><div><b>قالب چاپی بارگذاری نشده یا از دسترس خارج است؛ امکان پیش‌نمایش و چاپ تا بارگذاری موفق متوقف می‌ماند.</b><p className="mt-2 text-sm">گردش‌کار ثبت و تأیید آماده است؛ مسیر مورد انتظار قالب: public/taxi-permit-template.jpg</p></div></div>}</div></div></div>;
}