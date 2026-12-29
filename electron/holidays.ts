import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { HolidayDataset } from '../src/shared/types';

const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const holidayDaySchema = z.object({
  date: z.string(),
  name: z.string().min(1),
  type: z.enum(['holiday', 'workday']),
  note: z.string().optional(),
});

const holidayDatasetSchema = z.object({
  year: z.number().int(),
  version: z.string().min(1),
  source: z.string().min(1),
  sourceUrl: z.string().min(1),
  updatedAt: z.string().min(1),
  holidays: z.array(holidayDaySchema).min(1),
});

export function isValidYmd(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function validateHolidayDataset(input: unknown): HolidayDataset {
  const parsed = holidayDatasetSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`节假日数据格式不正确：${first?.path.join('.') || 'root'} ${first?.message || ''}`.trim());
  }
  const data = parsed.data as HolidayDataset;
  if (data.year !== 2027) throw new Error('节假日数据 year 必须为 2027');
  if (!/^https?:\/\//.test(data.sourceUrl)) throw new Error('sourceUrl 必须是 http(s) 链接');
  const seen = new Set<string>();
  for (const [i, item] of data.holidays.entries()) {
    if (!isValidYmd(item.date)) throw new Error(`holidays[${i}].date 不是合法日期`);
    if (!item.date.startsWith('2027-')) throw new Error(`holidays[${i}].date 必须属于 2027 年`);
    if (seen.has(item.date)) throw new Error(`节假日日期重复：${item.date}`);
    seen.add(item.date);
    if (!item.name.trim()) throw new Error(`holidays[${i}].name 不能为空`);
  }
  return data;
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
