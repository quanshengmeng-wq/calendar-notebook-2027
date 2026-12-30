import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { CalendarEvent, NotebookPage, PrintScope } from '../shared/types';
import { formatMonthTitle, formatTimestamp, getMonthMatrix, isSupportedYear, weekdayName } from '../lib/date';
import { holidayLookup } from '../lib/calendar';
import { renderMarkdown } from '../lib/markdown';
import { Icon } from './Icons';
import { YearSelect } from './YearSelect';

type ScopeKind = PrintScope['kind'];

function PrintMiniMonth({
  year,
  month,
  eventsByDate,
  holidayMap,
  weekStart,
  lang,
  compact,
}: {
  year: number;
  month: number;
  eventsByDate: Map<string, CalendarEvent[]>;
  holidayMap: Map<string, { type: string; name: string }>;
  weekStart: 0 | 1;
  lang: 'zh' | 'en';
  compact: boolean;
}) {
  const cells = useMemo(() => getMonthMatrix(year, month, weekStart), [year, month, weekStart]);
  const weekdays = weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;
  return (
    <div className={`print-mini-month ${compact ? 'compact' : ''}`}>
      <div className="print-month-title">{formatMonthTitle(year, month, lang)}</div>
      <div className="print-weekdays">
        {weekdays.map((w) => (
          <span key={w}>{weekdayName(w, lang).replace('周', '')}</span>
        ))}
      </div>
      <div className="print-month-grid">
        {cells.map((c) => {
          const inMonth = c.date.startsWith(monthPrefix);
          const hol = holidayMap.get(c.date);
          const count = (eventsByDate.get(c.date) ?? []).length;
          return (
            <div key={c.date} className={`print-day ${inMonth ? '' : 'muted'}`}>
              <span className="print-day-num">{c.day}</span>
              {hol && <span className={`print-mark ${hol.type === 'holiday' ? 'off' : 'work'}`}>{hol.type === 'holiday' ? '休' : '班'}</span>}
              {count > 0 && <span className="print-event-dot" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PrintMonthDetail({ year, month, events, notes, holidayMap, weekStart, lang }: {
  year: number;
  month: number;
  events: CalendarEvent[];
  notes: { date: string; content: string }[];
  holidayMap: Map<string, { type: string; name: string }>;
  weekStart: 0 | 1;
  lang: 'zh' | 'en';
}) {
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;
  const monthEvents = useMemo(() => events.filter((e) => e.date.startsWith(monthPrefix)).sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '')), [events, monthPrefix]);
  const monthNotes = useMemo(() => notes.filter((n) => n.date.startsWith(monthPrefix)), [notes, monthPrefix]);

  return (
    <div className="print-month-detail">
      <div className="print-month-cal">
        <PrintMiniMonth year={year} month={month} eventsByDate={eventsByDate} holidayMap={holidayMap} weekStart={weekStart} lang={lang} compact={false} />
      </div>
      <div className="print-events-section">
        <h3>{lang === 'zh' ? '本月日程' : 'Events this month'}</h3>
        {monthEvents.length === 0 ? (
          <p className="print-empty">{lang === 'zh' ? '本月暂无日程。' : 'No events this month.'}</p>
        ) : (
          <div className="print-event-list">
            {monthEvents.map((ev) => (
              <div key={ev.id} className="print-event-row">
                <span className="print-event-date">{ev.date.slice(5)}</span>
                <span className="print-event-time">{ev.allDay ? (lang === 'zh' ? '全天' : 'All day') : `${ev.startTime}–${ev.endTime}`}</span>
                <span className={`print-event-color color-${ev.color}`} />
                <span className="print-event-title">{ev.title}</span>
                {ev.notes && <span className="print-event-notes"> — {ev.notes}</span>}
              </div>
            ))}
          </div>
        )}
        {monthNotes.length > 0 && (
          <>
            <h3>{lang === 'zh' ? '本月当日备注' : 'Day notes this month'}</h3>
            <div className="print-event-list">
              {monthNotes.map((n) => (
                <div key={n.date} className="print-event-row">
                  <span className="print-event-date">{n.date.slice(5)}</span>
                  <span className="print-event-notes print-note-content">{n.content}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PrintPageBody({ page, lang }: { page: NotebookPage; lang: 'zh' | 'en' }) {
  const html = useMemo(() => renderMarkdown(page.content), [page.content]);
  return (
    <div className="print-page">
      <div className="print-page-head">
        <h2>{page.title.trim() || (lang === 'zh' ? '未命名笔记' : 'Untitled note')}</h2>
        <div className="print-page-meta">
          <span>{formatTimestamp(page.updatedAt, lang)}</span>
          {page.tags.length > 0 && <span>{page.tags.map((tag) => `#${tag}`).join('  ')}</span>}
        </div>
      </div>
      {html ? <div className="markdown-body print-markdown" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="print-empty">{lang === 'zh' ? '（空白笔记）' : '(Blank note)'}</p>}
    </div>
  );
}

export function PrintView() {
  const { t, settings, data, currentYear, currentMonth, activePageId, printInitialScope, closePrint, toast } = useApp();
  const lang = settings.language;
  const init = printInitialScope;
  const [kind, setKind] = useState<ScopeKind>(init?.kind ?? 'year');
  const [printYear, setPrintYear] = useState<number>(init?.year && isSupportedYear(init.year) ? init.year : currentYear);
  const [month, setMonth] = useState<number>(Math.min(12, Math.max(1, init?.month ?? currentMonth)));
  const [pageId, setPageId] = useState<number | null>(init?.pageId ?? activePageId ?? data.pages[0]?.id ?? null);
  const [busy, setBusy] = useState<'pdf' | 'print' | null>(null);
  const [preparing, setPreparing] = useState(false);

  const holidayMap = useMemo(() => holidayLookup(data.holidays), [data.holidays]);
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of data.events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [data.events]);
  const selectedPage = useMemo(() => data.pages.find((p) => p.id === pageId) ?? null, [data.pages, pageId]);
  const sortedPages = useMemo(() => [...data.pages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [data.pages]);

  const defaultFileName = (() => {
    if (kind === 'year') return lang === 'zh' ? `${printYear}年历.pdf` : `${printYear}-year-overview.pdf`;
    if (kind === 'month') return lang === 'zh' ? `${printYear}年${month}月日历.pdf` : `${printYear}-${String(month).padStart(2, '0')}-calendar.pdf`;
    if (kind === 'page') return `note-${(selectedPage?.title || 'untitled').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40)}.pdf`;
    return lang === 'zh' ? `${printYear}笔记本.pdf` : `${printYear}-notebook.pdf`;
  })();

  const waitForPaint = () =>
    new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    });

  const handleExport = async () => {
    if (kind === 'page' && !selectedPage) {
      toast(t('print.noPageSelected'), 'error');
      return;
    }
    setBusy('pdf');
    setPreparing(true);
    try {
      await waitForPaint();
      const res = await window.api.exportPdf({ defaultFileName });
      if (res.saved) {
        toast(t('print.pdfSaved', { path: res.path ?? '' }), 'success');
        closePrint();
      } else if (res.error) {
        toast(res.error, 'error');
      } else {
        toast(t('print.pdfCanceled'), 'info');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setPreparing(false);
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    if (kind === 'page' && !selectedPage) {
      toast(t('print.noPageSelected'), 'error');
      return;
    }
    setBusy('print');
    setPreparing(true);
    try {
      await waitForPaint();
      await window.api.print();
      toast(t('print.printDone'), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast(msg, 'info');
    } finally {
      setPreparing(false);
      setBusy(null);
    }
  };

  return (
    <div className="print-overlay" role="dialog" aria-modal="true">
      <div className="print-toolbar">
        <div className="print-toolbar-head">
          <div className="settings-icon"><Icon name="printer" size={18} /></div>
          <div>
            <h2>{t('print.title')}</h2>
            <p>{t('print.hint')}</p>
          </div>
        </div>

        <div className="print-options">
          <label className="print-option">
            <span>{t('print.scope')}</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as ScopeKind)}>
              <option value="year">{t('print.scope.year', { year: printYear })}</option>
              <option value="month">{t('print.scope.month')}</option>
              <option value="page" disabled={data.pages.length === 0}>{t('print.scope.page')}</option>
              <option value="allPages" disabled={data.pages.length === 0}>{t('print.scope.allPages')}</option>
            </select>
          </label>
          {(kind === 'year' || kind === 'month') && (
            <label className="print-option">
              <span>{t('print.yearLabel')}</span>
              <YearSelect value={printYear} onChange={setPrintYear} ariaLabel={t('print.yearLabel')} className="print-select" />
            </label>
          )}
          {kind === 'month' && (
            <label className="print-option">
              <span>{t('print.monthLabel')}</span>
              <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {formatMonthTitle(printYear, m, lang)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === 'page' && (
            <label className="print-option">
              <span>{t('print.pageLabel')}</span>
              <select value={pageId ?? ''} onChange={(e) => setPageId(e.target.value ? Number(e.target.value) : null)}>
                {sortedPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title.trim() || t('notebook.untitled')}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="print-actions">
          <button className="btn btn-ghost" onClick={closePrint} disabled={busy !== null}>
            {t('common.close')}
          </button>
          <button className="btn btn-secondary" onClick={() => void handlePrint()} disabled={busy !== null}>
            <Icon name="printer" size={15} />
            {t('print.print')}
          </button>
          <button className="btn btn-primary" onClick={() => void handleExport()} disabled={busy !== null}>
            <Icon name="download" size={15} />
            {t('print.savePdf')}
          </button>
        </div>
      </div>

      <div className="print-preview-wrap">
        {preparing && <div className="print-preparing">{t('print.readyPreparing')}</div>}
        <div className="print-document">
          {kind === 'year' && (
            <div className="print-year">
              <div className="print-doc-head">
                <div>
                  <div className="print-doc-kicker">{lang === 'zh' ? `${printYear} 日历记事本 · 年历总览` : `${printYear} Calendar Notebook · Year overview`}</div>
                  <h1>{t('year.title', { year: printYear })}</h1>
                </div>
                <div className="print-doc-brand">{String(printYear).slice(-2)}</div>
              </div>
              <div className="print-year-grid">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <PrintMiniMonth key={m} year={printYear} month={m} eventsByDate={eventsByDate} holidayMap={holidayMap} weekStart={settings.weekStart} lang={lang} compact />
                ))}
              </div>
              <div className="print-legend">
                <span><b>休</b> {t('calendar.legendOff')}</span>
                <span><b>班</b> {t('calendar.legendWork')}</span>
                <span><b>●</b> {t('calendar.legendEvent')}</span>
              </div>
            </div>
          )}

          {kind === 'month' && (
            <div className="print-month-doc">
              <div className="print-doc-head">
                <div>
                  <div className="print-doc-kicker">{lang === 'zh' ? `${printYear} 日历记事本 · 月历与日程` : `${printYear} Calendar Notebook · Month & events`}</div>
                  <h1>{formatMonthTitle(printYear, month, lang)}</h1>
                </div>
                <div className="print-doc-brand">{String(printYear).slice(-2)}</div>
              </div>
              <PrintMonthDetail year={printYear} month={month} events={data.events} notes={data.dayNotes} holidayMap={holidayMap} weekStart={settings.weekStart} lang={lang} />
            </div>
          )}

          {kind === 'page' && selectedPage && (
            <div className="print-single-page">
              <div className="print-doc-kicker">{lang === 'zh' ? '日历记事本 · 笔记' : 'Calendar Notebook · Note'}</div>
              <PrintPageBody page={selectedPage} lang={lang} />
            </div>
          )}

          {kind === 'allPages' && (
            <div className="print-all-pages">
              <div className="print-doc-head print-cover">
                <div>
                  <div className="print-doc-kicker">{lang === 'zh' ? `${printYear} 日历记事本` : `${printYear} Calendar Notebook`}</div>
                  <h1>{lang === 'zh' ? '笔记本合集' : 'Notebook Collection'}</h1>
                  <p>{lang === 'zh' ? `共 ${sortedPages.length} 篇笔记` : `${sortedPages.length} notes`}</p>
                </div>
                <div className="print-doc-brand">{String(printYear).slice(-2)}</div>
              </div>
              {sortedPages.length === 0 ? (
                <p className="print-empty">{lang === 'zh' ? '笔记本中还没有笔记。' : 'There are no notes yet.'}</p>
              ) : (
                sortedPages.map((p) => (
                  <div key={p.id} className="print-page-break">
                    <PrintPageBody page={p} lang={lang} />
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
