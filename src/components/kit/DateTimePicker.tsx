import { useEffect, useState } from 'react';
import { DatePicker } from './DatePicker';

/** Local datetime string, in the same YYYY-MM-DDTHH:mm form as datetime-local. */
export function DateTimePicker({ value, onValueChange, disabled, label, onValidityChange }: {
  value: string; onValueChange: (value: string) => void; disabled?: boolean; label: string;
  onValidityChange?: (valid: boolean) => void;
}) {
  const [time, setTime] = useState(value.slice(11, 16) || '00:00');
  useEffect(() => { setTime(value.slice(11, 16) || '00:00'); }, [value]);
  const date = value.slice(0, 10);
  return <div className="dtx-datetime">
    <DatePicker aria-label={label} value={date || null} disabled={disabled} onValueChange={day => {
      if (!day) { onValueChange(''); return; }
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) onValueChange(`${day}T${time}`);
    }} />
    <input className="dtx-input" type="text" inputMode="numeric" placeholder="HH:mm" aria-label={`${label} (HH:mm)`}
      value={time} disabled={disabled} onChange={event => {
        const next = event.target.value;
        const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(next);
        event.target.setCustomValidity(valid ? '' : 'HH:mm');
        setTime(next);
        onValidityChange?.(valid);
        if (date && valid) onValueChange(`${date}T${next}`);
      }} />
  </div>;
}
