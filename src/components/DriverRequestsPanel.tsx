import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FileText, Paperclip, RefreshCw, Send, Download, Trash2, RotateCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { callStaffApi } from '@/lib/staffApi';
import { printLetter } from '@/lib/letterhead';
import type { Profile } from '@/lib/staff';

const BUCKET = 'driver-request-files';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const STATUS_LABELS: Record<string, string> = {
  pending: 'در انتظار بررسی',
  in_review: 'در حال بررسی',
  answered: 'پاسخ داده شد',
  rejected: 'رد شد',
};

type Attachment = { id: string; storage_path: string; file_name: string; mime_type: string; file_size: number };
type RequestRow = {
  id: string;
  request_no: number;
  request_kind: 'letter' | 'request';
  user_id: string;
  driver_id: string;
  subject: string;
  body: string;
  status: string;
  response: string | null;
  referred_to: string | null;
  referred_at: string | null;
  response_letter_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  driver?: { name: string } | { name: string }[] | null;
  attachments?: (Attachment & { url: string | null })[];
};

type StaffOption = { user_id: string; full_name: string; role: 'admin' | 'manager' | 'expert'; is_secretariat_expert?: boolean; is_disciplinary_committee?: boolean };

type Props = {
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

async function detectMime(file: File): Promise<string | null> {
  if (!file.size || file.size > MAX_FILE_SIZE) return null;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'application/pdf';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v)) return 'image/png';
  return null;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
}

