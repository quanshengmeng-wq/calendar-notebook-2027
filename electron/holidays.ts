import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { HolidayDataset, HolidayYearData } from '../src/shared/types';

const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const MIN_HOLIDAY_YEAR = 1900;
export const MAX_HOLIDAY_YEAR = 2100;

const holidayDaySchema = z.object({
  date: z.string(),
  name: z.string().min(1),
  type: z.enum(['holiday', 'workday']),
  note: z.string().optional(),
});

const holidayYearSchema = z.object({
  year: z.number().int(),
  version: z.string().min(1),
  source: z.string().min(1),
  sourceUrl: z.string().min(1),
  updatedAt: z.string().min(1),
  holidays: z.array(holidayDaySchema).min(1),
});

const holidayDatasetSchema = holidayYearSchema.extend({
  extraYears: z.array(holidayYearSchema).optional(),
});

export function isValidYmd(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function validateYearData(data: HolidayYearData, label: string, seenDates: Set<string>): void {
  if (!Number.isInteger(data.year) || data.year < MIN_HOLIDAY_YEAR || data.year > MAX_HOLIDAY_YEAR) {
    throw new Error(`${label}year 必须在 ${MIN_HOLIDAY_YEAR}–${MAX_HOLIDAY_YEAR} 之间`);
  }
  if (!/^https?:\/\//.test(data.sourceUrl)) throw new Error(`${label}sourceUrl 必须是 http(s) 链接`);
  const prefix = `${data.year}-`;
  for (const [i, item] of data.holidays.entries()) {
    if (!isValidYmd(item.date)) throw new Error(`${label}holidays[${i}].date 不是合法日期`);
    if (!item.date.startsWith(prefix)) throw new Error(`${label}holidays[${i}].date 必须属于 ${data.year} 年`);
    if (seenDates.has(item.date)) throw new Error(`${label}节假日日期重复：${item.date}`);
    seenDates.add(item.date);
    if (!item.name.trim()) throw new Error(`${label}holidays[${i}].name 不能为空`);
  }
}

export function validateHolidayDataset(input: unknown): HolidayDataset {
  const parsed = holidayDatasetSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`节假日数据格式不正确：${first?.path.join('.') || 'root'} ${first?.message || ''}`.trim());
  }
  const data = parsed.data as HolidayDataset;
  const seenDates = new Set<string>();
  validateYearData(data, '', seenDates);
  const seenYears = new Set<number>([data.year]);
  for (const [i, extra] of (data.extraYears ?? []).entries()) {
    if (seenYears.has(extra.year)) throw new Error(`节假日数据年份重复：${extra.year}`);
    seenYears.add(extra.year);
    validateYearData(extra, `extraYears[${i}].`, seenDates);
  }
  if (data.extraYears && data.extraYears.length === 0) {
    const { extraYears: _empty, ...rest } = data;
    return rest;
  }
  return data;
}

/**
 * Merge a newly imported dataset into the existing one, replacing only the
 * imported year(s) and keeping every other stored year intact.
 */
export function mergeHolidayDatasets(existing: HolidayDataset, incoming: HolidayDataset): HolidayDataset {
  const byYear = new Map<number, HolidayYearData>();
  for (const item of [existing, ...(existing.extraYears ?? [])]) byYear.set(item.year, item);
  for (const item of [incoming, ...(incoming.extraYears ?? [])]) byYear.set(item.year, item);
  const primary = byYear.get(existing.year) ?? byYear.get(incoming.year);
  if (!primary) throw new Error('节假日数据为空');
  const extraYears = [...byYear.values()]
    .filter((item) => item.year !== primary.year)
    .sort((a, b) => a.year - b.year);
  return validateHolidayDataset(extraYears.length > 0 ? { ...primary, extraYears } : { ...primary });
}

export function readHolidayFile(filePath: string): HolidayDataset {
  const raw = fs.readFileSync(filePath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`节假日 JSON 解析失败：${(err as Error).message}`);
  }
  return validateHolidayDataset(parsed);
}

export function bundledHolidaysPath(resourceDir: string, appPath: string): string {
  const packagedCandidate = path.join(resourceDir, 'holidays-2027.json');
  if (fs.existsSync(packagedCandidate)) return packagedCandidate;
  return path.join(appPath, 'resources', 'holidays-2027.json');
}
