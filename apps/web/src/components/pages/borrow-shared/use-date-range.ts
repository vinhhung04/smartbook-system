import { useCallback, useState } from 'react';

// `yyyy-mm-dd` from <input type="date"> read as a local calendar day.
function localDay(value: string, addDays = 0): string {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d + addDays).toISOString();
}

/** A from/to day range for the staff lists; `params` is the server's `from` (inclusive) / `to` (exclusive). */
export function useDateRange() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const valid = !(from && to && from > to);
  const params = valid
    ? { ...(from && { from: localDay(from) }), ...(to && { to: localDay(to, 1) }) }
    : {};
  /** For lists filtered in the browser: whether a timestamp falls in the range (no range: everything). */
  const contains = useCallback((value: string | Date | null | undefined) => {
    if (!params.from && !params.to) return true;
    if (!value) return false;
    const t = new Date(value).getTime();
    return (!params.from || t >= new Date(params.from).getTime()) && (!params.to || t < new Date(params.to).getTime());
  }, [params.from, params.to]);
  return { from, to, setFrom, setTo, params, contains, active: Boolean(from || to) };
}
