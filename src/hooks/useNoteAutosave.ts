import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveStatus = 'idle' | 'saving' | 'saved';

/**
 * Auto-saves a text note keyed by an id (date or week-start). When the key changes
 * or the component unmounts, pending edits for the previous key are flushed first.
 */
export function useNoteAutosave(key: string, stored: string, save: (key: string, content: string) => Promise<unknown>) {
  const [draft, setDraft] = useState(stored);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const keyRef = useRef(key);
  const draftRef = useRef(draft);
  const dirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    const saveKey = keyRef.current;
    const content = draftRef.current;
    dirtyRef.current = false;
    setStatus('saving');
    try {
      await save(saveKey, content);
      if (keyRef.current === saveKey && draftRef.current === content) setStatus('saved');
    } catch {
      dirtyRef.current = true;
      if (keyRef.current === saveKey) setStatus('idle');
    }
  }, [save]);

  // Flush the previous key and load the new key's content when the key changes.
  useEffect(() => {
    if (keyRef.current === key) return;
    void flush();
    keyRef.current = key;
    draftRef.current = stored;
    dirtyRef.current = false;
    setDraft(stored);
    setStatus('idle');
  }, [key, stored, flush]);

  // Flush on unmount.
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      void flush();
    };
  }, [flush]);

  const update = useCallback(
    (value: string) => {
      setDraft(value);
      draftRef.current = value;
      dirtyRef.current = true;
      setStatus('idle');
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        void flush();
      }, 550);
    },
    [flush],
  );

  const flushNow = useCallback(() => {
    void flush();
  }, [flush]);

  return { draft, update, status, flushNow };
}
