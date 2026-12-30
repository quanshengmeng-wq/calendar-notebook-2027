import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Solar } from 'lunar-javascript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'lunar-2027.json');
const out = {};
const start = Date.UTC(2027, 0, 1);
for (let i = 0; i < 365; i += 1) {
  const d = new Date(start + i * 86400000);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const solar = Solar.fromYmd(y, m, day);
  const lunar = solar.getLunar();
  const lunarDay = lunar.getDayInChinese();
  const lunarMonth = `${lunar.getMonthInChinese()}月`;
  const festivals = Array.from(new Set([...solar.getFestivals(), ...lunar.getFestivals()])).filter(Boolean);
  out[iso] = {
    lunar: lunarDay === '初一' ? lunarMonth : lunarDay,
    lunarMonth,
    lunarDay,
    jieQi: lunar.getJieQi() || '',
    festivals,
  };
}
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(out), 'utf8');
console.log(`Wrote ${Object.keys(out).length} days to ${target}`);
