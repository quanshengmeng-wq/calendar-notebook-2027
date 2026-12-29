import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { getDayMeta, holidayLookup } from '../lib/calendar';
import { YEAR, getMonthMatrix, monthOf, monthName, toYmd, weekdayName } from '../lib/date';
import { Icon } from './Icons';

export function Sidebar() {
  const { settings, t, currentMonth, setCurrentMonth, selectedDate, selectDate, data } = useApp();
  const weekStart = settings.weekStart;
  const holidays = useMemo(() => holidayLookup(data.holidays), [data.holidays]);
  const eventDates = useMemo(() => new Set(data.events.map((e) => e.date)), [data.events]);
  const today = toYmd(new Date());

  const cells = useMemo(() => getMonthMatrix(YEAR, currentMonth, weekStart), [currentMonth, weekStart]);
  const weekdays = weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];

  const goMonth = (m: number) => {
    setCurrentMonth(m);
    if (monthOf(selectedDate) !== m) {
      // Keep the day-of-month roughly stable but clamp to month length.
      const day = Math.min(Number(selectedDate.slice(8, 10)), new Date(YEAR, m, 0).getDate());
      selectDate(`${YEAR}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    }
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-card mini-card">
        <div className="mini-head">
          <button className="icon-btn" aria-label={t('month.prev')} disabled={currentMonth <= 1} onClick={() => goMonth(currentMonth - 1)}>
            <Icon name="left" size={16} />
          </button>
          <div className="mini-title">
            <span className="mini-title-year">{YEAR}</span>
            <span className="mini-title-month">{monthName(currentMonth, settings.language)}</span>
          </div>
          <button className="icon-btn" aria-label={t('month.next')} disabled={currentMonth >= 12} onClick={() => goMonth(currentMonth + 1)}>
            <Icon name="right" size={16} />
          </button>
        </div>
        <div className="mini-grid mini-weekdays">
          {weekdays.map((w) => (
            <span key={w} className={`mini-weekday ${w === 0 || w === 6 ? 'weekend' : ''}`}>
              {weekdayName(w, settings.language).slice(settings.language === 'zh' ? 1 : 0, settings.language === 'zh' ? 2 : 3)}
            </span>
          ))}
        </div>
        <div className="mini-grid">
          {cells.map((cell) => {
            const meta = getDayMeta(cell.date, holidays);
            const off = meta.holiday?.type === 'holiday';
            const work = meta.holiday?.type === 'workday';
            const classes = [
              'mini-day',
              cell.inMonth ? '' : 'outside',
              cell.weekday === 0 || cell.weekday === 6 ? 'weekend' : '',
              cell.date === today ? 'today' : '',
              cell.date === selectedDate ? 'selected' : '',
              off ? 'is-off' : '',
              work ? 'is-work' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={cell.date}
                className={classes}
                title={`${cell.date}${off || work ? ` ${meta.holiday?.name ?? ''}` : ''}`}
                onClick={() => {
                  if (!cell.date.startsWith(`${YEAR}-`)) return;
                  selectDate(cell.date);
                  setCurrentMonth(monthOf(cell.date));
                }}
              >
                <span>{cell.day}</span>
                {off && <i className="mini-mark off" />}
                {work && <i className="mini-mark work" />}
                {eventDates.has(cell.date) && !off && !work && <i className="mini-mark event" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sidebar-card month-picker">
        <div className="side-label">{settings.language === 'zh' ? '快速切换月份' : 'Jump to month'}</div>
        <div className="month-chips">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <button key={m} className={`month-chip ${m === currentMonth ? 'active' : ''}`} onClick={() => goMonth(m)}>
              {settings.language === 'zh' ? `${m}月` : monthName(m, 'en').slice(0, 3)}
            </button>
          ))}
        </div>
      </div>

      <div className="sidebar-card legend-card">
        <div className="side-label">{settings.language === 'zh' ? '图例' : 'Legend'}</div>
        <div className="legend-row">
          <span className="badge badge-off">休</span>
          <span>{t('calendar.legendOff')}</span>
        </div>
        <div className="legend-row">
          <span className="badge badge-work">班</span>
          <span>{t('calendar.legendWork')}</span>
        </div>
        <div className="legend-row">
          <span className="legend-dot" />
          <span>{t('calendar.legendEvent')}</span>
        </div>
      </div>

      <div className="sidebar-foot">
        <div className="local-pill">
          <span className="pulse-dot" />
          {settings.language === 'zh' ? '本地离线 · 自动保存' : 'Offline · auto-saved'}
        </div>
        <p className="sidebar-quote">{settings.language === 'zh' ? '“把每一天，写成自己的节奏。”' : '“Make each day your own rhythm.”'}</p>
      </div>
    </aside>
  );
}
