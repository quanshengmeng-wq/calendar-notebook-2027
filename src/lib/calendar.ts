import { Solar } from 'lunar-javascript';
import type { HolidayDataset, HolidayDay } from '../shared/types';
import { fromYmd } from './date';

export interface DayMeta {
  lunarText: string;
  lunarMonth: string;
  lunarDay: string;
  ganzhi: string;
  zodiac: string;
  jieQi: string;
  festivals: string[];
  holiday: HolidayDay | null;
}

const metaCache = new Map<string, Omit<DayMeta, 'holiday'>>();

export function holidayLookup(dataset: HolidayDataset | null | undefined): Map<string, HolidayDay> {
  const map = new Map<string, HolidayDay>();
  if (!dataset) return map;
  for (const item of dataset.holidays) map.set(item.date, item);
  for (const extra of dataset.extraYears ?? []) {
    for (const item of extra.holidays) map.set(item.date, item);
  }
  return map;
}

function computeLunar(date: string): Omit<DayMeta, 'holiday'> {
  const cached = metaCache.get(date);
  if (cached) return cached;
  const [y, m, d] = date.split('-').map(Number);
  const solar = Solar.fromYmd(y, m, d);
  const lunar = solar.getLunar();
  const lunarMonth = `${lunar.getMonthInChinese()}月`;
  const lunarDay = lunar.getDayInChinese();
  const jieQi = lunar.getJieQi() || '';
  const festivals = Array.from(new Set([...solar.getFestivals(), ...lunar.getFestivals()])).filter(Boolean);
  const meta = {
    lunarText: lunarDay === '初一' ? lunarMonth : lunarDay,
    lunarMonth,
    lunarDay,
    ganzhi: `${lunar.getYearInGanZhi()}年`,
    zodiac: lunar.getYearShengXiao(),
    jieQi,
    festivals,
  };
  metaCache.set(date, meta);
  return meta;
}

export function getDayMeta(date: string, holidayMap: Map<string, HolidayDay>): DayMeta {
  return { ...computeLunar(date), holiday: holidayMap.get(date) ?? null };
}

/** Small text shown under the solar day number inside calendar cells. */
export function cellSubLabel(meta: DayMeta): string {
  if (meta.jieQi) return meta.jieQi;
  if (meta.festivals.length > 0) return meta.festivals[0];
  return meta.lunarText;
}

/** The 2–4 characters of lunar day shown in the cell footer. */
export function lunarCellLabel(meta: DayMeta): string {
  return meta.lunarText;
}

export function festivalsText(meta: DayMeta): string {
  return meta.festivals.join(' · ');
}

export function holidayLabel(item: HolidayDay | null): string {
  return item ? item.name : '';
}

export function isOffDay(meta: DayMeta): boolean {
  return meta.holiday?.type === 'holiday';
}

export function isAdjustedWorkday(meta: DayMeta): boolean {
  return meta.holiday?.type === 'workday';
}

export function nowTime(date: string): string {
  const dt = fromYmd(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function isoNow(): string {
  return new Date().toISOString();
}

/** Format minutes after midnight as HH:mm. */
export function minutesToTime(total: number): string {
  const safe = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

export function timeToMinutes(time: string): number {
  if (!/^\d{2}:\d{2}$/.test(time)) return 0;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Sort events: all-day first, then by start time; stable by created order. */
export function sortEvents<
  T extends { allDay: boolean; startTime: string | null; endTime: string | null; title: string },
>(events: T[]): T[] {
  return [...events].sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    const aStart = a.startTime ?? '';
    const bStart = b.startTime ?? '';
    if (aStart !== bStart) return aStart.localeCompare(bStart);
    const aEnd = a.endTime ?? '';
    const bEnd = b.endTime ?? '';
    if (aEnd !== bEnd) return aEnd.localeCompare(bEnd);
    return a.title.localeCompare(b.title);
  });
}
