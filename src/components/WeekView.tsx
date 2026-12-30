import { useEffect, useMemo, useRef } from 'react';
import { useApp } from '../state/AppContext';
import type { CalendarEvent } from '../shared/types';
import { getDayMeta, holidayLookup, sortEvents, timeToMinutes } from '../lib/calendar';
import { addDays, formatDateHuman, formatRange, fromYmd, getWeekDays, getWeeksForYear, isSupportedYmd, pad2, startOfWeek, todayClamped, weekdayName, yearOf } from '../lib/date';
import { useNoteAutosave } from '../hooks/useNoteAutosave';
import { Icon } from './Icons';
import { SaveBadge } from './SaveBadge';

const HOUR_H = 46;

interface PositionedEvent {
  ev: CalendarEvent;
  top: number;
  height: number;
  left: number;
  width: number;
}

function layoutDay(events: CalendarEvent[]): PositionedEvent[] {
  const timed = events
    .filter((ev) => !ev.allDay)
    .map((ev) => {
      const s = timeToMinutes(ev.startTime ?? '00:00');
      let e = timeToMinutes(ev.endTime ?? '00:00');
      if (e <= s) e = Math.min(1440, s + 30);
      return { ev, s, e };
    })
    .sort((a, b) => a.s - b.s || a.e - b.e);

  const result: PositionedEvent[] = [];
  let i = 0;
  while (i < timed.length) {
    let j = i + 1;
    let maxEnd = timed[i].e;
    while (j < timed.length && timed[j].s < maxEnd) {
      maxEnd = Math.max(maxEnd, timed[j].e);
      j++;
    }
    const group = timed.slice(i, j);
    const colEnds: number[] = [];
    const placed: { item: (typeof group)[number]; col: number }[] = [];
    for (const item of group) {
      let col = colEnds.findIndex((end) => end <= item.s);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.e);
      } else {
        colEnds[col] = item.e;
      }
      placed.push({ item, col });
    }
    const cols = Math.max(1, colEnds.length);
    for (const { item, col } of placed) {
      result.push({
        ev: item.ev,
        top: (item.s / 60) * HOUR_H,
        height: Math.max(28, ((item.e - item.s) / 60) * HOUR_H),
        left: (col / cols) * 100,
        width: 100 / cols,
      });
    }
    i = j;
  }
  return result;
}

