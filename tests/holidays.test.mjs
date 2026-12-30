import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validateHolidayDataset, isValidYmd, readHolidayFile, mergeHolidayDatasets } = require('../dist-electron/electron/holidays.js');

const file = new URL('../resources/holidays-2027.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

test('2027 节假日数据基于官方通知且包含 29 天放假、5 天调休上班', () => {
  assert.equal(data.year, 2027);
  assert.match(data.source, /国务院办公厅关于2027年部分节假日安排的通知/);
  assert.match(data.source, /国办发明电〔2026〕10号/);
  assert.equal(data.sourceUrl, 'https://www.gov.cn/zhengce/content/202611/content_7085101.htm');
  assert.equal(data.version, '2026-11-05');
  assert.equal(data.holidays.length, 34);

  const holidays = data.holidays.filter((d) => d.type === 'holiday').map((d) => d.date);
  const workdays = data.holidays.filter((d) => d.type === 'workday').map((d) => d.date);
  assert.equal(holidays.length, 29);
  assert.deepEqual(workdays, ['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09']);

  const expectedHolidays = [
    ...['01-01', '01-02', '01-03'].map((x) => `2027-${x}`),
    ...['02-05', '02-06', '02-07', '02-08', '02-09', '02-10', '02-11', '02-12', '02-13'].map((x) => `2027-${x}`),
    ...['04-03', '04-04', '04-05'].map((x) => `2027-${x}`),
    ...['05-01', '05-02', '05-03', '05-04', '05-05'].map((x) => `2027-${x}`),
    '2027-06-09',
    '2027-09-15',
    ...['10-01', '10-02', '10-03', '10-04', '10-05', '10-06', '10-07'].map((x) => `2027-${x}`),
  ];
  assert.deepEqual(holidays, expectedHolidays);
});

test('数据无重复日期、日期合法、名称符合通知', () => {
  const dates = data.holidays.map((d) => d.date);
  assert.equal(new Set(dates).size, dates.length);
  for (const d of data.holidays) {
    assert.equal(isValidYmd(d.date), true, `${d.date} 应为合法日期`);
    assert.ok(d.date.startsWith('2027-'));
    assert.ok(d.name.trim().length > 0);
  }
  const find = (date) => data.holidays.find((d) => d.date === date);
  assert.equal(find('2027-01-01').name, '元旦');
  assert.equal(find('2027-02-06').name, '春节');
  assert.equal(find('2027-04-05').name, '清明节');
  assert.equal(find('2027-05-01').name, '劳动节');
  assert.equal(find('2027-06-09').name, '端午节');
  assert.equal(find('2027-09-15').name, '中秋节');
  assert.equal(find('2027-10-01').name, '国庆节');
  assert.equal(find('2027-01-31').type, 'workday');
  assert.match(find('2027-01-31').name, /调休上班/);
});

test('validateHolidayDataset 接受 2027 以外年份并拒绝非法年份、非法日期、重复日期与非法 URL', () => {
  assert.doesNotThrow(() => validateHolidayDataset(data));
  assert.doesNotThrow(() => readHolidayFile(file));

  const clone = () => JSON.parse(JSON.stringify(data));
  const otherYear = clone();
  otherYear.year = 2028;
  otherYear.holidays = [{ date: '2028-01-01', name: '元旦', type: 'holiday' }];
  assert.doesNotThrow(() => validateHolidayDataset(otherYear));

  const tooOld = clone();
  tooOld.year = 1899;
  assert.throws(() => validateHolidayDataset(tooOld), /year 必须在 1900–2100 之间/);

  const tooNew = clone();
  tooNew.year = 2101;
  assert.throws(() => validateHolidayDataset(tooNew), /year 必须在 1900–2100 之间/);

  const wrongYear = clone();
  wrongYear.year = 2028;
  assert.throws(() => validateHolidayDataset(wrongYear), /必须属于 2028 年/);

  const badDate = clone();
  badDate.holidays[0].date = '2027-02-30';
  assert.throws(() => validateHolidayDataset(badDate), /不是合法日期/);

  const outOfYear = clone();
  outOfYear.holidays[0].date = '2028-01-01';
  assert.throws(() => validateHolidayDataset(outOfYear), /必须属于 2027 年/);

  const dup = clone();
  dup.holidays.push({ ...dup.holidays[0] });
  assert.throws(() => validateHolidayDataset(dup), /日期重复/);

  const badUrl = clone();
  badUrl.sourceUrl = 'ftp://example.com/x';
  assert.throws(() => validateHolidayDataset(badUrl), /sourceUrl/);

  const emptyName = clone();
  emptyName.holidays[0].name = '   ';
  assert.throws(() => validateHolidayDataset(emptyName), /name/);
});

test('extraYears 可附加其他年份且校验年份不与主数据重复', () => {
  const extra = { ...JSON.parse(JSON.stringify(data)), year: 2028, holidays: [{ date: '2028-01-01', name: '元旦', type: 'holiday' }] };
  const withExtra = { ...JSON.parse(JSON.stringify(data)), extraYears: [extra] };
  const checked = validateHolidayDataset(withExtra);
  assert.equal(checked.year, 2027);
  assert.equal(checked.extraYears.length, 1);
  assert.equal(checked.extraYears[0].year, 2028);

  const dupYear = { ...JSON.parse(JSON.stringify(data)), extraYears: [{ ...extra, year: 2027 }] };
  assert.throws(() => validateHolidayDataset(dupYear), /必须属于 2027 年|年份重复/);

  const dupExtra = { ...JSON.parse(JSON.stringify(data)), extraYears: [extra, JSON.parse(JSON.stringify(extra))] };
  assert.throws(() => validateHolidayDataset(dupExtra), /年份重复/);

  const outOfYear = { ...JSON.parse(JSON.stringify(data)), extraYears: [{ ...extra, holidays: [{ date: '2027-01-01', name: '元旦', type: 'holiday' }] }] };
  assert.throws(() => validateHolidayDataset(outOfYear), /extraYears\[0\]\.holidays\[0\]\.date 必须属于 2028 年|日期重复/);
});

test('mergeHolidayDatasets 按年份覆盖并保留其他年份', () => {
  const base = validateHolidayDataset(JSON.parse(JSON.stringify(data)));
  const y2028 = { ...JSON.parse(JSON.stringify(data)), year: 2028, version: 'v2028-1', holidays: [{ date: '2028-01-01', name: '元旦', type: 'holiday' }] };
  const y2029 = { ...JSON.parse(JSON.stringify(data)), year: 2029, version: 'v2029-1', holidays: [{ date: '2029-01-01', name: '元旦', type: 'holiday' }] };

  const with2028 = mergeHolidayDatasets(base, validateHolidayDataset(y2028));
  assert.equal(with2028.year, 2027);
  assert.deepEqual(with2028.extraYears.map((d) => d.year), [2028]);
  assert.equal(with2028.extraYears[0].version, 'v2028-1');

  const with2029 = mergeHolidayDatasets(with2028, validateHolidayDataset(y2029));
  assert.deepEqual(with2029.extraYears.map((d) => d.year), [2028, 2029]);

  const y2028v2 = { ...y2028, version: 'v2028-2', holidays: [{ date: '2028-02-01', name: '更新', type: 'workday' }] };
  const replaced = mergeHolidayDatasets(with2029, validateHolidayDataset(y2028v2));
  assert.deepEqual(replaced.extraYears.map((d) => d.year), [2028, 2029]);
  assert.equal(replaced.extraYears[0].version, 'v2028-2');
  assert.equal(replaced.extraYears[0].holidays[0].date, '2028-02-01');

  const baseV2 = { ...JSON.parse(JSON.stringify(data)), version: '2027-v2' };
  const updatedBase = mergeHolidayDatasets(with2029, validateHolidayDataset(baseV2));
  assert.equal(updatedBase.version, '2027-v2');
  assert.deepEqual(updatedBase.extraYears.map((d) => d.year), [2028, 2029]);
});

test('isValidYmd 正确处理闰年与边界', () => {
  assert.equal(isValidYmd('2027-01-01'), true);
  assert.equal(isValidYmd('2027-12-31'), true);
  assert.equal(isValidYmd('2027-02-29'), false);
  assert.equal(isValidYmd('2028-02-29'), true);
  assert.equal(isValidYmd('2027-13-01'), false);
  assert.equal(isValidYmd('2027-1-1'), false);
  assert.equal(isValidYmd(''), false);
});
