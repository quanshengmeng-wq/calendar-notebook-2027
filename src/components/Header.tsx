import { useEffect, useState } from 'react';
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
  const { t, settings, view, setView, selectDate, toast, currentMonth, activePageId, openPrint, data, cloudOpen, openCloud, closeCloud } = useApp();
  const today = toYmd(new Date());
  const zh = settings.language === 'zh';
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let alive = true;
    void window.api.getZoom().then((z) => { if (alive) setZoom(z); }).catch(() => {});
    const unsubscribe = window.api.onZoomChanged((z) => setZoom(z));
    return () => { alive = false; unsubscribe(); };
  }, []);

  const runZoom = (action: () => Promise<number>) => {
    void action().then(setZoom).catch(() => {});
  };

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
            title={t(item.labelKey)}
            aria-label={t(item.labelKey)}
            aria-current={view === item.view ? 'page' : undefined}
          >
            <Icon name={item.icon} size={17} />
            <span>{t(item.labelKey)}</span>
          </button>
        ))}
      </nav>

      <div className="top-actions">
        <button
          type="button"
          className={`btn btn-ghost cloud-trigger ${cloudOpen ? 'active' : ''}`}
          onClick={() => (cloudOpen ? closeCloud() : openCloud())}
          title={zh ? '云端待办与账户' : 'Cloud to-dos and account'}
          aria-label={zh ? '云端待办与账户' : 'Cloud to-dos and account'}
          aria-haspopup="dialog"
          aria-expanded={cloudOpen}
        >
          <Icon name="cloud" size={16} />
          <span>{zh ? '云端' : 'Cloud'}</span>
        </button>
        <div className="zoom-controls" role="group" aria-label={zh ? '界面缩放' : 'Interface zoom'}>
          <button className="zoom-btn" onClick={() => runZoom(() => window.api.zoomOut())} disabled={zoom <= 0.751} title={zh ? '缩小 (Ctrl+-)' : 'Zoom out (Ctrl+-)'} aria-label={zh ? '缩小' : 'Zoom out'}>−</button>
          <button className="zoom-value" onClick={() => runZoom(() => window.api.zoomReset())} title={zh ? '恢复 100% (Ctrl+0)' : 'Reset to 100% (Ctrl+0)'} aria-label={zh ? '重置缩放' : 'Reset zoom'}>{Math.round(zoom * 100)}%</button>
          <button className="zoom-btn" onClick={() => runZoom(() => window.api.zoomIn())} disabled={zoom >= 1.749} title={zh ? '放大 (Ctrl+=)' : 'Zoom in (Ctrl+=)'} aria-label={zh ? '放大' : 'Zoom in'}>＋</button>
        </div>
        <button className="btn btn-ghost btn-today" onClick={handleToday} title={t('common.today')}>
          <Icon name="calendar" size={16} />
          <span>{t('common.today')}</span>
        </button>
        <button className="btn btn-primary" onClick={handlePrint} title={t('common.printExport')}>
          <Icon name="printer" size={16} />
          <span>{t('common.printExport')}</span>
        </button>
      </div>
    </header>
  );
}
