import { useEffect } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from './Icons';

export function ToastHost() {
  const { toasts } = useApp();
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.slice(-3).map((item) => (
        <div key={item.id} className={`toast toast-${item.kind}`}>
          <span className="toast-dot" />
          <span className="toast-message">{item.message}</span>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const { confirmState, answerConfirm, t } = useApp();

  useEffect(() => {
    if (!confirmState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        answerConfirm(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmState, answerConfirm]);

  if (!confirmState) return null;

  return (
    <div className="confirm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) answerConfirm(false); }}>
      <div className="confirm-card" role="dialog" aria-modal="true">
        <div className="confirm-icon">
          <Icon name="info" size={22} />
        </div>
        <p className="confirm-message">{confirmState.message}</p>
        <div className="confirm-actions">
          <button className="btn btn-ghost" onClick={() => answerConfirm(false)}>
            {t('confirm.cancel')}
          </button>
          <button className="btn btn-primary" autoFocus onClick={() => answerConfirm(true)}>
            {t('confirm.ok')}
          </button>
        </div>
      </div>
    </div>
  );
}