export function WeekView() {
  const { settings, t, selectedDate, selectDate, data, openEventModal, saveWeekNote } = useApp();
  const lang = settings.language;
  const weekStart = settings.weekStart;
  const today = todayClamped();
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedYear = yearOf(selectedDate);

  const weeks = useMemo(() => getWeeksForYear(selectedYear, weekStart), [selectedYear, weekStart]);
  const week = useMemo(() => {
    const found = weeks.find((w) => w.days.includes(selectedDate));
    if (found) return found;
    const start = startOfWeek(selectedDate, weekStart);
    const days = getWeekDays(start);
    return { index: 1, start, end: days[6], days, key: start };
  }, [weeks, selectedDate, weekStart]);

  const holidays = useMemo(() => holidayLookup(data.holidays), [data.holidays]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const day of week.days) {
      map.set(day, sortEvents(data.events.filter((e) => e.date === day)));
    }
    return map;
  }, [data.events, week.days]);

  const storedWeek = data.weekNotes.find((n) => n.weekKey === week.key)?.content ?? '';
  const weekNote = useNoteAutosave(week.key, storedWeek, saveWeekNote);

  // Reset the scroll position to the morning whenever the displayed week changes.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 7.2 * HOUR_H;
  }, [week.key]);

  const offsetInWeek = (() => {
    const diff = week.days.indexOf(selectedDate);
    if (diff >= 0) return diff;
    const a = fromYmd(week.start);
    const b = fromYmd(selectedDate);
    return Math.min(6, Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000)));
  })();
  const canPrev = isSupportedYmd(addDays(week.start, -7 + offsetInWeek));
  const canNext = isSupportedYmd(addDays(week.start, 7 + offsetInWeek));

  const goWeek = (delta: number) => {
    const target = addDays(week.start, delta * 7 + offsetInWeek);
    if (!isSupportedYmd(target)) return;
    selectDate(target);
  };

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowY = (nowMinutes / 60) * HOUR_H;

  return (
    <div className="view week-view">
      <div className="view-head week-head">
        <div>
          <div className="eyebrow">{selectedYear} · {lang === 'zh' ? '周计划' : 'Weekly Planner'}</div>
          <h1 className="view-title">{t('week.title', { n: week.index })}</h1>
          <div className="view-sub">{formatRange(week.start, week.end, lang)}</div>
        </div>
        <div className="week-nav">
          <button className="btn btn-ghost btn-small" disabled={!canPrev} onClick={() => goWeek(-1)}>
            <Icon name="left" size={15} />
            {t('week.prev')}
          </button>
          <button className="btn btn-ghost btn-small" disabled={!canNext} onClick={() => goWeek(1)}>
            {t('week.next')}
            <Icon name="right" size={15} />
          </button>
        </div>
      </div>

      <div className="calendar-card week-card">
        <div className="week-header-row">
          <div className="week-gutter-head" />
          {week.days.map((day) => {
            const dt = fromYmd(day);
            const meta = getDayMeta(day, holidays);
            const isToday = day === today;
            const isSelected = day === selectedDate;
            const off = meta.holiday?.type === 'holiday';
            const work = meta.holiday?.type === 'workday';
            return (
              <button
                key={day}
                className={`week-day-head ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${dt.getDay() === 0 || dt.getDay() === 6 ? 'weekend' : ''}`}
                onClick={() => selectDate(day)}
              >
                <span className="week-day-name">{weekdayName(dt.getDay(), lang, true)}</span>
                <span className="week-day-num-wrap">
                  <span className="week-day-num">{dt.getDate()}</span>
                  {isToday && <span className="today-dot" />}
                </span>
                <span className="week-day-lunar">
                  {meta.jieQi || meta.festivals[0] || (settings.showLunar ? meta.lunarText : '')}
                </span>
                <span className="week-day-badges">
                  {off && <span className="badge badge-off">{t('day.offBadge')}</span>}
                  {work && <span className="badge badge-work">{t('day.workBadge')}</span>}
                </span>
              </button>
            );
          })}
        </div>

        <div className="week-allday-row">
          <div className="week-gutter-label">{t('common.allDay')}</div>
          {week.days.map((day) => {
            const allDay = (eventsByDay.get(day) ?? []).filter((e) => e.allDay);
            return (
              <div key={day} className={`week-allday-cell ${day === selectedDate ? 'selected' : ''}`} onDoubleClick={() => openEventModal(day)}>
                {allDay.map((ev) => (
                  <button
                    key={ev.id}
                    className={`allday-chip color-${ev.color}`}
                    title={ev.title}
                    onClick={() => {
                      selectDate(day);
                      openEventModal(day, ev);
                    }}
                  >
                    {ev.title}
                  </button>
                ))}
              </div>
            );
          })}
        </div>

        <div className="week-scroll" ref={scrollRef}>
          <div className="week-body" style={{ height: 24 * HOUR_H }}>
            <div className="week-time-gutter">
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="week-time-label" style={{ top: h * HOUR_H }}>
                  {pad2(h)}:00
                </div>
              ))}
            </div>
            {week.days.map((day) => {
              const positioned = layoutDay(eventsByDay.get(day) ?? []);
              const isToday = day === today;
              return (
                <div
                  key={day}
                  className={`week-day-col ${isToday ? 'today' : ''} ${day === selectedDate ? 'selected' : ''}`}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest('.timed-event')) return;
                    selectDate(day);
                    openEventModal(day);
                  }}
                >
                  {isToday && <div className="now-line" style={{ top: nowY }} />}
                  {positioned.map(({ ev, top, height, left, width }) => (
                    <button
                      key={ev.id}
                      className={`timed-event color-${ev.color} ${height < 42 ? 'compact' : ''}`}
                      style={{ top, height, left: `calc(${left}% + 3px)`, width: `calc(${width}% - 6px)` }}
                      title={`${ev.startTime}–${ev.endTime} ${ev.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectDate(day);
                        openEventModal(day, ev);
                      }}
                    >
                      <span className="timed-event-title">{ev.title}</span>
                      {height >= 42 && (
                        <span className="timed-event-time">
                          {ev.startTime}–{ev.endTime}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="week-note-card">
        <div className="section-head">
          <h3>
            <Icon name="pen" size={15} /> {t('week.weekNote')} · {formatDateHuman(selectedDate, lang, true)}
          </h3>
          <SaveBadge status={weekNote.status} t={t} />
        </div>
        <textarea
          className="note-textarea week-textarea"
          rows={3}
          placeholder={t('week.notePlaceholder')}
          value={weekNote.draft}
          onChange={(e) => weekNote.update(e.target.value)}
          onBlur={weekNote.flushNow}
        />
      </div>
    </div>
  );
}
