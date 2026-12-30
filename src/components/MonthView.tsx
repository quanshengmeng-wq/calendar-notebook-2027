import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import type { CalendarEvent } from '../shared/types';
import { cellSubLabel, getDayMeta, holidayLookup, sortEvents } from '../lib/calendar';
import { MAX_YEAR, MIN_YEAR, formatMonthTitle, getMonthMatrix, shiftMonth, shiftYear, todayClamped, weekdayName, ymd } from '../lib/date';
import { Icon } from './Icons';

export function MonthView() {
  const { settings, t, currentYear, currentMonth, selectedDate, selectDate, data, openEventModal } = useApp();
  const weekStart = settings.weekStart;
  const today = todayClamped();

  const holidays = useMemo(() => holidayLookup(data.holidays), [data.holidays]);
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of data.events) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    for (const [k, list] of map) map.set(k, sortEvents(list));
    return map;
  }, [data.events]);

  const cells = useMemo(() => getMonthMatrix(currentYear, currentMonth, weekStart), [currentYear, currentMonth, weekStart]);
  const weekdays = weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];

  const monthMeta = getDayMeta(ymd(currentYear, currentMonth, 15), holidays);
  const monthPrefix = `${ymd(currentYear, currentMonth, 1).slice(0, 7)}-`;
  const monthEvents = data.events.filter((e) => e.date.startsWith(monthPrefix)).length;

  const atMin = currentYear <= MIN_YEAR;
  const atMax = currentYear >= MAX_YEAR;

  const selectCell = (date: string) => {
    selectDate(date);
  };

  return (
    <div className="view month-view">
      <div className="view-head month-head">
        <div>
          <div className="eyebrow">
            {settings.language === 'zh' ? `${monthMeta.ganzhi} · ${monthMeta.zodiac}年` : `Year of the ${monthMeta.zodiac}`}
          </div>
          <h1 className="view-title">{formatMonthTitle(currentYear, currentMonth, settings.language)}</h1>
        </div>
        <div className="month-nav">
          <button className="icon-btn round" aria-label={t('year.prev')} title={t('year.prev')} disabled={atMin} onClick={() => selectDate(shiftYear(selectedDate, -1))}>
            <span aria-hidden="true">«</span>
          </button>
          <button className="icon-btn round" aria-label={t('month.prev')} disabled={atMin && currentMonth <= 1} onClick={() => selectDate(shiftMonth(selectedDate, -1))}>
            <Icon name="left" />
          </button>
          <span className="month-nav-label">{t('month.ofYear', { year: currentYear, month: currentMonth })}</span>
          <button className="icon-btn round" aria-label={t('month.next')} disabled={atMax && currentMonth >= 12} onClick={() => selectDate(shiftMonth(selectedDate, 1))}>
            <Icon name="right" />
          </button>
          <button className="icon-btn round" aria-label={t('year.next')} title={t('year.next')} disabled={atMax} onClick={() => selectDate(shiftYear(selectedDate, 1))}>
            <span aria-hidden="true">»</span>
          </button>
        </div>
      </div>

      <div className="calendar-card">
        <div className="month-weekdays">
          {weekdays.map((w) => (
            <div key={w} className={`month-weekday ${w === 0 || w === 6 ? 'weekend' : ''}`}>
              {weekdayName(w, settings.language, true)}
            </div>
          ))}
        </div>
        <div className="month-grid">
          {cells.map((cell) => {
            const meta = getDayMeta(cell.date, holidays);
            const dayEvents = eventsByDate.get(cell.date) ?? [];
            const isToday = cell.date === today;
            const isSelected = cell.date === selectedDate;
            const off = meta.holiday?.type === 'holiday';
            const work = meta.holiday?.type === 'workday';

            let sub = '';
            if (settings.showJieQi && meta.jieQi) sub = meta.jieQi;
            else if (settings.showFestivals && meta.festivals.length > 0) sub = meta.festivals[0];
            else if (settings.showLunar) sub = cellSubLabel(meta);

            const classes = [
              'month-cell',
              !cell.inMonth ? 'outside' : '',
              cell.weekday === 0 || cell.weekday === 6 ? 'weekend' : '',
              isToday ? 'today' : '',
              isSelected ? 'selected' : '',
              off ? 'is-off' : '',
              work ? 'is-work' : '',
              dayEvents.length > 0 ? 'has-events' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={cell.date}
                type="button"
                className={classes}
                onClick={() => selectCell(cell.date)}
                onDoubleClick={() => openEventModal(cell.date)}
                title={`${cell.date} · ${t('day.addEvent')} (${settings.language === 'zh' ? '双击' : 'double click'})`}
              >
                <div className="cell-top">
                  <span className={`cell-sub ${settings.showJieQi && meta.jieQi ? 'jieqi' : ''}`}>{settings.showLunar || settings.showJieQi || settings.showFestivals ? sub : ''}</span>
                  <span className="cell-badges">
                    {off && <span className="badge badge-off">{t('day.offBadge')}</span>}
                    {work && <span className="badge badge-work">{t('day.workBadge')}</span>}
                  </span>
                </div>
                <div className="cell-day-row">
                  <span className="cell-day">{cell.day}</span>
                  {off && <span className="cell-holiday-name">{meta.holiday?.name}</span>}
                </div>
                <div className="cell-events">
                  {dayEvents.slice(0, 2).map((ev) => (
                    <span key={ev.id} className={`event-pill color-${ev.color}`} title={ev.title}>
                      {!ev.allDay && ev.startTime && <span className="event-pill-time">{ev.startTime}</span>}
                      <span className="event-pill-title">{ev.title}</span>
                    </span>
                  ))}
                  {dayEvents.length > 2 && <span className="more-events">+{dayEvents.length - 2}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="month-footer">
        <div className="month-footer-info">
          <span className="chip-soft">
            <Icon name="calendar" size={14} />
            {settings.language === 'zh' ? `本月日程 ${monthEvents} 条` : `${monthEvents} event${monthEvents === 1 ? '' : 's'} this month`}
          </span>
          <span className="muted-text">{settings.language === 'zh' ? '单击选择日期，双击空白处新建日程' : 'Click to select a day, double-click to add an event'}</span>
        </div>
        <div className="month-footer-legend">
          <span>
            <i className="legend-dot" /> {t('calendar.legendEvent')}
          </span>
        </div>
      </div>
    </div>
  );
}
