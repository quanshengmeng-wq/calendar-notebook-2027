import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { SearchKind, SearchResult } from '../shared/types';
import { formatDateHuman, formatRange, getWeeksForYear, yearOf } from '../lib/date';
import { highlightText } from '../lib/markdown';
import { Icon, type IconName } from './Icons';

const KIND_META: Record<SearchKind, { icon: IconName; labelKey: string }> = {
  page: { icon: 'book', labelKey: 'search.kind.page' },
  event: { icon: 'calendar', labelKey: 'search.kind.event' },
  dayNote: { icon: 'pen', labelKey: 'search.kind.dayNote' },
  weekNote: { icon: 'week', labelKey: 'search.kind.weekNote' },
};

export function SearchView() {
  const { t, settings, data, setView, selectDate, setActivePageId, openEventModal } = useApp();
  const lang = settings.language;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [activeKind, setActiveKind] = useState<'all' | SearchKind>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setSearchedQuery('');
      setLoading(false);
      return;
    }
    setLoading(true);
    let alive = true;
    const timer = window.setTimeout(() => {
      void window.api
        .search(q)
        .then((res) => {
          if (!alive) return;
          setResults(res);
          setSearchedQuery(q);
          setLoading(false);
        })
        .catch(() => {
          if (!alive) return;
          setResults([]);
          setSearchedQuery(q);
          setLoading(false);
        });
    }, 240);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const counts = useMemo(() => {
    const map: Record<SearchKind, number> = { page: 0, event: 0, dayNote: 0, weekNote: 0 };
    for (const r of results) map[r.kind] += 1;
    return map;
  }, [results]);

  const filtered = useMemo(() => (activeKind === 'all' ? results : results.filter((r) => r.kind === activeKind)), [results, activeKind]);

  const openResult = (r: SearchResult) => {
    if (r.kind === 'page' && r.pageId != null) {
      setActivePageId(r.pageId);
      setView('notebook');
    } else if (r.kind === 'event' && r.date) {
      const ev = data.events.find((e) => String(e.id) === r.id);
      selectDate(r.date);
      setView('month');
      if (ev) openEventModal(r.date, ev);
    } else if (r.kind === 'dayNote' && r.date) {
      selectDate(r.date);
      setView('month');
    } else if (r.kind === 'weekNote' && r.date) {
      selectDate(r.date);
      setView('week');
    }
  };

  const resultDateLabel = (r: SearchResult): string => {
    if (r.date) {
      if (r.kind === 'weekNote') {
        const week = getWeeksForYear(yearOf(r.date), settings.weekStart).find((w) => w.key === r.date);
        if (week) {
          return lang === 'zh'
            ? `第 ${week.index} 周 · ${formatRange(week.start, week.end, 'zh')}`
            : `Week ${week.index} · ${formatRange(week.start, week.end, 'en')}`;
        }
        return formatDateHuman(r.date, lang);
      }
      return formatDateHuman(r.date, lang);
    }
    return '';
  };

  return (
    <div className="view search-view">
      <div className="view-head">
        <div>
          <div className="eyebrow">{lang === 'zh' ? '本地全文检索 · 无需联网' : 'Local full-text search · works offline'}</div>
          <h1>{t('search.title')}</h1>
        </div>
      </div>

      <div className="search-hero">
        <div className="search-box large">
          <Icon name="search" size={20} />
          <input
            ref={inputRef}
            value={query}
            placeholder={t('search.placeholder')}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
          />
          {query && (
            <button className="icon-btn tiny" aria-label={t('common.close')} onClick={() => setQuery('')}>
              <Icon name="close" size={15} />
            </button>
          )}
        </div>
        {query.trim() === '' ? (
          <div className="search-hint">
            <Icon name="info" size={15} />
            <span>{t('search.hint')}</span>
          </div>
        ) : (
          <div className="search-summary">
            {loading ? t('common.loading') : t('search.results', { n: results.length })}
          </div>
        )}
      </div>

      {results.length > 0 && (
        <div className="search-filters">
          <button className={`filter-chip ${activeKind === 'all' ? 'active' : ''}`} onClick={() => setActiveKind('all')}>
            {lang === 'zh' ? '全部' : 'All'} <span>{results.length}</span>
          </button>
          {(Object.keys(KIND_META) as SearchKind[]).map((kind) => (
            <button
              key={kind}
              className={`filter-chip ${activeKind === kind ? 'active' : ''}`}
              disabled={counts[kind] === 0}
              onClick={() => setActiveKind(kind)}
            >
              <Icon name={KIND_META[kind].icon} size={14} />
              {t(KIND_META[kind].labelKey)} <span>{counts[kind]}</span>
            </button>
          ))}
        </div>
      )}

      <div className="search-results">
        {!loading && searchedQuery && filtered.length === 0 && (
          <div className="search-empty">
            <div className="search-empty-icon">
              <Icon name="search" size={30} />
            </div>
            <h3>{t('search.noResults', { q: searchedQuery })}</h3>
            <p>{lang === 'zh' ? '试试更短的关键词，或检查是否输入了错别字。' : 'Try a shorter keyword or check the spelling.'}</p>
          </div>
        )}
        {filtered.map((r) => (
          <button key={`${r.kind}-${r.id}`} className="result-card" onClick={() => openResult(r)}>
            <div className={`result-kind kind-${r.kind}`}>
              <Icon name={KIND_META[r.kind].icon} size={15} />
              <span>{t(KIND_META[r.kind].labelKey)}</span>
            </div>
            <div className="result-main">
              <div className="result-title" dangerouslySetInnerHTML={{ __html: highlightText(r.title || t('common.untitled'), searchedQuery) }} />
              <div className="result-snippet" dangerouslySetInnerHTML={{ __html: highlightText(r.snippet, searchedQuery) }} />
              <div className="result-foot">
                {resultDateLabel(r) && <span>{resultDateLabel(r)}</span>}
                {r.kind === 'page' && r.date && <span>{lang === 'zh' ? `更新于 ${r.date}` : `Updated ${r.date}`}</span>}
              </div>
            </div>
            <div className="result-open">
              {t('search.open')}
              <Icon name="right" size={14} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
