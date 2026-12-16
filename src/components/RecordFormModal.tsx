import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { entityConfigs, type EntityKey, type FieldDef, type FleetRecord, type RecordPayload } from '@/lib/fleetConfig';
import JalaliDateInput from '@/components/JalaliDateInput';
import PlateInput from '@/components/PlateInput';

type RecordFormModalProps = {
  entity: EntityKey;
  record: FleetRecord | null;
  drivers: FleetRecord[];
  onSave: (payload: RecordPayload, photoFile?: File | null) => Promise<boolean>;
  onClose: () => void;
};

type FormValues = Record<string, string>;

function initialValues(fields: FieldDef[], record: FleetRecord | null): FormValues {
  return Object.fromEntries(
    fields.map(field => {
      if (record) return [field.key, String(record[field.key] ?? '')];
      return [field.key, field.type === 'select' ? (field.options?.[0] ?? '') : ''];
    })
  );
}

function toPayload(fields: FieldDef[], values: FormValues): RecordPayload {
  return Object.fromEntries(
    fields.map(field => {
      const value = values[field.key].trim();
      if (value === '') return [field.key, null];
      return [field.key, field.type === 'number' ? Number(value) : value];
    })
  );
}

export default function RecordFormModal({ entity, record, drivers, onSave, onClose }: RecordFormModalProps) {
  const config = entityConfigs[entity];
  const [values, setValues] = useState<FormValues>(() => initialValues(config.fields, record));
  const [saving, setSaving] = useState(false);
  const [driverSearch, setDriverSearch] = useState('');
  const [driverPhoto, setDriverPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function updateField(key: string) {
    return (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValues(prev => ({ ...prev, [key]: event.target.value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const saved = await onSave(toPayload(config.fields, values), entity === 'drivers' ? driverPhoto : null);
    if (!saved) setSaving(false);
  }

  return (
    <div
      className="fixed inset-0 z-[5] flex items-center justify-center bg-[#0b2824a6] p-[18px] animate-fade-in"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-form-title"
        className="max-h-[90vh] w-full max-w-[560px] animate-pop-in overflow-auto rounded-[18px] bg-white p-6 shadow-[0_20px_70px_#0003]"
      >
        <h3 id="record-form-title" className="mb-[18px] text-lg font-bold">
          {record ? 'ویرایش ' : 'افزودن '}
          {config.singular}
        </h3>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-[13px] max-[650px]:grid-cols-1">
            {config.fields.map(field => {
              const fullWidth = field.type === 'textarea' || field.required;
              const id = `field-${field.key}`;
              const value = values[field.key];
              return (
                <div key={field.key} className={`flex flex-col gap-[7px] ${fullWidth ? 'col-span-full' : ''}`}>
                  <label htmlFor={id} className="text-xs text-ink-600">
                    {field.label}
                  </label>
                  {field.type === 'select' ? (
                    <select id={id} value={value} onChange={updateField(field.key)} className="field-input">
                      {field.options?.map(option => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'driver' ? (
                    <div className="flex flex-col gap-2">
                      <input type="search" value={driverSearch} onChange={event => setDriverSearch(event.target.value)} placeholder="جست‌وجوی نام راننده…" className="field-input" aria-label="جست‌وجوی راننده"/>
                      <select id={id} value={value} onChange={updateField(field.key)} className="field-input">
                        <option value="">بدون راننده</option>
                        {drivers.filter(driver => String(driver.name ?? '').toLocaleLowerCase('fa').includes(driverSearch.trim().toLocaleLowerCase('fa'))).map(driver => (
                          <option key={driver.id} value={driver.id}>
                            {String(driver.name ?? '')}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : field.type === 'textarea' ? (
                    <textarea id={id} value={value} onChange={updateField(field.key)} rows={3} className="field-input min-h-[75px] resize-y" />
                  ) : field.type === 'plate' ? (
                    <PlateInput
                      id={id}
                      value={value}
                      required={field.required}
                      onChange={plate => setValues(prev => ({ ...prev, [field.key]: plate }))}
                    />
                  ) : field.type === 'date' ? (
                    <JalaliDateInput id={id} value={value} onChange={next => setValues(prev => ({ ...prev, [field.key]: next }))} required={field.required} />
                  ) : (
                    <input
                      id={id}
                      type={field.type}
                      value={value}
                      required={field.required}
                      onChange={updateField(field.key)}
                      className="field-input"
                    />
                  )}
                </div>
              );
            })}
          </div>
          {entity === 'drivers' && (
            <div className="mt-4 flex flex-col gap-2">
              <label htmlFor="driver-record-photo" className="text-xs text-ink-600">عکس پرسنلی راننده (JPG / PNG / WebP، حداکثر ۵ مگابایت)</label>
              <input
                id="driver-record-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="field-input"
                onChange={event => {
                  const file = event.target.files?.[0] ?? null;
                  if (file && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
                    setDriverPhoto(null);
                    setPhotoError(file.size > 5 * 1024 * 1024 ? 'حجم عکس نباید بیشتر از ۵ مگابایت باشد.' : 'فقط عکس JPG، PNG یا WebP قابل قبول است.');
                    event.target.value = '';
                    return;
                  }
                  setPhotoError(null);
                  setDriverPhoto(file);
                }}
              />
              {driverPhoto && <p className="text-xs text-ink-600">عکس انتخاب‌شده: {driverPhoto.name}</p>}
              {record && <p className="text-xs text-ink-500">در صورت انتخاب عکس جدید، تصویر قبلی با عکس جدید جایگزین می‌شود.</p>}
              {photoError && <p className="text-xs text-error-500">{photoError}</p>}
            </div>
          )}
          <div className="mt-5 flex gap-2">
            <button type="submit" className="btn" disabled={saving}>
              {saving ? 'در حال ذخیره…' : 'ذخیره'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              انصراف
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
