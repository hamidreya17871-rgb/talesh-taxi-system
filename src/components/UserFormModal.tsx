import { useEffect, useState, type FormEvent } from 'react';
import { Save, X } from 'lucide-react';
import { callStaffApi } from '@/lib/staffApi';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import { ROLE_LABELS, ROLE_OPTIONS, type Profile, type StaffRole } from '@/lib/staff';

type DriverOption = { id: string; name: string | null };

type Props = {
  user: Profile | null;
  drivers: DriverOption[];
  canManageManagers: boolean;
  onSaved: () => void;
  onClose: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
};

const GENERIC_ERROR = 'عملیات انجام نشد. لطفاً دوباره تلاش کنید.';

export default function UserFormModal({ user, drivers, canManageManagers, onSaved, onClose, onNotify }: Props) {
  const isEdit = user !== null;
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>(user?.role ?? 'expert');
  const [driverId, setDriverId] = useState(user?.driver_id ?? '');
  const [isActive, setIsActive] = useState(user?.is_active ?? true);
  const [isLineInspector, setIsLineInspector] = useState(user?.is_line_inspector ?? false);
  const [isDisciplinaryCommittee, setIsDisciplinaryCommittee] = useState(user?.is_disciplinary_committee ?? false);
  const [isOrganizationInspector, setIsOrganizationInspector] = useState(user?.is_organization_inspector ?? false);
  const [isLicenseExpert, setIsLicenseExpert] = useState(user?.is_license_expert ?? false);
  const [isSecretariatExpert, setIsSecretariatExpert] = useState(user?.is_secretariat_expert ?? false);
  const [isLineStationExpert, setIsLineStationExpert] = useState(user?.is_line_station_expert ?? false);
  const [isAdministrativeAffairs, setIsAdministrativeAffairs] = useState(user?.is_administrative_affairs ?? false);
  const [isArchivist, setIsArchivist] = useState(user?.is_archivist ?? false);
  const [isLegalExpert, setIsLegalExpert] = useState(user?.is_legal_expert ?? false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [busy, onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (role === 'driver' && !driverId) {
      setError('برای نقش راننده، پرونده راننده را انتخاب کنید.');
      return;
    }
    const normalizedPhone = normalizePhone(phone);
    if (!isEdit && !isValidPhone(normalizedPhone)) {
      setError('شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۳۴۵۶۷۸۹');
      return;
    }

    setBusy(true);
    setError(null);
    const linkedDriverId = role === 'driver' ? driverId : null;
    try {
      if (user) {
        await callStaffApi('update', {
          user_id: user.user_id,
          full_name: fullName,
          role,
          driver_id: linkedDriverId,
          is_active: isActive,
          is_line_inspector: role === 'driver' && isLineInspector,
          is_disciplinary_committee: role === 'expert' && isDisciplinaryCommittee,
          is_organization_inspector: role === 'expert' && isOrganizationInspector,
          is_license_expert: role === 'expert' && isLicenseExpert,
          is_secretariat_expert: role === 'expert' && isSecretariatExpert,
          is_line_station_expert: role === 'expert' && isLineStationExpert,
          is_administrative_affairs: role === 'expert' && isAdministrativeAffairs,
          is_archivist: role === 'expert' && isArchivist,
          is_legal_expert: role === 'expert' && isLegalExpert,
          ...(password ? { password } : {}),
        });
      } else {
        await callStaffApi('create', {
          full_name: fullName,
          phone: normalizedPhone,
          password,
          role,
          driver_id: linkedDriverId,
          is_line_inspector: role === 'driver' && isLineInspector,
          is_disciplinary_committee: role === 'expert' && isDisciplinaryCommittee,
          is_organization_inspector: role === 'expert' && isOrganizationInspector,
          is_license_expert: role === 'expert' && isLicenseExpert,
          is_secretariat_expert: role === 'expert' && isSecretariatExpert,
          is_line_station_expert: role === 'expert' && isLineStationExpert,
          is_administrative_affairs: role === 'expert' && isAdministrativeAffairs,
          is_archivist: role === 'expert' && isArchivist,
          is_legal_expert: role === 'expert' && isLegalExpert,
        });
      }
      onNotify(isEdit ? 'اطلاعات کاربر ذخیره شد' : 'کاربر جدید ساخته شد');
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : GENERIC_ERROR);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-[18px]" onClick={() => !busy && onClose()}>
      <div className="panel w-full max-w-[460px] animate-pop-in" onClick={event => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">{isEdit ? 'ویرایش کاربر' : 'افزودن کاربر'}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} aria-label="بستن">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-[13px]">
          <div className="flex flex-col gap-[7px]">
            <label htmlFor="user-name" className="text-xs text-ink-600">نام و نام خانوادگی</label>
            <input id="user-name" required value={fullName} onChange={e => setFullName(e.target.value)} className="field-input" />
          </div>

          {!isEdit && (
            <div className="flex flex-col gap-[7px]">
              <label htmlFor="user-phone" className="text-xs text-ink-600">شماره موبایل</label>
              <input id="user-phone" type="tel" inputMode="tel" required dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} className="field-input" />
            </div>
          )}

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="user-password" className="text-xs text-ink-600">
              {isEdit ? 'رمز عبور جدید (اختیاری)' : 'رمز عبور (حداقل ۸ نویسه)'}
            </label>
            <input
              id="user-password"
              type="password"
              required={!isEdit}
              minLength={isEdit ? undefined : 8}
              dir="ltr"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="field-input"
            />
          </div>

          <div className="flex flex-col gap-[7px]">
            <label htmlFor="user-role" className="text-xs text-ink-600">نقش</label>
            <select id="user-role" value={role} onChange={e => setRole(e.target.value as StaffRole)} className="field-input">
              {ROLE_OPTIONS.filter(option => option !== 'manager' || canManageManagers).map(option => (
                <option key={option} value={option}>{ROLE_LABELS[option]}</option>
              ))}
            </select>
          </div>

          {role === 'driver' && (
            <div className="flex flex-col gap-[7px]">
              <label htmlFor="user-driver" className="text-xs text-ink-600">پرونده راننده</label>
              <select id="user-driver" value={driverId} onChange={e => setDriverId(e.target.value)} className="field-input">
                <option value="">انتخاب کنید</option>
                {drivers.map(driver => (
                  <option key={driver.id} value={driver.id}>{driver.name ?? 'بدون نام'}</option>
                ))}
              </select>
            </div>
          )}

          {role === 'expert' && (
            <div className="flex flex-col gap-3 rounded-xl border border-ink-200 p-3">
              <p className="text-xs font-bold text-ink-700">سمت تخصصی کارشناس (قابل انتخاب هم‌زمان)</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isOrganizationInspector} onChange={e => setIsOrganizationInspector(e.target.checked)} /> بازرس سازمان</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isDisciplinaryCommittee} onChange={e => setIsDisciplinaryCommittee(e.target.checked)} /> کارشناس کمیته انضباطی</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isLicenseExpert} onChange={e => setIsLicenseExpert(e.target.checked)} /> کارشناس صدور پروانه</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isSecretariatExpert} onChange={e => setIsSecretariatExpert(e.target.checked)} /> کارشناس دبیرخانه</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isLineStationExpert} onChange={e => setIsLineStationExpert(e.target.checked)} /> کارشناس ایستگاه و خط (ویرایش و اختصاص رانندگان)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isAdministrativeAffairs} onChange={e => setIsAdministrativeAffairs(e.target.checked)} /> امور اداری</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isArchivist} onChange={e => setIsArchivist(e.target.checked)} /> بایگان</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isLegalExpert} onChange={e => setIsLegalExpert(e.target.checked)} /> کارشناس حقوقی</label>
            </div>
          )}

          {isEdit && role === 'driver' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isLineInspector} onChange={e => setIsLineInspector(e.target.checked)} />
              بازرس خط (هم‌زمان با حفظ نقش رانندگی)
            </label>
          )}

          {isEdit && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} />
              حساب فعال باشد
            </label>
          )}

          {error && <p className="text-sm text-error-500">{error}</p>}

          <button type="submit" className="btn mt-2" disabled={busy}>
            <Save size={16} />
            {busy ? 'لطفاً صبر کنید…' : 'ذخیره'}
          </button>
        </form>
      </div>
    </div>
  );
}
