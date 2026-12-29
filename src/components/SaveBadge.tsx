import type { SaveStatus } from '../hooks/useNoteAutosave';
import { Icon } from './Icons';

export function SaveBadge({ status, t }: { status: SaveStatus; t: (key: string) => string }) {
  if (status === 'saving') return <span className="save-badge saving">{t('common.saving')}</span>;
  if (status === 'saved')
    return (
      <span className="save-badge saved">
        <Icon name="check" size={12} /> {t('common.saved')}
      </span>
    );
  return <span className="save-badge">{t('common.autoSave')}</span>;
}
