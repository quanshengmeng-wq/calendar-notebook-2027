import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { CalendarEvent, EventColor } from '../shared/types';
import { YEAR, isValidYmd, pad2 } from '../lib/date';
import { Icon } from './Icons';

const COLORS: { key: EventColor; labelKey: string }[] = [
  { key: 'blue', labelKey: 'color.blue' },
  { key: 'sage', labelKey: 'color.sage' },
  { key: 'clay', labelKey: 'color.clay' },
  { key: 'sand', labelKey: 'color.sand' },
];

function EventForm({ date, event }: { date: string; event: CalendarEvent | null }) {
  const { t, saveEvent, closeEventModal, toast, selectDate, settings } = useApp();
  const zh = settings.language === 'zh';
  const [title, setTitle] = useState(event?.title ?? '');
  const [formDate, setFormDate] = useState(event?.date ?? date);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [startTime, setStartTime] = useState(event?.startTime ?? '09:00');
  const [endTime, setEndTime] = useState(event?.endTime ?? '10:00');
  const [color, setColor] = useState<EventColor>(event?.color ?? 'blue');
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [reminder, setReminder] = useState(event?.reminderOffsetMinutes == null ? '' : String(event.reminderOffsetMinutes));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeEventModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeEventModal]);

  const submit = async () => {
    if (!title.trim()) {
      setError(t('day.titleRequired'));
      return;
    }
    if (!isValidYmd(formDate) || !formDate.startsWith(`${YEAR}-`)) {
      setError(t('day.outsideYear'));
      return;
    }
    if (!allDay) {
      if (!startTime || !endTime) {
        setError(t('day.timeInvalid'));
        return;
      }
      if (endTime < startTime) {
        setError(t('day.timeInvalid'));
        return;
      }
    }
    setSaving(true);
    try {
      await saveEvent({
        id: event?.id,
        date: formDate,
        title: title.trim(),
        allDay,
        startTime: allDay ? null : startTime,
        endTime: allDay ? null : endTime,
        notes: notes.trim(),
        color,
        reminderOffsetMinutes: reminder === '' ? null : Number(reminder),
      });
      if (formDate !== date) selectDate(formDate);
      toast(t('toast.eventSaved'), 'success');
      closeEventModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  const years = [YEAR - 1, YEAR, YEAR + 1];

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && closeEventModal()}>
      <div className="modal event-modal" role="dialog" aria-modal="true" aria-label={event ? t('day.editEvent') : t('day.newEvent')}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">{event ? t('common.edit') : t('day.addEvent')}</div>
            <h2>{event ? t('day.editEvent') : t('day.newEvent')}</h2>
          </div>
          <button className="icon-btn round" onClick={closeEventModal} aria-label={t('common.close')}>
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body form-stack">
          <label className="field">
            <span className="field-label">{t('day.eventTitle')}</span>
            <input
              className="input input-lg"
              autoFocus
              value={title}
              maxLength={120}
              placeholder={t('day.eventTitlePlaceholder')}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
              }}
            />
          </label>

          <div className="field-row">
            <label className="field grow-2">
              <span className="field-label">{t('day.eventDate')}</span>
              <div className="date-select-wrap">
                <select
                  className="input"
                  value={formDate.slice(0, 4)}
                  onChange={(e) => setFormDate(`${e.target.value}-${formDate.slice(5)}`)}
                  aria-label="year"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <select
                  className="input"
                  value={Number(formDate.slice(5, 7))}
                  onChange={(e) => setFormDate(`${formDate.slice(0, 4)}-${pad2(Number(e.target.value))}-${formDate.slice(8)}`)}
                  aria-label="month"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {t('nav.month')} {m}
                    </option>
                  ))}
                </select>
                <select
                  className="input"
                  value={Number(formDate.slice(8, 10))}
                  onChange={(e) => setFormDate(`${formDate.slice(0, 8)}${pad2(Number(e.target.value))}`)}
                  aria-label="day"
                >
                  {Array.from({ length: new Date(Number(formDate.slice(0, 4)), Number(formDate.slice(5, 7)), 0).getDate() }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </label>
          </div>

          <label className="switch-row">
            <span className="field-label">{t('common.allDay')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={allDay}
              className={`switch ${allDay ? 'on' : ''}`}
              onClick={() => setAllDay((v) => !v)}
            >
              <span className="switch-thumb" />
            </button>
          </label>

          {!allDay && (
            <div className="field-row">
              <label className="field grow-1">
                <span className="field-label">{t('day.startTime')}</span>
                <input className="input" type="time" value={startTime} onChange={(e) => { setStartTime(e.target.value); setError(''); }} />
              </label>
              <label className="field grow-1">
                <span className="field-label">{t('day.endTime')}</span>
                <input className="input" type="time" value={endTime} onChange={(e) => { setEndTime(e.target.value); setError(''); }} />
              </label>
            </div>
          )}

          <label className="field">
            <span className="field-label">{zh ? '提醒' : 'Reminder'}</span>
            <select className="select" value={reminder} onChange={(e) => setReminder(e.target.value)}>
              <option value="">{zh ? '不提醒' : 'No reminder'}</option>
              <option value="0">{zh ? '日程开始时' : 'At start time'}</option>
              <option value="5">{zh ? '提前 5 分钟' : '5 minutes before'}</option>
              <option value="10">{zh ? '提前 10 分钟' : '10 minutes before'}</option>
              <option value="15">{zh ? '提前 15 分钟' : '15 minutes before'}</option>
              <option value="30">{zh ? '提前 30 分钟' : '30 minutes before'}</option>
              <option value="60">{zh ? '提前 1 小时' : '1 hour before'}</option>
              <option value="1440">{zh ? '提前 1 天' : '1 day before'}</option>
            </select>
          </label>

          <div className="field">
            <span className="field-label">{t('day.color')}</span>
            <div className="color-picker">
              {COLORS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`color-swatch color-${c.key} ${color === c.key ? 'active' : ''}`}
                  onClick={() => setColor(c.key)}
                  title={t(c.labelKey)}
                >
                  <span className="swatch-dot" />
                  <span>{t(c.labelKey)}</span>
                  {color === c.key && <Icon name="check" size={13} />}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span className="field-label">{t('day.eventNotes')}</span>
            <textarea
              className="input textarea"
              rows={3}
              value={notes}
              placeholder={t('day.eventNotesPlaceholder')}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={closeEventModal}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={saving} onClick={() => void submit()}>
            <Icon name="check" size={16} />
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EventModal() {
  const { eventModal } = useApp();
  if (!eventModal) return null;
  return <EventForm key={eventModal.event?.id ?? `new-${eventModal.date}`} date={eventModal.date} event={eventModal.event} />;
}
