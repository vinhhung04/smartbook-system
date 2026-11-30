import type { ReportExportPage } from '@/services/borrow';

const DAY_MS = 86_400_000;
const VIETNAM_OFFSET_MS = 7 * 3_600_000;

export function reportDay(value: Date | string): string {
  return new Date(new Date(value).getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

/** Calendar days in Vietnam, with an exclusive upper bound at midnight. */
export function reportPeriod(days: number | null, now = new Date()) {
  const midnight = Date.parse(`${reportDay(now)}T00:00:00+07:00`);
  const end = midnight + DAY_MS;
  const asIso = (time: number) => new Date(time).toISOString();
  return {
    to: asIso(end),
    from: days ? asIso(end - days * DAY_MS) : undefined,
    previousFrom: days ? asIso(end - 2 * days * DAY_MS) : undefined,
  };
}

/** Collect only on export. A failed batch aborts the export, without saving a partial file. */
export async function collectReportRows<T>(fetchPage: (cursor: string) => Promise<ReportExportPage<T>>) {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = 'start';
  while (cursor !== null) {
    if (seen.has(cursor)) throw new Error('Không thể tiếp tục tải dữ liệu xuất báo cáo');
    seen.add(cursor);
    const response: ReportExportPage<T> = await fetchPage(cursor);
    rows.push(...response.data);
    cursor = response.meta.nextCursor;
  }
  return rows;
}
