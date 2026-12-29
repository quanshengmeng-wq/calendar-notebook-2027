// 校验节假日 JSON 数据文件：node scripts/validate-holidays.mjs [path]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'resources', 'holidays-2027.json');

function fail(msg) {
  console.error('[holidays] INVALID: ' + msg);
  process.exit(1);
}

if (!fs.existsSync(file)) fail(`文件不存在: ${file}`);
let data;
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (err) {
  fail(`JSON 解析失败: ${err.message}`);
}
if (!data || typeof data !== 'object') fail('根节点必须是对象');
if (data.year !== 2027) fail('year 必须为 2027');
for (const key of ['version', 'source', 'sourceUrl', 'updatedAt']) {
  if (typeof data[key] !== 'string' || !data[key].trim()) fail(`${key} 必须是非空字符串`);
}
if (!Array.isArray(data.holidays) || data.holidays.length === 0) fail('holidays 必须是非空数组');
const seen = new Set();
let holidayCount = 0;
let workCount = 0;
for (const [i, item] of data.holidays.entries()) {
  const where = `holidays[${i}]`;
  if (!item || typeof item !== 'object') fail(`${where} 必须是对象`);
  if (!/^2027-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(item.date || '')) fail(`${where}.date 不是合法的 2027 年 YYYY-MM-DD 日期`);
  const dt = new Date(item.date + 'T00:00:00Z');
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== item.date) fail(`${where}.date 不是真实存在的日期`);
  if (typeof item.name !== 'string' || !item.name.trim()) fail(`${where}.name 不能为空`);
  if (item.type !== 'holiday' && item.type !== 'workday') fail(`${where}.type 必须是 holiday 或 workday`);
  if (seen.has(item.date)) fail(`日期重复: ${item.date}`);
  seen.add(item.date);
  if (item.type === 'holiday') holidayCount++;
  else workCount++;
}
if (holidayCount === 0) fail('至少需要一天放假日期');
console.log(`[holidays] OK: ${data.year}, ${holidayCount} 个放假日, ${workCount} 个调休上班日, 共 ${data.holidays.length} 条`);
console.log(`[holidays] source: ${data.source}`);
