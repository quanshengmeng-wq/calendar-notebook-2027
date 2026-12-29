import { useApp } from '../state/AppContext';
import type { ViewName } from '../shared/types';
import { toYmd } from '../lib/date';
import { Icon, type IconName } from './Icons';

const NAV: { view: ViewName; labelKey: string; icon: IconName }[] = [
  { view: 'year', labelKey: 'nav.year', icon: 'year' },
  { view: 'month', labelKey: 'nav.month', icon: 'month' },
  { view: 'week', labelKey: 'nav.week', icon: 'week' },
  { view: 'notebook', labelKey: 'nav.notebook', icon: 'book' },
  { view: 'search', labelKey: 'nav.search', icon: 'search' },
  { view: 'settings', labelKey: 'nav.settings', icon: 'settings' },
];

export function Header() {
  const { t, settings, view, setView, selectDate, toast, currentMonth, activePageId, openPrint, data } = useApp();
  const today = toYmd(new Date());

  const handleToday = () => {
    setView('month');
    if (today.startsWith('2027-')) {
      selectDate(today);
    } else {
      selectDate('2027-01-01');
      toast(settings.language === 'zh' ? `今天（${today}）不在 2027 年内，已回到 2027 年 1 月` : `Today (${today}) is outside 2027 — showing January 2027`, 'info');
    }
  };

  const handlePrint = () => {
    if (view === 'month') openPrint({ kind: 'month', month: currentMonth });
    else if (view === 'notebook' && activePageId && data.pages.some((p) => p.id === activePageId)) openPrint({ kind: 'page', pageId: activePageId });
    else openPrint({ kind: 'year' });
  };

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <span>27</span>
        </div>
        <div className="brand-text">
          <div className="brand-title">{t('app.title')}</div>
          <div className="brand-sub">{t('app.subtitle')}</div>
        </div>
      </div>

      <nav className="main-nav" aria-label="primary">
        {NAV.map((item) => (
          <button
            key={item.view}
            className={`nav-tab ${view === item.view ? 'active' : ''}`}
            onClick={() => setView(item.view)}
            aria-current={view === item.view ? 'page' : undefined}
          >
            <Icon name={item.icon} size={17} />
            <span>{t(item.labelKey)}</span>
          </button>
        ))}
      </nav>

      <div className="top-actions">
        <button className="btn btn-ghost btn-today" onClick={handleToday}>
          <Icon name="calendar" size={16} />
          <span>{t('common.today')}</span>
        </button>
        <button className="btn btn-primary" onClick={handlePrint}>
          <Icon name="printer" size={16} />
          <span>{t('common.printExport')}</span>
        </button>
      </div>
    </header>
  );
}
