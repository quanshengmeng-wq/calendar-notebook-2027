import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { getDayMeta, holidayLookup } from '../lib/calendar';
import { MAX_YEAR, MIN_YEAR, dayOf, daysInMonth, daysInYear, formatMonthTitle, getMonthMatrix, monthOf, todayClamped, ymd } from '../lib/date';
import { Icon } from './Icons';
import { YearSelect } from './YearSelect';

export function YearView() {
  const { settings, t, currentYear, setCurrentYear, selectedDate, selectDate, setView, data } = useApp();
  const lang = settings.language;
  const weekStart = settings.weekStart;
  const today = todayClamped();

  const holidays = useMemo(() => holidayLookup(data.holidays), [data.holidays]);
  const eventDates = useMemo(() => new Set(data.events.map((e) => e.date)), [data.events]);
  const yearMeta = getDayMeta(ymd(currentYear, 6, 15), holidays);

  const yearHolidays = useMemo(
    () => Array.from(holidays.values()).filter((h) => h.date.startsWith(`${currentYear}-`)),
    [holidays, currentYear],
  );
  const holidayCount = yearHolidays.filter((h) => h.type === 'holiday').length;
  const workCount = yearHolidays.filter((h) => h.type === 'workday').length;

  const weekdays = weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
  const zhShort = ['日', '一', '二', '三', '四', '五', '六'];
  const enShort = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const openMonth = (m: number) => {
    setView('month');
    const day = Math.min(dayOf(selectedDate), daysInMonth(currentYear, m));
    selectDate(ymd(currentYear, m, day));
  };

  return (
    <div className="view year-view">
      <div className="view-head year-head">
        <div>
          <div className="eyebrow">{lang === 'zh' ? `${yearMeta.ganzhi} · ${yearMeta.zodiac}年` : `Year of the ${yearMeta.zodiac === '羊' ? 'Goat' : yearMeta.zodiac}`}</div>
          <h1 className="view-title">{t('year.title', { year: currentYear })}</h1>
          <div className="view-sub">{t('year.hint')}</div>
        </div>
        <div className="year-head-right">
          <div className="year-nav">
            <button className="icon-btn round" aria-label={t('year.prev')} title={t('year.prev')} disabled={currentYear <= MIN_YEAR} onClick={() => setCurrentYear(currentYear - 1)}>
              <Icon name="left" />
            </button>
            <YearSelect value={currentYear} onChange={setCurrentYear} ariaLabel={t('year.select')} />
            <button className="icon-btn round" aria-label={t('year.next')} title={t('year.next')} disabled={currentYear >= MAX_YEAR} onClick={() => setCurrentYear(currentYear + 1)}>
              <Icon name="right" />
            </button>
          </div>
          <div className="year-stats">
            <div className="stat-pill">
              <span className="stat-num">{daysInYear(currentYear)}</span>
              <span className="stat-label">{lang === 'zh' ? '天' : 'days'}</span>
            </div>
            <div className="stat-pill">
              <span className="stat-num">{holidayCount}</span>
              <span className="stat-label">{lang === 'zh' ? '天放假' : 'days off'}</span>
            </div>
            <div className="stat-pill">
              <span className="stat-num">{workCount}</span>
              <span className="stat-label">{lang === 'zh' ? '天调休上班' : 'workdays'}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="year-grid">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const cells = getMonthMatrix(currentYear, m, weekStart);
          return (
            <div key={m} className={`year-month ${m === monthOf(selectedDate) ? 'current' : ''}`}>
              <button className="year-month-head" onClick={() => openMonth(m)} title={formatMonthTitle(currentYear, m, lang)}>
                <span className="year-month-name">{formatMonthTitle(currentYear, m, lang)}</span>
                <span className="year-month-go">
                  {lang === 'zh' ? '查看' : 'Open'} <Icon name="right" size={13} />
                </span>
              </button>
              <div className="year-weekdays">
                {weekdays.map((w) => (
                  <span key={w} className={w === 0 || w === 6 ? 'weekend' : ''}>
                    {lang === 'zh' ? zhShort[w] : enShort[w]}
                  </span>
                ))}
              </div>
              <div className="year-days">
                {cells.map((cell) => {
                  const inYear = cell.date.startsWith(`${currentYear}-`);
                  const meta = getDayMeta(cell.date, holidays);
                  const off = meta.holiday?.type === 'holiday';
                  const work = meta.holiday?.type === 'workday';
                  const isToday = cell.date === today;
                  const isSelected = cell.date === selectedDate;
                  const classes = [
                    'year-day',
                    cell.inMonth ? '' : 'outside',
                    cell.weekday === 0 || cell.weekday === 6 ? 'weekend' : '',
                    isToday ? 'today' : '',
                    isSelected ? 'selected' : '',
                    off ? 'is-off' : '',
                    work ? 'is-work' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <button
                      key={cell.date}
                      className={classes}
                      disabled={!inYear}
                      title={inYear ? `${cell.date}${off ? ` · ${meta.holiday?.name} ${t('day.restDay')}` : work ? ` · ${t('day.adjustedWorkday')}` : ''}` : ''}
                      onClick={() => {
                        if (!inYear) return;
                        selectDate(cell.date);
                        setView('month');
                      }}
                    >
                      <span>{cell.day}</span>
                      {off && <i className="year-mark off" />}
                      {work && <i className="year-mark work" />}
                      {eventDates.has(cell.date) && !off && !work && <i className="year-mark event" />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="year-foot">
        <span><i className="year-mark off" /> {t('day.offBadge')} · {t('calendar.legendOff')}</span>
        <span><i className="year-mark work" /> {t('day.workBadge')} · {t('calendar.legendWork')}</span>
        <span><i className="year-mark event" /> {t('calendar.legendEvent')}</span>
      </div>
    </div>
  );
}
