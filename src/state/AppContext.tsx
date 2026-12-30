import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  AppSettings,
  BootstrapData,
  CalendarEvent,
  DayNote,
  EventInput,
  NotebookPage,
  PageInput,
  PrintScope,
  WeekNote,
} from '../shared/types';
import { createTranslator } from '../lib/i18n';
import { clampYear, dayOf, daysInMonth, isSupportedYmd, monthOf, todayClamped, ymd, yearOf } from '../lib/date';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ConfirmState {
  message: string;
  resolve: (ok: boolean) => void;
}

export interface AppContextValue {
  data: BootstrapData;
  settings: AppSettings;
  t: (key: string, vars?: Record<string, string | number>) => string;
  view: AppSettings['lastView'];
  setView: (view: AppSettings['lastView']) => void;
  selectedDate: string;
  selectDate: (date: string) => void;
  currentYear: number;
  setCurrentYear: (year: number) => void;
  currentMonth: number;
  setCurrentMonth: (month: number) => void;
  activePageId: number | null;
  setActivePageId: (id: number | null) => void;
  toasts: ToastItem[];
  toast: (message: string, kind?: ToastKind) => void;
  confirm: (message: string) => Promise<boolean>;
  confirmState: ConfirmState | null;
  answerConfirm: (ok: boolean) => void;
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  saveEvent: (input: EventInput) => Promise<CalendarEvent>;
  deleteEvent: (id: number) => Promise<void>;
  saveDayNote: (date: string, content: string) => Promise<DayNote>;
  saveWeekNote: (weekKey: string, content: string) => Promise<WeekNote>;
  createPage: () => Promise<NotebookPage>;
  updatePage: (id: number, patch: Partial<PageInput>) => Promise<NotebookPage>;
  deletePage: (id: number) => Promise<void>;
  importHolidays: (json: string) => Promise<void>;
  resetHolidays: () => Promise<void>;
  createSnapshot: () => Promise<void>;
  restoreSnapshot: (name: string) => Promise<void>;
  importBackup: (json: string) => Promise<void>;
  refreshSnapshots: () => Promise<void>;
  printOpen: boolean;
  printInitialScope: PrintScope | null;
  openPrint: (scope?: PrintScope) => void;
  closePrint: () => void;
  eventModal: { date: string; event: CalendarEvent | null } | null;
  openEventModal: (date: string, event?: CalendarEvent | null) => void;
  closeEventModal: () => void;
  cloudOpen: boolean;
  openCloud: () => void;
  closeCloud: () => void;
  reload: () => Promise<BootstrapData>;
}

const AppContext = createContext<AppContextValue | null>(null);

