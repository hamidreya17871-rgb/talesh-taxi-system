import { useCallback, useEffect, useState } from 'react';
import { Send, UserRound, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { LetterRecord } from '@/components/LetterFormModal';
import type { Profile } from '@/lib/staff';

type DriverOption = { id: string; name: string | null };
type DeliveryRow = {
  id: string;
  recipient_driver_id: string;
  created_at: string;
  drivers: { name: string | null } | { name: string | null }[] | null;
};

export default function DriverLetterDispatch({ letter, profile, onNotify }: {
  letter: LetterRecord;
  profile: Profile;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}) {
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [selectedDriver, setSelectedDriver] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const canSend = profile.is_disciplinary_committee !== true && (
    profile.role === 'manager'
    || (profile.role === 'expert' && profile.is_secretariat_expert === true)
  );
  const isReady = letter.direction === 'outgoing' && letter.status === 'صادر شده'
    && Boolean(letter.manager_signed_at) && Boolean(letter.sent_at);

  const load = useCallback(async () => {
    if (!canSend || !isReady) return;
    setLoading(true);
    const [profileResult, deliveryResult] = await Promise.all([
      supabase.from('profiles')
        .select('driver_id')
        .eq('role', 'driver')
        .eq('is_active', true)
        .eq('approval_status', 'approved')
        .not('driver_id', 'is', null),
      supabase.from('driver_messages')
        .select('id, recipient_driver_id, created_at, drivers(name)')
        .eq('message_type', 'official_letter')
        .eq('letter_id', letter.id)
        .order('created_at', { ascending: false }),
    ]);
    const driverIds = [...new Set((profileResult.data ?? []).map(row => row.driver_id).filter((id): id is string => Boolean(id)))];
    const driverResult = driverIds.length
      ? await supabase.from('drivers').select('id, name').in('id', driverIds).order('name', { ascending: true })
      : { data: [], error: null };
    setLoading(false);
    if (profileResult.error || driverResult.error || deliveryResult.error) {
      onNotify('فهرست رانندگان دارای حساب فعال یا سابقه ارسال نامه دریافت نشد.', 'error');
      return;
    }
    setDrivers((driverResult.data ?? []) as DriverOption[]);
    setDeliveries((deliveryResult.data ?? []) as unknown as DeliveryRow[]);
  }, [canSend, isReady, letter.id, onNotify]);

  useEffect(() => { void load(); }, [load]);

  async function sendToSelectedDriver() {
    if (!selectedDriver || !canSend || !isReady) return;
    if (!window.confirm('این نامه رسمی فقط برای راننده انتخاب‌شده ارسال شود؟')) return;
    setSending(true);
    const { data, error } = await supabase.from('driver_messages').insert({
      message_type: 'official_letter',
      letter_id: letter.id,
      recipient_driver_id: selectedDriver,
      body: 'نامه رسمی دبیرخانه',
    }).select('id').single();
    setSending(false);
    if (error || !data) {
      onNotify(error?.code === '23505'
        ? 'این نامه قبلاً برای این راننده ارسال شده است.'
        : 'ارسال نامه انجام نشد؛ وضعیت تأیید و مجوز دبیرخانه را بررسی کنید.', 'error');
      return;
    }
    onNotify('نامه رسمی برای راننده انتخاب‌شده ارسال شد.');
    setSelectedDriver('');
    void load();
  }

  if (!canSend || !isReady) return null;

  return (
    <section className="rounded-lg border border-brand-200 bg-brand-50/40 p-3">
      <div className="flex items-center gap-2 text-sm font-bold text-brand-900">
        <Send size={15} /> ارسال نسخه اختصاصی به راننده
      </div>
      <p className="mt-1 text-xs leading-5 text-ink-600">هر ارسال فقط به یک راننده دارای حساب کاربری فعال انجام می‌شود. متن و پیوست‌های نامه رسمی در پنل او قرار می‌گیرد و مشاهده آن ثبت می‌شود.</p>
      {drivers.length === 0 && !loading && <p className="mt-2 text-xs text-amber-700">راننده‌ای با حساب کاربری فعال و تأییدشده متصل به پرونده رانندگی پیدا نشد؛ ابتدا حساب راننده را فعال و به پرونده او متصل کنید.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="min-w-[220px] flex-1">
          <span className="mb-1 block text-xs text-ink-600">انتخاب راننده</span>
          <select className="field-input" value={selectedDriver} onChange={event => setSelectedDriver(event.target.value)} disabled={loading || sending}>
            <option value="">انتخاب کنید…</option>
            {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name}</option>)}
          </select>
        </label>
        <button type="button" className="btn self-end" disabled={!selectedDriver || sending || loading} onClick={() => void sendToSelectedDriver()}>
          <Send size={14} />{sending ? 'در حال ارسال…' : 'ارسال به همین راننده'}
        </button>
      </div>
      <div className="mt-3 border-t border-brand-100 pt-2">
        <p className="mb-2 flex items-center gap-2 text-xs font-bold text-ink-700"><Users size={14} /> سابقه ارسال اختصاصی ({deliveries.length})</p>
        {deliveries.length === 0 && <p className="text-xs text-ink-500">هنوز برای راننده‌ای ارسال نشده است.</p>}
        {deliveries.map(row => {
          const driver = Array.isArray(row.drivers) ? row.drivers[0] : row.drivers;
          return (
            <div key={row.id} className="flex items-center justify-between gap-2 border-t border-brand-100 py-2 first:border-0">
              <span className="flex items-center gap-2 text-sm"><UserRound size={14} />{driver?.name ?? 'راننده ثبت‌شده'}</span>
              <span className="text-[11px] text-ink-500">{new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.created_at))}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
