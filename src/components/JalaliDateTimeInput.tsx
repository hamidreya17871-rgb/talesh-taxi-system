import JalaliDateInput from '@/components/JalaliDateInput';

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
};

export default function JalaliDateTimeInput({ id, value, onChange, required }: Props) {
  const date = value.slice(0, 10);
  const time = value.length >= 16 ? value.slice(11, 16) : '';

  function updateDate(nextDate: string) {
    onChange(nextDate ? `${nextDate}T${time || '12:00'}` : '');
  }

  function updateTime(nextTime: string) {
    if (!date) return;
    onChange(`${date}T${nextTime || '12:00'}`);
  }

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_120px]" dir="rtl">
      <JalaliDateInput id={`${id}-date`} value={date} onChange={updateDate} required={required} />
      <label className="flex flex-col gap-1 text-xs text-ink-600">
        <span>ساعت</span>
        <input
          type="time"
          value={time}
          onChange={event => updateTime(event.target.value)}
          disabled={!date}
          required={required && Boolean(date)}
          className="field-input"
          dir="ltr"
        />
      </label>
    </div>
  );
}
