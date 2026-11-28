import { useState, type FormEvent } from 'react';
import { parseNumber } from './parseNumber.js';

export function NumberInput({ unit, current, disabled, onSubmit }: { unit?: string; current?: number; disabled?: boolean; onSubmit: (value: number) => void }) {
  const [text, setText] = useState(current !== undefined ? String(current).replace('.', ',') : '');
  const value = parseNumber(text);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value !== null) onSubmit(value);
  };
  return (
    <form className="answers" onSubmit={submit}>
      <label className="field">
        Твоят отговор{unit ? ` (${unit})` : ''}
        <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} autoComplete="off" />
      </label>
      <button className="btn primary" disabled={disabled || value === null}>{current !== undefined ? 'Промени отговора' : 'Изпрати'}</button>
    </form>
  );
}