export default function DriverRequestsPanel({ profile, onNotify }: Props) {
  const isStaff = profile.role === 'manager' || profile.role === 'expert' || profile.role === 'admin';
  const canManageRequests = profile.role === 'manager' || profile.role === 'admin';
  const [showRecycleBin, setShowRecycleBin] = useState(false);
  const [rows, setRows] = useState<RequestRow[] | null>(null);
  const [requestKind, setRequestKind] = useState<'letter' | 'request'>('request');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [selectedExperts, setSelectedExperts] = useState<Record<string, string>>({});
  const [referralNotes, setReferralNotes] = useState<Record<string, string>>({});
  const [responseSubjects, setResponseSubjects] = useState<Record<string, string>>({});
  const [responseBodies, setResponseBodies] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const baseQuery = supabase.from('driver_requests').select('id, request_no, request_kind, user_id, driver_id, subject, body, status, response, referred_to, referred_at, response_letter_id, deleted_at, created_at, updated_at, driver:drivers(name)');
    const filteredQuery = canManageRequests && showRecycleBin
      ? baseQuery.not('deleted_at', 'is', null)
      : baseQuery.is('deleted_at', null);
    const result = await filteredQuery.order('created_at', { ascending: false });
    if (result.error || !Array.isArray(result.data)) {
      setError('درخواست‌ها دریافت نشدند؛ پس از اجرای به‌روزرسانی پایگاه داده دوباره تلاش کنید.');
      setRows(null);
      return;
    }
    const hydrated = await Promise.all((result.data as RequestRow[]).map(async row => {
      const { data: attachments } = await supabase.from('driver_request_attachments')
        .select('id, storage_path, file_name, mime_type, file_size').eq('request_id', row.id).order('created_at', { ascending: true });
      const filesWithUrls = await Promise.all((attachments ?? []).map(async file => {
        const { data } = await supabase.storage.from(BUCKET).createSignedUrl(file.storage_path, 900);
        return { ...file, url: data?.signedUrl ?? null };
      }));
      return { ...row, attachments: filesWithUrls };
    }));
    setRows(hydrated);
  }, [canManageRequests, showRecycleBin]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!isStaff) return;
    void callStaffApi<{ items: StaffOption[] }>('list-staff').then(result => {
      setStaffOptions((result.items ?? []).filter(item => item.role === 'expert' && item.is_secretariat_expert && !item.is_disciplinary_committee));
    }).catch(() => setError('فهرست کارشناسان دبیرخانه دریافت نشد.'));
  }, [isStaff]);

  const visibleRows = rows ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile.driver_id || !subject.trim() || !body.trim()) {
      onNotify('موضوع و شرح درخواست را وارد کنید.', 'error');
      return;
    }
    if (files.length > 5) {
      onNotify('حداکثر ۵ فایل پیوست مجاز است.', 'error');
      return;
    }
    const checkedFiles = await Promise.all(files.map(async file => ({ file, mime: await detectMime(file) })));
    const invalidFile = checkedFiles.find(item => !item.mime);
    if (invalidFile) {
      onNotify(`فایل «${invalidFile.file.name}» نوع یا حجم مجاز ندارد. فقط PDF، JPG و PNG تا ۱۰ مگابایت پذیرفته می‌شود.`, 'error');
      return;
    }
    setBusy(true);
    let requestId: string | null = null;
    try {
      const { data, error: insertError } = await supabase.from('driver_requests').insert({
        user_id: profile.user_id,
        driver_id: profile.driver_id,
        request_kind: requestKind,
        subject: subject.trim(),
        body: body.trim(),
      }).select('id').single();
      if (insertError || !data?.id) throw new Error('ثبت درخواست انجام نشد. ارتباط حساب راننده و دسترسی سامانه بررسی شود.');
      requestId = data.id as string;

      for (const { file, mime: mimeType } of checkedFiles) {
        if (!mimeType) continue;
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'document';
        const path = `${profile.user_id}/${requestId}/${crypto.randomUUID()}-${safeName}`;
        const upload = await supabase.storage.from(BUCKET).upload(path, file, { contentType: mimeType, upsert: false });
        if (upload.error) throw new Error(`بارگذاری پیوست «${file.name}» ناموفق بود.`);
        const saved = await supabase.from('driver_request_attachments').insert({
          request_id: requestId, storage_path: path, file_name: file.name,
          mime_type: mimeType, file_size: file.size, uploaded_by: profile.user_id,
        });
        if (saved.error) {
          await supabase.storage.from(BUCKET).remove([path]);
          throw new Error(`ثبت پیوست «${file.name}» ناموفق بود.`);
        }
      }
      setRequestKind('request'); setSubject(''); setBody(''); setFiles([]);
      onNotify('درخواست شما با شماره پیگیری ثبت شد.');
      void load();
    } catch (cause) {
      if (requestId) {
        // Preserve the request for follow-up if an attachment fails; the user can still see its tracking number.
        onNotify(cause instanceof Error ? cause.message : 'ثبت درخواست کامل نشد.', 'error');
        void load();
      } else {
        onNotify(cause instanceof Error ? cause.message : 'ثبت درخواست انجام نشد.', 'error');
      }
    } finally { setBusy(false); }
  }

  async function archiveRequest(row: RequestRow) {
    if (!canManageRequests) return;
    if (!window.confirm(`درخواست «${row.subject}» به سطل بازیافت منتقل شود؟ متن و پیوست‌ها حفظ می‌شوند و امکان بازیابی وجود دارد.`)) return;
    setBusyId(row.id);
    const { error: rpcError } = await supabase.rpc('archive_driver_request_to_recycle_bin', { p_request_id: row.id });
    setBusyId(null);
    if (rpcError) { onNotify(rpcError.message || 'انتقال درخواست به سطل بازیافت انجام نشد.', 'error'); return; }
    onNotify('درخواست به سطل بازیافت منتقل شد؛ سوابق و پیوست‌ها حفظ شدند.');
    void load();
  }

  async function restoreRequest(row: RequestRow) {
    if (!canManageRequests) return;
    if (!window.confirm(`درخواست «${row.subject}» بازیابی شود؟`)) return;
    setBusyId(row.id);
    const { error: rpcError } = await supabase.rpc('restore_driver_request_from_recycle_bin', { p_request_id: row.id });
    setBusyId(null);
    if (rpcError) { onNotify(rpcError.message || 'بازیابی درخواست انجام نشد.', 'error'); return; }
    onNotify('درخواست بازیابی شد.');
    void load();
  }

  async function assignLetter(row: RequestRow) {
    const expertId = selectedExperts[row.id];
    if (!expertId) { onNotify('کارشناس دبیرخانه را انتخاب کنید.', 'error'); return; }
    setBusyId(row.id);
    const { error: rpcError } = await supabase.rpc('assign_driver_letter_to_expert', {
      p_request_id: row.id, p_expert_id: expertId, p_note: referralNotes[row.id] ?? null,
    });
    setBusyId(null);
    if (rpcError) { onNotify(rpcError.message || 'ارجاع نامه به کارشناس انجام نشد.', 'error'); return; }
    onNotify('نامه راننده به کارشناس دبیرخانه ارجاع شد.');
    void load();
  }

  async function createOfficialResponse(row: RequestRow) {
    const subjectText = (responseSubjects[row.id] ?? `پاسخ به نامه شماره ${row.request_no}`).trim();
    const bodyText = (responseBodies[row.id] ?? '').trim();
    if (bodyText.length < 10) { onNotify('متن پاسخ رسمی را کامل وارد کنید.', 'error'); return; }
    setBusyId(row.id);
    const { data: letterId, error: rpcError } = await supabase.rpc('create_driver_official_response_letter', {
      p_request_id: row.id, p_subject: subjectText, p_body: bodyText,
    });
    setBusyId(null);
    if (rpcError || !letterId) { onNotify(rpcError?.message || 'ایجاد پیش‌نویس پاسخ رسمی انجام نشد.', 'error'); return; }
    onNotify('پیش‌نویس پاسخ رسمی ایجاد شد؛ در دبیرخانه بررسی و برای امضای مدیر ارجاع می‌شود.');
    void load();
  }

  async function printOfficialResponse(row: RequestRow) {
    if (!row.response_letter_id) return;
    setBusyId(row.id);
    const [{ data: letter, error: letterError }, { data: manager, error: managerError }] = await Promise.all([
      supabase.from('letters').select('letter_no,letter_date,subject,body,correspondent,manager_signed_at,sent_at,status').eq('id', row.response_letter_id).maybeSingle(),
      supabase.functions.invoke('get-manager-signature'),
    ]);
    setBusyId(null);
    if (letterError || !letter || !letter.manager_signed_at || !letter.sent_at || managerError || !manager?.signature_data_url) {
      onNotify('پاسخ رسمی امضاشده هنوز در دسترس نیست.', 'error'); return;
    }
    printLetter({
      letterNo: letter.letter_no, date: letter.letter_date ?? new Date(letter.sent_at).toISOString().slice(0,10),
      subject: letter.subject, body: letter.body, correspondent: letter.correspondent ?? 'راننده',
      direction: 'outgoing', includeLetterhead: true, managerApproved: true,
      managerName: manager.full_name, managerSignature: manager.signature_data_url,
    });
  }

  async function updateStatus(row: RequestRow, status: 'in_review' | 'answered' | 'rejected') {
    const response = responses[row.id] ?? row.response ?? '';
    if ((status === 'answered' || status === 'rejected') && !response.trim()) {
      onNotify('برای پاسخ یا رد درخواست، درج توضیح الزامی است.', 'error');
      return;
    }
    setBusyId(row.id);
    const now = new Date().toISOString();
    const update = status === 'in_review'
      ? { status, response: null, responded_by: null, responded_at: null, updated_at: now }
      : { status, response: response.trim(), responded_by: profile.user_id, responded_at: now, updated_at: now };
    const { error: updateError } = await supabase.from('driver_requests').update(update).eq('id', row.id);
    setBusyId(null);
    if (updateError) { onNotify('ثبت وضعیت درخواست انجام نشد.', 'error'); return; }
    onNotify('وضعیت درخواست به‌روزرسانی شد.');
    void load();
  }

  return (
    <section className="flex flex-col gap-4" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">{isStaff ? 'مکاتبات و درخواست‌های رانندگان' : 'ارسال نامه و درخواست به سازمان'}</h3>
          <p className="mt-1 text-sm text-ink-600">{isStaff ? 'نامه‌ها و درخواست‌های ثبت‌شده رانندگان برای بررسی و پاسخ دبیرخانه.' : 'نامه یا درخواست خود را برای دبیرخانه بفرستید، پیوست اضافه کنید و پاسخ سازمان را پیگیری کنید.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageRequests && <button type="button" className="btn btn-secondary" onClick={() => setShowRecycleBin(value => !value)}>{showRecycleBin ? 'بازگشت به فهرست فعال' : 'سطل بازیافت درخواست‌ها'}</button>}
          <button type="button" className="btn btn-secondary" onClick={() => void load()}><RefreshCw size={15}/>به‌روزرسانی</button>
        </div>
      </header>

      {!isStaff && (
        <form className="panel flex flex-col gap-3" onSubmit={submit}>
          <label className="flex flex-col gap-1 text-sm">نوع مکاتبه
            <select className="field-input" value={requestKind} onChange={e => setRequestKind(e.target.value as 'letter' | 'request')}>
              <option value="request">درخواست اداری</option>
              <option value="letter">نامه خطاب به سازمان</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">{requestKind === 'letter' ? 'موضوع نامه' : 'موضوع درخواست'}<input className="field-input" value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} required placeholder={requestKind === 'letter' ? 'موضوع نامه خطاب به مدیر سازمان' : 'مثلاً درخواست گواهی اشتغال یا تقاضای اداری'}/></label>
          <label className="flex flex-col gap-1 text-sm">{requestKind === 'letter' ? 'متن نامه' : 'شرح درخواست'}<textarea className="field-input" rows={5} value={body} onChange={e => setBody(e.target.value)} maxLength={10000} required placeholder={requestKind === 'letter' ? 'متن نامه و خواسته خود را بنویسید…' : 'شرح کامل درخواست را بنویسید…'}/></label>
          <label className="flex flex-col gap-1 text-sm"><span className="flex items-center gap-2"><Paperclip size={15}/>پیوست‌ها (حداکثر ۵ فایل، PDF یا تصویر تا ۱۰ مگابایت)</span><input className="field-input" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))}/></label>
          {files.length > 0 && <p className="text-xs text-ink-600">{files.map(f => f.name).join('، ')}</p>}
          <button type="submit" className="btn self-start" disabled={busy}><Send size={15}/>{busy ? 'در حال ثبت…' : 'ثبت و ارسال درخواست'}</button>
        </form>
      )}

      {error && <div className="panel text-sm text-error-600">{error}</div>}
      {rows === null && !error && <p className="py-8 text-center text-sm text-ink-500">در حال دریافت درخواست‌ها…</p>}
      {rows && rows.length === 0 && <div className="panel text-center text-sm text-ink-500">{showRecycleBin ? 'درخواست حذف‌شده‌ای در سطل بازیافت وجود ندارد.' : isStaff ? 'درخواستی ثبت نشده است.' : 'هنوز درخواستی ثبت نکرده‌اید.'}</div>}

      {visibleRows.map(row => (
        <article key={row.id} className="panel flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-bold">شماره پیگیری {row.request_no} · {row.subject}</p><p className="mt-1 text-xs font-bold text-brand-700">{row.request_kind === "letter" ? "نامه ارسالی راننده" : "درخواست اداری"}</p><p className="mt-1 text-xs text-ink-500">{formatDate(row.created_at)}{isStaff ? ` · راننده: ${Array.isArray(row.driver) ? row.driver[0]?.name ?? 'نامشخص' : row.driver?.name ?? 'نامشخص'}` : ''}</p></div>
            <span className="rounded-full bg-ink-100 px-3 py-1 text-xs">{STATUS_LABELS[row.status] ?? row.status}</span>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-7">{row.body}</p>
          {row.attachments && row.attachments.length > 0 && <div className="flex flex-col gap-2"><p className="text-xs font-bold">پیوست‌ها</p>{row.attachments.map(file => <div key={file.id} className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 p-2 text-xs"><span className="flex items-center gap-2"><FileText size={14}/>{file.file_name}</span>{file.url ? <a className="btn-tiny" href={file.url} target="_blank" rel="noreferrer"><Download size={13}/>مشاهده فایل</a> : <span>فایل در دسترس نیست</span>}</div>)}</div>}
          {row.response && <div className="rounded-lg border border-brand-100 bg-brand-50/50 p-3"><p className="mb-1 text-xs font-bold text-brand-800">{row.request_kind === 'letter' ? 'متن پاسخ رسمی سازمان' : 'پاسخ سازمان'}</p><p className="whitespace-pre-wrap text-sm leading-7">{row.response}</p></div>}
          {canManageRequests && <div className="flex justify-end border-t border-ink-100 pt-2">
            {showRecycleBin
              ? <button type="button" className="btn-tiny" disabled={busyId === row.id} onClick={() => void restoreRequest(row)}><RotateCcw size={13}/>بازیابی درخواست</button>
              : <button type="button" className="btn-tiny btn-tiny-danger" disabled={busyId === row.id} onClick={() => void archiveRequest(row)}><Trash2 size={13}/>انتقال به سطل بازیافت</button>}
          </div>}
          {!isStaff && row.request_kind === 'letter' && row.response_letter_id && row.status === 'answered' && (
            <button type="button" className="btn self-start" disabled={busyId === row.id} onClick={() => void printOfficialResponse(row)}>
              <FileText size={15}/>چاپ و دریافت نامه رسمی امضاشده مدیر
            </button>
          )}
          {isStaff && row.request_kind === 'letter' && (
            <div className="flex flex-col gap-3 border-t border-ink-100 pt-3">
              <p className="text-sm font-bold">گردش نامه راننده و پاسخ رسمی</p>
              <p className="text-xs text-ink-600">ارجاع به کارشناس، تهیه پیش‌نویس پاسخ رسمی، امضای مدیر سازمان و ارسال پاسخ در همین پرونده پیگیری می‌شود.</p>
              <div className="text-xs text-ink-600">{row.referred_to ? `ارجاع شده در ${formatDate(row.referred_at ?? row.updated_at)}` : 'هنوز به کارشناس ارجاع نشده است'}</div>
              {row.status !== 'answered' && row.status !== 'rejected' && (
                <>
                  <label className="flex flex-col gap-1 text-sm">کارشناس دبیرخانه
                    <select className="field-input" value={selectedExperts[row.id] ?? row.referred_to ?? ''} onChange={e => setSelectedExperts(current => ({ ...current, [row.id]: e.target.value }))}>
                      <option value="">انتخاب کارشناس</option>
                      {staffOptions.map(person => <option key={person.user_id} value={person.user_id}>{person.full_name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm">دستور ارجاع (اختیاری)
                    <input className="field-input" value={referralNotes[row.id] ?? ''} onChange={e => setReferralNotes(current => ({ ...current, [row.id]: e.target.value }))} maxLength={1000}/>
                  </label>
                  <button type="button" className="btn-tiny self-start" disabled={busyId === row.id} onClick={() => void assignLetter(row)}>ارجاع به کارشناس</button>
                  {row.referred_to && (profile.role === 'manager' || profile.role === 'admin' || profile.user_id === row.referred_to) && (
                    <>
                      <label className="flex flex-col gap-1 text-sm">موضوع پاسخ رسمی
                        <input className="field-input" value={responseSubjects[row.id] ?? `پاسخ به نامه شماره ${row.request_no}`} onChange={e => setResponseSubjects(current => ({ ...current, [row.id]: e.target.value }))} maxLength={200}/>
                      </label>
                      <label className="flex flex-col gap-1 text-sm">متن پاسخ رسمی سازمان
                        <textarea className="field-input" rows={5} value={responseBodies[row.id] ?? ''} onChange={e => setResponseBodies(current => ({ ...current, [row.id]: e.target.value }))} maxLength={10000}/>
                      </label>
                      {!row.response_letter_id && <button type="button" className="btn self-start" disabled={busyId === row.id} onClick={() => void createOfficialResponse(row)}>ایجاد پیش‌نویس پاسخ رسمی</button>}
                      {row.response_letter_id && <p className="text-xs text-ink-600">پیش‌نویس پاسخ رسمی در دبیرخانه ایجاد شده؛ برای ارجاع به مدیر و امضاء نهایی، گردش نامه را در صفحه نامه‌های خروجی ادامه دهید.</p>}
                    </>
                  )}
                </>
              )}
            </div>
          )}
          {isStaff && row.request_kind !== 'letter' && row.status !== 'answered' && row.status !== 'rejected' && (
            <div className="flex flex-col gap-2 border-t border-ink-100 pt-3">
              <label className="text-sm">پاسخ / توضیح رسیدگی<textarea className="field-input mt-1" rows={3} value={responses[row.id] ?? row.response ?? ''} onChange={e => setResponses(current => ({ ...current, [row.id]: e.target.value }))} maxLength={10000}/></label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-tiny" disabled={busyId === row.id} onClick={() => void updateStatus(row, 'in_review')}>شروع بررسی</button>
                <button type="button" className="btn-tiny" disabled={busyId === row.id} onClick={() => void updateStatus(row, 'answered')}>ثبت پاسخ نهایی</button>
                <button type="button" className="btn-tiny btn-tiny-danger" disabled={busyId === row.id} onClick={() => void updateStatus(row, 'rejected')}>رد درخواست</button>
              </div>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
