import { useState } from 'react';

// `yyyy-mm-dd` from <input type="date"> read as a local calendar day.
function localDay(value: string, addDays = 0): string {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d + addDays).toISOString();
}

/** A from/to day range for the staff borrow lists; `params` is the server's `from` (inclusive) / `to` (exclusive). */
export function useDateRange() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const valid = !(from && to && from > to);
  const params = valid
    ? { ...(from && { from: localDay(from) }), ...(to && { to: localDay(to, 1) }) }
    : {};
  return { from, to, setFrom, setTo, params, active: Boolean(from || to) };
}
