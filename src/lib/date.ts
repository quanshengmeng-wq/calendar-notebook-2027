export const YEAR = 2027;

export interface MonthCell {
  date: string;
  day: number;
  inMonth: boolean;
  weekday: number;
}

export interface WeekInfo {
  index: number;
  start: string;
  end: string;
  days: string[];
  key: string;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isValidYmd(value: string | undefined | null): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function ymd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function toYmd(date: Date): string {
  return ymd(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function fromYmd(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(value: string, days: number): string {
  const dt = fromYmd(value);
  dt.setDate(dt.getDate() + days);
  return toYmd(dt);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function weekdayOf(value: string): number {
  return fromYmd(value).getDay();
}

export function startOfWeek(value: string, weekStart: 0 | 1): string {
  const wd = weekdayOf(value);
  const diff = weekStart === 1 ? (wd === 0 ? -6 : 1 - wd) : -wd;
  return addDays(value, diff);
}

export function getMonthMatrix(year: number, month: number, weekStart: 0 | 1): MonthCell[] {
  const first = ymd(year, month, 1);
  const start = startOfWeek(first, weekStart);
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i++) {
    const date = addDays(start, i);
    const dt = fromYmd(date);
    cells.push({
      date,
      day: dt.getDate(),
      inMonth: dt.getFullYear() === year && dt.getMonth() + 1 === month,
      weekday: dt.getDay(),
    });
  }
  // Always keep 6 rows so the month grid height stays stable.
  return cells;
}

export function getWeekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function getWeeksForYear(year: number, weekStart: 0 | 1): WeekInfo[] {
  const first = startOfWeek(ymd(year, 1, 1), weekStart);
  const weeks: WeekInfo[] = [];
  let cur = first;
  let index = 1;
  while (cur <= ymd(year, 12, 31)) {
    weeks.push({
      index,
      start: cur,
      end: addDays(cur, 6),
      days: getWeekDays(cur),
      key: cur,
    });
    cur = addDays(cur, 7);
    index++;
  }
  return weeks;
}

export function weekKeyOf(date: string, weekStart: 0 | 1): string {
  return startOfWeek(date, weekStart);
}

export function todayClamped(): string {
  const today = toYmd(new Date());
  return today.startsWith(`${YEAR}-`) ? today : `${YEAR}-01-01`;
}

export function monthOf(date: string): number {
  return Number(date.slice(5, 7));
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

export function monthName(month: number, lang: 'zh' | 'en'): string {
  if (lang === 'zh') return `${month}月`;
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return names[month - 1] ?? String(month);
}

export function formatMonthTitle(year: number, month: number, lang: 'zh' | 'en'): string {
  return lang === 'zh' ? `${year}年${month}月` : `${monthName(month, 'en')} ${year}`;
}

export function weekdayName(weekday: number, lang: 'zh' | 'en', long = false): string {
  const zhShort = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const zhLong = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const enShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const enLong = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (lang === 'zh') return long ? zhLong[weekday] : zhShort[weekday];
  return long ? enLong[weekday] : enShort[weekday];
}

export function formatDateHuman(value: string, lang: 'zh' | 'en', withWeekday = true): string {
  const dt = fromYmd(value);
  const wd = weekdayName(dt.getDay(), lang, true);
  if (lang === 'zh') {
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日${withWeekday ? ` ${wd}` : ''}`;
  }
  const month = monthName(dt.getMonth() + 1, 'en');
  return withWeekday ? `${wd}, ${month} ${dt.getDate()}, ${dt.getFullYear()}` : `${month} ${dt.getDate()}, ${dt.getFullYear()}`;
}

export function formatRange(start: string, end: string, lang: 'zh' | 'en'): string {
  const a = fromYmd(start);
  const b = fromYmd(end);
  if (lang === 'zh') return `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日 – ${b.getMonth() + 1}月${b.getDate()}日`;
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  if (sameMonth) return `${monthName(a.getMonth() + 1, 'en')} ${a.getDate()} – ${b.getDate()}, ${b.getFullYear()}`;
  return `${monthName(a.getMonth() + 1, 'en')} ${a.getDate()} – ${monthName(b.getMonth() + 1, 'en')} ${b.getDate()}, ${b.getFullYear()}`;
}

export function formatTimestamp(iso: string, lang: 'zh' | 'en'): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const y = dt.getFullYear();
  const m = pad2(dt.getMonth() + 1);
  const d = pad2(dt.getDate());
  const hh = pad2(dt.getHours());
  const mm = pad2(dt.getMinutes());
  return lang === 'zh' ? `${y}-${m}-${d} ${hh}:${mm}` : `${y}-${m}-${d} ${hh}:${mm}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
