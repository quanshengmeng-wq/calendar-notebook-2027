import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { ThemeMode } from '../shared/types';
import { formatBytes, formatTimestamp } from '../lib/date';
import { Icon } from './Icons';
import { FamilyPanel } from './FamilyPanel';

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  );
}

export function SettingsView() {
  const {
    t,
    settings,
    data,
    currentYear,
    updateSetting,
    toast,
    confirm,
    importHolidays,
    resetHolidays,
    createSnapshot,
    restoreSnapshot,
    importBackup,
    refreshSnapshots,
    openPrint,
  } = useApp();
  const lang = settings.language;
  const [busy, setBusy] = useState<string | null>(null);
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

  const holidaySummary = useMemo(() => {
    const datasets = [data.holidays, ...(data.holidays.extraYears ?? [])];
    const holidays = datasets.reduce((sum, d) => sum + d.holidays.filter((h) => h.type === 'holiday').length, 0);
    const workdays = datasets.reduce((sum, d) => sum + d.holidays.filter((h) => h.type === 'workday').length, 0);
    return { holidays, workdays, years: datasets.map((d) => d.year) };
  }, [data.holidays]);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try {
      await fn();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleImportHolidays = () =>
    run('holidays', async () => {
      const file = await window.api.openJsonFile();
      if (file.canceled || !file.content) return;
      await importHolidays(file.content);
      toast(t('toast.holidaysImported'), 'success');
    });

  const handleResetHolidays = () =>
    run('holidays', async () => {
      if (!(await confirm(t('settings.resetHolidaysConfirm')))) return;
      await resetHolidays();
      toast(t('toast.holidaysReset'), 'success');
    });

  const handleOpenDataDir = () =>
    run('dataDir', async () => {
      await window.api.openDataDir();
    });

  const handleCreateSnapshot = () =>
    run('snapshot', async () => {
      await createSnapshot();
      await refreshSnapshots();
      toast(t('toast.snapshotCreated'), 'success');
    });

  const handleRestore = (name: string) =>
    run('restore', async () => {
      if (!(await confirm(t('settings.restoreConfirm', { name })))) return;
      await restoreSnapshot(name);
      toast(t('toast.snapshotRestored'), 'success');
    });

  const handleExport = () =>
    run('export', async () => {
      const content = await window.api.exportData();
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await window.api.saveJsonFile(`calendar-notebook-backup-${stamp}.json`, content);
      if (res.saved && res.path) toast(t('toast.backupExported', { path: res.path }), 'success');
    });

  const handleImport = () =>
    run('import', async () => {
      if (!(await confirm(t('settings.importBackupConfirm')))) return;
      const file = await window.api.openJsonFile();
      if (file.canceled || !file.content) return;
      await importBackup(file.content);
      toast(t('toast.backupImported'), 'success');
    });

  const themeOptions: { key: ThemeMode; labelKey: string }[] = [
    { key: 'light', labelKey: 'settings.theme.light' },
    { key: 'dark', labelKey: 'settings.theme.dark' },
    { key: 'system', labelKey: 'settings.theme.system' },
  ];

  return (
    <div className="view settings-view">
      <div className="view-head">
        <div>
          <div className="eyebrow">{lang === 'zh' ? '偏好与环境' : 'Preferences & environment'}</div>
          <h1>{t('settings.title')}</h1>
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-icon"><Icon name="sun" size={18} /></div>
            <h2>{t('settings.appearance')}</h2>
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{t('settings.theme')}</span>
              <small>{lang === 'zh' ? '莫兰迪配色，浅色与深色各有温度' : 'Morandi palette — light and dark, each with its own warmth'}</small>
            </div>
            <div className="segmented">
              {themeOptions.map((opt) => (
                <button
                  key={opt.key}
                  className={`seg-btn ${settings.theme === opt.key ? 'active' : ''}`}
                  onClick={() => void updateSetting('theme', opt.key).then(() => toast(t('toast.settingSaved')))}
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{t('settings.language')}</span>
              <small>{lang === 'zh' ? '界面、日历与打印内容将随之切换' : 'Interface, calendar and printouts switch together'}</small>
            </div>
            <div className="segmented">
              <button
                className={`seg-btn ${settings.language === 'zh' ? 'active' : ''}`}
                onClick={() => void updateSetting('language', 'zh').then(() => toast(t('toast.settingSaved')))}
              >
                {t('settings.language.zh')}
              </button>
              <button
                className={`seg-btn ${settings.language === 'en' ? 'active' : ''}`}
                onClick={() => void updateSetting('language', 'en').then(() => toast(t('toast.settingSaved')))}
              >
                {t('settings.language.en')}
              </button>
            </div>
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{lang === 'zh' ? '界面缩放' : 'Interface zoom'}</span>
              <small>{lang === 'zh' ? '支持 Ctrl + 加号/减号/0，也可拖动窗口边缘自由调整大小' : 'Ctrl + plus/minus/0, or drag window edges to resize freely'}</small>
            </div>
            <div className="segmented zoom-seg">
              <button className="seg-btn" aria-label={lang === 'zh' ? '缩小' : 'Zoom out'} disabled={zoom <= 0.751} onClick={() => runZoom(() => window.api.zoomOut())}>−</button>
              <button className="seg-btn" onClick={() => runZoom(() => window.api.zoomReset())}>{Math.round(zoom * 100)}%</button>
              <button className="seg-btn" aria-label={lang === 'zh' ? '放大' : 'Zoom in'} disabled={zoom >= 1.749} onClick={() => runZoom(() => window.api.zoomIn())}>＋</button>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-icon"><Icon name="calendar" size={18} /></div>
            <h2>{t('settings.calendar')}</h2>
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{t('settings.weekStart')}</span>
            </div>
            <div className="segmented">
              <button
                className={`seg-btn ${settings.weekStart === 1 ? 'active' : ''}`}
                onClick={() => void updateSetting('weekStart', 1)}
              >
                {t('settings.weekStart.monday')}
              </button>
              <button
                className={`seg-btn ${settings.weekStart === 0 ? 'active' : ''}`}
                onClick={() => void updateSetting('weekStart', 0)}
              >
                {t('settings.weekStart.sunday')}
              </button>
            </div>
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{t('settings.showLunar')}</span>
            </div>
            <Toggle checked={settings.showLunar} onChange={(v) => void updateSetting('showLunar', v)} />
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{t('settings.showJieQi')}</span>
            </div>
            <Toggle checked={settings.showJieQi} onChange={(v) => void updateSetting('showJieQi', v)} />
          </div>
          <div className="setting-row">
            <div className="setting-label">
              <span>{t('settings.showFestivals')}</span>
            </div>
            <Toggle checked={settings.showFestivals} onChange={(v) => void updateSetting('showFestivals', v)} />
          </div>
        </section>

        <section className="settings-card settings-wide">
          <div className="settings-card-head">
            <div className="settings-icon"><Icon name="info" size={18} /></div>
            <h2>{t('settings.holidays')}</h2>
          </div>
          <div className="holiday-info-grid">
            <div className="info-tile">
              <span>{t('settings.holidaySource')}</span>
              <strong>{data.holidays.source}</strong>
              <small>{lang === 'zh' ? `${holidaySummary.years.join(' / ')} 年 · 官方节假日与调休安排` : `${holidaySummary.years.join(' / ')} · official holidays & adjusted workdays`}</small>
            </div>
            <div className="info-tile">
              <span>{t('settings.holidayVersion')}</span>
              <strong>{data.holidays.version}</strong>
              <small>{data.holidays.updatedAt}</small>
            </div>
            <div className="info-tile">
              <span>{t('settings.holidaySummary', { holidays: '', workdays: '' }).replace(/^\s*[:：]?\s*·?\s*/, '') || '汇总'}</span>
              <strong className="holiday-count">{t('settings.holidaySummary', { holidays: holidaySummary.holidays, workdays: holidaySummary.workdays })}</strong>
              <small>{lang === 'zh' ? '数据来自公开通知，已内置离线使用' : 'Built-in from public notices for offline use'}</small>
            </div>
          </div>
          <div className="holiday-actions">
            <button className="btn btn-secondary" disabled={busy === 'holidays'} onClick={() => void handleImportHolidays()}>
              <Icon name="upload" size={15} />
              {t('settings.importHolidays')}
            </button>
            <button className="btn btn-ghost" disabled={busy === 'holidays'} onClick={() => void handleResetHolidays()}>
              <Icon name="refresh" size={15} />
              {t('settings.resetHolidays')}
            </button>
          </div>
          <p className="setting-hint">
            <Icon name="info" size={14} />
            <span>{t('settings.holidayFormatHint')}</span>
          </p>
        </section>

        <FamilyPanel />

        <section className="settings-card settings-wide">
          <div className="settings-card-head">
            <div className="settings-icon"><Icon name="folder" size={18} /></div>
            <h2>{t('settings.data')}</h2>
          </div>
          <div className="data-dir-line">
            <div>
              <span className="tile-label">{t('settings.dataDir')}</span>
              <code className="data-dir-path">{data.dataDir}</code>
            </div>
            <button className="btn btn-ghost btn-small" onClick={() => void handleOpenDataDir()}>
              <Icon name="folder" size={15} />
              {t('settings.openDataDir')}
            </button>
          </div>

          <div className="snapshot-head">
            <h3>{t('settings.snapshots')}</h3>
            <button className="btn btn-secondary btn-small" disabled={busy === 'snapshot'} onClick={() => void handleCreateSnapshot()}>
              <Icon name="plus" size={14} />
              {t('settings.createSnapshot')}
            </button>
          </div>
          <div className="snapshot-list">
            {data.snapshots.length === 0 ? (
              <div className="empty-note">{t('settings.noSnapshots')}</div>
            ) : (
              data.snapshots.map((snap) => (
                <div key={snap.name} className="snapshot-row">
                  <div className="snapshot-main">
                    <Icon name="clock" size={15} />
                    <span className="snapshot-name">{snap.name}</span>
                    <span className="snapshot-time">{formatTimestamp(snap.createdAt, lang)}</span>
                    <span className="snapshot-size">{formatBytes(snap.size)}</span>
                  </div>
                  <button className="btn btn-ghost btn-small" disabled={busy === 'restore'} onClick={() => void handleRestore(snap.name)}>
                    {t('settings.restore')}
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="data-actions">
            <button className="btn btn-secondary" disabled={busy === 'export'} onClick={() => void handleExport()}>
              <Icon name="download" size={15} />
              {t('settings.exportBackup')}
            </button>
            <button className="btn btn-secondary" disabled={busy === 'import'} onClick={() => void handleImport()}>
              <Icon name="upload" size={15} />
              {t('settings.importBackup')}
            </button>
            <button className="btn btn-ghost" onClick={() => openPrint({ kind: 'year' })}>
              <Icon name="printer" size={15} />
              {t('common.printExport')}
            </button>
          </div>
          <p className="setting-hint">
            <Icon name="info" size={14} />
            <span>{t('settings.autoSnapshotHint')}</span>
          </p>
        </section>

        <section className="settings-card settings-wide about-card">
          <div className="settings-card-head">
            <div className="settings-icon brand-icon"><span>{String(currentYear).slice(-2)}</span></div>
            <div>
              <h2>{t('app.title', { year: currentYear })}</h2>
              <div className="about-version">v1.2.0 · Electron + React + SQLite + Supabase</div>
            </div>
          </div>
          <p className="about-text">{t('settings.aboutText')}</p>
          <p className="setting-hint">
            <Icon name="printer" size={14} />
            <span>{t('settings.printHint')}</span>
          </p>
        </section>
      </div>
    </div>
  );
}
