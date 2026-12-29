import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import type { CalendarEvent } from '../shared/types';
import { festivalsText, getDayMeta, holidayLookup, sortEvents } from '../lib/calendar';
import { addDays, formatDateHuman, formatRange, fromYmd, startOfWeek, toYmd, weekdayName } from '../lib/date';
import { useNoteAutosave } from '../hooks/useNoteAutosave';
import { Icon } from './Icons';
import { SaveBadge } from './SaveBadge';

const ZODIAC_EN: Record<string, string> = {
  鼠: 'Rat',
  牛: 'Ox',
  虎: 'Tiger',
  兔: 'Rabbit',
  龙: 'Dragon',
  蛇: 'Snake',
  马: 'Horse',
  羊: 'Goat',
  猴: 'Monkey',
  鸡: 'Rooster',
  狗: 'Dog',
  猪: 'Pig',
};

export function DayDetail() {
  const { settings, t, selectedDate, data, deleteEvent, saveDayNote, saveWeekNote, openEventModal, toast, confirm } = useApp();
  const lang = settings.language;
  const holidays = useMemo(() => holidayLookup(data.holidays), [data.holidays]);
  const meta = useMemo(() => getDayMeta(selectedDate, holidays), [selectedDate, holidays]);
  const today = toYmd(new Date());

  const events = useMemo(() => sortEvents(data.events.filter((e) => e.date === selectedDate)), [data.events, selectedDate]);
  const weekKey = startOfWeek(selectedDate, settings.weekStart);
  const weekEnd = addDays(weekKey, 6);

  const storedDay = data.dayNotes.find((n) => n.date === selectedDate)?.content ?? '';
  const dayNote = useNoteAutosave(selectedDate, storedDay, saveDayNote);

  const storedWeek = data.weekNotes.find((n) => n.weekKey === weekKey)?.content ?? '';
  const weekNote = useNoteAutosave(weekKey, storedWeek, saveWeekNote);

  const dt = fromYmd(selectedDate);
  const isToday = selectedDate === today;
  const inYear = selectedDate.startsWith('2027-');
  const holiday = meta.holiday;

  const handleDelete = async (ev: CalendarEvent) => {
    const ok = await confirm(t('day.deleteEventConfirm'));
    if (!ok) return;
    try {
      await deleteEvent(ev.id);
      toast(t('toast.eventDeleted'), 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <aside className="detail-panel">
      <div className="detail-scroll">
        <div className="detail-head">
          <div className="detail-day-big">{dt.getDate()}</div>
          <div className="detail-head-text">
            <div className="detail-weekday">{weekdayName(dt.getDay(), lang, true)}</div>
            <div className="detail-date">{formatDateHuman(selectedDate, lang, false)}</div>
            <div className="detail-tags">
              {isToday && <span className="tag tag-accent">{lang === 'zh' ? '今天' : 'Today'}</span>}
              {holiday?.type === 'holiday' && <span className="tag tag-off">{holiday.name} · {t('day.restDay')}</span>}
              {holiday?.type === 'workday' && <span className="tag tag-work">{holiday.name} · {t('day.adjustedWorkday')}</span>}
              {!inYear && <span className="tag">{t('day.outsideYear')}</span>}
            </div>
          </div>
        </div>

        <div className="meta-card">
          <div className="meta-row">
            <span className="meta-label">{t('day.lunar')}</span>
            <span className="meta-value">农历 {meta.lunarMonth}{meta.lunarDay}</span>
          </div>
          <div className="meta-row">
            <span className="meta-label">{t('day.ganzhi')}</span>
            <span className="meta-value">{meta.ganzhi} · {lang === 'zh' ? `${meta.zodiac}年` : `Year of the ${ZODIAC_EN[meta.zodiac] ?? meta.zodiac}`}</span>
          </div>
          <div className="meta-row">
            <span className="meta-label">{t('day.jieqi')}</span>
            <span className={`meta-value ${meta.jieQi ? 'accent-text' : 'muted-text'}`}>{meta.jieQi || '—'}</span>
          </div>
          <div className="meta-row">
            <span className="meta-label">{t('day.festivals')}</span>
            <span className={`meta-value ${meta.festivals.length ? '' : 'muted-text'}`}>{festivalsText(meta) || '—'}</span>
          </div>
          {holiday && (
            <div className="meta-row">
              <span className="meta-label">{t('day.holiday')}</span>
              <span className="meta-value">{holiday.name}{holiday.note ? `（${holiday.note}）` : ''}</span>
            </div>
          )}
        </div>

        <section className="detail-section note-section">
          <div className="section-head">
            <h3>{t('day.dayNote')}</h3>
            <SaveBadge status={dayNote.status} t={t} />
          </div>
          <textarea
            className="note-textarea day-textarea"
            rows={4}
            placeholder={t('day.dayNotePlaceholder')}
            value={dayNote.draft}
            onChange={(e) => dayNote.update(e.target.value)}
            onBlur={dayNote.flushNow}
          />
        </section>

        <section className="detail-section events-section">
          <div className="section-head">
            <h3>{t('month.events')} <span className="count-dot">{events.length}</span></h3>
            <button className="btn btn-small btn-soft" onClick={() => openEventModal(selectedDate)}>
              <Icon name="plus" size={14} />
              {t('day.addEvent')}
            </button>
          </div>
          {events.length === 0 ? (
            <div className="empty-note">{t('day.noEvents')}</div>
          ) : (
            <div className="event-list">
              {events.map((ev) => (
                <div key={ev.id} className={`event-card color-${ev.color}`}>
                  <span className="event-color-bar" />
                  <div className="event-card-body">
                    <div className="event-card-title">{ev.title}</div>
                    <div className="event-card-time">
                      <Icon name="clock" size={13} />
                      {ev.allDay ? t('common.allDay') : `${ev.startTime ?? ''} – ${ev.endTime ?? ''}`}
                    </div>
                    {ev.notes && <div className="event-card-notes">{ev.notes}</div>}
                  </div>
                  <div className="event-card-actions">
                    <button className="icon-btn tiny" title={t('common.edit')} onClick={() => openEventModal(selectedDate, ev)}>
                      <Icon name="edit" size={15} />
                    </button>
                    <button className="icon-btn tiny danger" title={t('common.delete')} onClick={() => void handleDelete(ev)}>
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="detail-section note-section">
          <div className="section-head">
            <h3>{t('day.weekNoteFor', { range: lang === 'zh' ? `${fromYmd(weekKey).getMonth() + 1}/${fromYmd(weekKey).getDate()}–${fromYmd(weekEnd).getMonth() + 1}/${fromYmd(weekEnd).getDate()}` : formatRange(weekKey, weekEnd, lang) })}</h3>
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
        </section>
      </div>
    </aside>
  );
}