function settingsValue(value: AppSettings[keyof AppSettings]): string {
  if (typeof value === 'boolean') return value ? '1' : '0';
  return String(value);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => todayClamped());
  const [activePageId, setActivePageId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [printInitialScope, setPrintInitialScope] = useState<PrintScope | null>(null);
  const [eventModal, setEventModal] = useState<{ date: string; event: CalendarEvent | null } | null>(null);
  const [cloudOpen, setCloudOpen] = useState(false);
  const dataRef = useRef<BootstrapData | null>(null);
  const toastId = useRef(0);

  const applyData = useCallback((incoming: BootstrapData) => {
    dataRef.current = incoming;
    setData(incoming);
    const initialDate = incoming.settings.lastDate && isSupportedYmd(incoming.settings.lastDate) ? incoming.settings.lastDate : todayClamped();
    setSelectedDate(initialDate);
    setActivePageId((prev) => {
      if (prev !== null && incoming.pages.some((p) => p.id === prev)) return prev;
      return null;
    });
  }, []);

  const load = useCallback(async () => {
    try {
      if (!window.api) throw new Error('未检测到 Electron 预加载接口，请通过 Electron 启动应用。');
      const boot = await window.api.bootstrap();
      applyData(boot);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [applyData]);

  useEffect(() => {
    void load();
  }, [load]);

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3600);
  }, []);

  const confirm = useCallback((message: string) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ message, resolve });
    });
  }, []);

  const answerConfirm = useCallback((ok: boolean) => {
    setConfirmState((state) => {
      state?.resolve(ok);
      return null;
    });
  }, []);

  const t = useMemo(() => createTranslator(data?.settings.language ?? 'zh'), [data?.settings.language]);

  const setView = useCallback(
    (view: AppSettings['lastView']) => {
      if (!dataRef.current) return;
      setData((d) => (d ? { ...d, settings: { ...d.settings, lastView: view } } : d));
      void window.api.setSetting('lastView', view).catch((err) => toast(String(err?.message ?? err), 'error'));
    },
    [toast],
  );

  const updateSetting = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      const prev = dataRef.current?.settings;
      if (!prev) return;
      setData((d) => (d ? { ...d, settings: { ...d.settings, [key]: value } } : d));
      try {
        const updated = await window.api.setSetting(key, settingsValue(value));
        setData((d) => {
          if (!d) return d;
          const merged = { ...d, settings: { ...d.settings, [key]: updated[key] } };
          dataRef.current = merged;
          return merged;
        });
      } catch (err) {
        setData((d) => (d ? { ...d, settings: { ...d.settings, [key]: prev[key] } } : d));
        toast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [toast],
  );

  const selectDate = useCallback(
    (date: string) => {
      if (!isSupportedYmd(date)) return;
      setSelectedDate(date);
      void window.api.setSetting('lastDate', date).catch((err) => toast(String(err?.message ?? err), 'error'));
    },
    [toast],
  );

  const currentYear = yearOf(selectedDate);
  const currentMonth = monthOf(selectedDate);

  const setCurrentMonth = useCallback(
    (month: number) => {
      const m = Math.min(12, Math.max(1, Math.trunc(month)));
      const day = Math.min(dayOf(selectedDate), daysInMonth(currentYear, m));
      selectDate(ymd(currentYear, m, day));
    },
    [selectDate, selectedDate, currentYear],
  );

  const setCurrentYear = useCallback(
    (year: number) => {
      const y = clampYear(year);
      const day = Math.min(dayOf(selectedDate), daysInMonth(y, currentMonth));
      selectDate(ymd(y, currentMonth, day));
    },
    [selectDate, selectedDate, currentMonth],
  );

  const saveEvent = useCallback(async (input: EventInput) => {
    const saved = await window.api.saveEvent(input);
    setData((d) => {
      if (!d) return d;
      const exists = d.events.some((e) => e.id === saved.id);
      const merged = { ...d, events: exists ? d.events.map((e) => (e.id === saved.id ? saved : e)) : [...d.events, saved] };
      dataRef.current = merged;
      return merged;
    });
    return saved;
  }, []);

  const deleteEvent = useCallback(async (id: number) => {
    await window.api.deleteEvent(id);
    setData((d) => (d ? { ...d, events: d.events.filter((e) => e.id !== id) } : d));
  }, []);

  const saveDayNote = useCallback(async (date: string, content: string) => {
    const saved = await window.api.saveDayNote(date, content);
    setData((d) => {
      if (!d) return d;
      const exists = d.dayNotes.some((n) => n.date === date);
      const merged = { ...d, dayNotes: exists ? d.dayNotes.map((n) => (n.date === date ? saved : n)) : [...d.dayNotes, saved] };
      dataRef.current = merged;
      return merged;
    });
    return saved;
  }, []);

  const saveWeekNote = useCallback(async (weekKey: string, content: string) => {
    const saved = await window.api.saveWeekNote(weekKey, content);
    setData((d) => {
      if (!d) return d;
      const exists = d.weekNotes.some((n) => n.weekKey === weekKey);
      const merged = { ...d, weekNotes: exists ? d.weekNotes.map((n) => (n.weekKey === weekKey ? saved : n)) : [...d.weekNotes, saved] };
      dataRef.current = merged;
      return merged;
    });
    return saved;
  }, []);

  const createPage = useCallback(async () => {
    const page = await window.api.createPage({});
    setData((d) => {
      if (!d) return d;
      const merged = { ...d, pages: [page, ...d.pages] };
      dataRef.current = merged;
      return merged;
    });
    setActivePageId(page.id);
    return page;
  }, []);

  const updatePage = useCallback(async (id: number, patch: Partial<PageInput>) => {
    const saved = await window.api.updatePage(id, patch);
    setData((d) => {
      if (!d) return d;
      const merged = { ...d, pages: d.pages.map((p) => (p.id === id ? saved : p)) };
      dataRef.current = merged;
      return merged;
    });
    return saved;
  }, []);

  const deletePage = useCallback(
    async (id: number) => {
      await window.api.deletePage(id);
      setData((d) => {
        if (!d) return d;
        const pages = d.pages.filter((p) => p.id !== id);
        const merged = { ...d, pages };
        dataRef.current = merged;
        return merged;
      });
      setActivePageId((prev) => (prev === id ? null : prev));
    },
    [],
  );

  const importHolidays = useCallback(async (json: string) => {
    const holidays = await window.api.importHolidays(json);
    setData((d) => {
      if (!d) return d;
      const merged = { ...d, holidays };
      dataRef.current = merged;
      return merged;
    });
  }, []);

  const resetHolidays = useCallback(async () => {
    const holidays = await window.api.resetHolidays();
    setData((d) => {
      if (!d) return d;
      const merged = { ...d, holidays };
      dataRef.current = merged;
      return merged;
    });
  }, []);

  const createSnapshot = useCallback(async () => {
    const boot = await window.api.createSnapshot();
    applyData(boot);
  }, [applyData]);

  const restoreSnapshot = useCallback(
    async (name: string) => {
      const boot = await window.api.restoreSnapshot(name);
      applyData(boot);
    },
    [applyData],
  );

  const importBackup = useCallback(
    async (json: string) => {
      const boot = await window.api.importData(json);
      applyData(boot);
    },
    [applyData],
  );

  const refreshSnapshots = useCallback(async () => {
    const snapshots = await window.api.getSnapshots();
    setData((d) => {
      if (!d) return d;
      const merged = { ...d, snapshots };
      dataRef.current = merged;
      return merged;
    });
  }, []);

  const openPrint = useCallback((scope?: PrintScope) => {
    setPrintInitialScope(scope ?? null);
    setPrintOpen(true);
  }, []);

  const closePrint = useCallback(() => setPrintOpen(false), []);

  const openEventModal = useCallback((date: string, event: CalendarEvent | null = null) => {
    setEventModal({ date, event });
  }, []);

  const closeEventModal = useCallback(() => setEventModal(null), []);

  const openCloud = useCallback(() => setCloudOpen(true), []);
  const closeCloud = useCallback(() => setCloudOpen(false), []);

  const reload = useCallback(async () => {
    const boot = await window.api.bootstrap();
    applyData(boot);
    return boot;
  }, [applyData]);

  if (!data) {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <div className="boot-logo">27</div>
          {loadError ? (
            <>
              <h2>应用启动失败</h2>
              <p className="boot-error">{loadError}</p>
              <button className="btn btn-primary" onClick={() => void load()}>
                重试
              </button>
            </>
          ) : (
            <>
              <h2>正在打开日历记事本…</h2>
              <p>正在读取本机数据</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const value: AppContextValue = {
    data,
    settings: data.settings,
    t,
    view: data.settings.lastView,
    setView,
    selectedDate,
    selectDate,
    currentYear,
    setCurrentYear,
    currentMonth,
    setCurrentMonth,
    activePageId,
    setActivePageId,
    toasts,
    toast,
    confirm,
    confirmState,
    answerConfirm,
    updateSetting,
    saveEvent,
    deleteEvent,
    saveDayNote,
    saveWeekNote,
    createPage,
    updatePage,
    deletePage,
    importHolidays,
    resetHolidays,
    createSnapshot,
    restoreSnapshot,
    importBackup,
    refreshSnapshots,
    printOpen,
    printInitialScope,
    openPrint,
    closePrint,
    eventModal,
    openEventModal,
    closeEventModal,
    cloudOpen,
    openCloud,
    closeCloud,
    reload,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
