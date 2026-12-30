import { useEffect, useRef } from 'react';
import { AppProvider, useApp } from './state/AppContext';
import { FamilySyncProvider } from './state/FamilySyncContext';
import type { ThemeMode } from './shared/types';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { YearView } from './components/YearView';
import { MonthView } from './components/MonthView';
import { WeekView } from './components/WeekView';
import { NotebookView } from './components/NotebookView';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { DayDetail } from './components/DayDetail';
import { EventModal } from './components/EventModal';
import { CloudModal } from './components/CloudModal';
import { PrintView } from './components/PrintView';
import { ConfirmDialog, ToastHost } from './components/Dialogs';

function useTheme(theme: ThemeMode) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
    };
    apply();
    if (theme !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

function AppShell() {
  const { view, settings, printOpen } = useApp();
  const mainRef = useRef<HTMLElement>(null);
  useTheme(settings.theme);

  useEffect(() => {
    document.documentElement.lang = settings.language === 'zh' ? 'zh-CN' : 'en';
  }, [settings.language]);

  // Each view has its own scrollable area; entering a new view always starts
  // from its heading instead of inheriting the previous view's scroll offset.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [view]);

  const renderView = () => {
    switch (view) {
      case 'year':
        return <YearView />;
      case 'month':
        return (
          <div className="month-layout">
            <MonthView />
            <DayDetail />
          </div>
        );
      case 'week':
        return <WeekView />;
      case 'notebook':
        return <NotebookView />;
      case 'search':
        return <SearchView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <MonthView />;
    }
  };

  return (
    <div className="app-root">
      <div className="app-shell">
        <Header />
        <div className="app-body">
          <Sidebar />
          <main key={view} ref={mainRef} className="main-area">{renderView()}</main>
        </div>
      </div>
      <EventModal />
      <CloudModal />
      {printOpen && <PrintView />}
      <ConfirmDialog />
      <ToastHost />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <FamilySyncProvider>
        <AppShell />
      </FamilySyncProvider>
    </AppProvider>
  );
}
