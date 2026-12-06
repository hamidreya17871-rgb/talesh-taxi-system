import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function DisciplinaryCaseAdminActions({ reportId, onDeleted }: { reportId: string; onDeleted: () => void }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc('is_system_admin').then(({ data }) => { if (active) setIsAdmin(data === true); });
    return () => { active = false; };
  }, []);
  if (!isAdmin) return null;
  async function remove() {
    if (!window.confirm('این پرونده از کارتابل‌های فعال خارج و به‌صورت قابل‌بازیابی بایگانی می‌شود. ادامه می‌دهید؟')) return;
    const reason = window.prompt('علت حذف / بایگانی پرونده (اختیاری):') ?? '';
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_soft_delete_violation_case', { p_report_id: reportId, p_reason: reason });
    setBusy(false);
    if (error || data !== true) { window.alert('حذف پرونده انجام نشد. مجوز مدیرکل یا وضعیت پرونده را بررسی کنید.'); return; }
    onDeleted();
  }
  return <button type="button" className="btn-tiny btn-tiny-danger self-start" disabled={busy} onClick={() => void remove()}><Trash2 size={13}/>{busy ? 'در حال بایگانی…' : 'حذف پرونده (مدیرکل)'}</button>;
}
