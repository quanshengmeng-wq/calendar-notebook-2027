// 从国务院办公厅通知整理出的结构化来源，生成可供应用导入的 2027 节假日 JSON。
// 来源：国务院办公厅关于2027年部分节假日安排的通知（国办发明电〔2026〕10号，2026-11-05）
// https://www.gov.cn/zhengce/content/202611/content_7085101.htm
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outPath = path.join(root, 'resources', 'holidays-2027.json');

export const NOTICE = {
  year: 2027,
  version: '2026-11-05',
  source: '国务院办公厅关于2027年部分节假日安排的通知（国办发明电〔2026〕10号）',
  sourceUrl: 'https://www.gov.cn/zhengce/content/202611/content_7085101.htm',
  updatedAt: '2026-11-05',
};

// [起始日, 结束日, 节假日名称]
const HOLIDAY_RANGES = [
  ['2027-01-01', '2027-01-03', '元旦'],
  ['2027-02-05', '2027-02-13', '春节'],
  ['2027-04-03', '2027-04-05', '清明节'],
  ['2027-05-01', '2027-05-05', '劳动节'],
  ['2027-06-09', '2027-06-09', '端午节'],
  ['2027-09-15', '2027-09-15', '中秋节'],
  ['2027-10-01', '2027-10-07', '国庆节'],
];

const WORKDAYS = [
  ['2027-01-31', '春节调休上班'],
  ['2027-02-14', '春节调休上班'],
  ['2027-05-08', '劳动节调休上班'],
  ['2027-09-26', '国庆节调休上班'],
  ['2027-10-09', '国庆节调休上班'],
];

function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function buildDataset() {
  const holidays = [];
  for (const [start, end, name] of HOLIDAY_RANGES) {
    let cur = start;
    while (cur <= end) {
      holidays.push({ date: cur, name, type: 'holiday', note: '放假' });
      cur = addDays(cur, 1);
    }
  }
  for (const [date, name] of WORKDAYS) {
    holidays.push({ date, name, type: 'workday', note: '调休上班' });
  }
  holidays.sort((a, b) => a.date.localeCompare(b.date));
  return { ...NOTICE, holidays };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataset = buildDataset();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(dataset, null, 2) + '\n', 'utf8');
  const holidayCount = dataset.holidays.filter((d) => d.type === 'holiday').length;
  const workCount = dataset.holidays.filter((d) => d.type === 'workday').length;
  console.log(`Generated ${path.relative(root, outPath)}: ${holidayCount} rest days, ${workCount} adjusted workdays.`);
}
