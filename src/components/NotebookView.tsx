import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { NotebookPage, PageTemplate } from '../shared/types';
import { formatTimestamp } from '../lib/date';
import { renderMarkdown, stripMarkdown } from '../lib/markdown';
import { Icon, type IconName } from './Icons';

interface Draft {
  title: string;
  content: string;
  template: PageTemplate;
  tagsText: string;
}

const TEMPLATES: { key: PageTemplate; icon: IconName; labelKey: string }[] = [
  { key: 'grid', icon: 'grid', labelKey: 'notebook.template.grid' },
  { key: 'lined', icon: 'lined', labelKey: 'notebook.template.lined' },
  { key: 'blank', icon: 'blank', labelKey: 'notebook.template.blank' },
];

function toDraft(page: NotebookPage): Draft {
  return { title: page.title, content: page.content, template: page.template, tagsText: page.tags.join(', ') };
}

function parseTags(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

function PageEditor({ page }: { page: NotebookPage }) {
  const { t, settings, selectedDate, updatePage, deletePage, toast, confirm, openPrint } = useApp();
  const lang = settings.language;
  const [draft, setDraft] = useState<Draft>(() => toDraft(page));
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const draftRef = useRef(draft);
  const dirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const deletedRef = useRef(false);
  const contentRef = useRef<HTMLTextAreaElement>(null);

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (deletedRef.current || !dirtyRef.current) return;
    const d = draftRef.current;
    dirtyRef.current = false;
    setStatus('saving');
    try {
      await updatePage(page.id, { title: d.title, content: d.content, template: d.template, tags: parseTags(d.tagsText) });
      if (!deletedRef.current) setStatus('saved');
    } catch (err) {
      dirtyRef.current = true;
      setStatus('error');
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  }, [page.id, updatePage, toast]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      void flush();
    };
  }, [flush]);

  const change = (patch: Partial<Draft>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      draftRef.current = next;
      return next;
    });
    dirtyRef.current = true;
    setStatus('idle');
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void flush();
    }, 550);
  };

  const focusContent = (start: number, end: number) => {
    window.requestAnimationFrame(() => {
      const el = contentRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const wrapSelection = (prefix: string, suffix: string, fallback: string) => {
    if (mode !== 'edit') return;
    const el = contentRef.current;
    const value = draftRef.current.content;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    change({ content: next });
    focusContent(start + prefix.length, start + prefix.length + selected.length);
  };

  const prefixLine = (prefix: string) => {
    if (mode !== 'edit') return;
    const el = contentRef.current;
    const value = draftRef.current.content;
    const start = el?.selectionStart ?? value.length;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
    change({ content: next });
    focusContent(start + prefix.length, start + prefix.length);
  };

  const insertAtCursor = (text: string) => {
    if (mode !== 'edit') return;
    const el = contentRef.current;
    const value = draftRef.current.content;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    change({ content: next });
    focusContent(start + text.length, start + text.length);
  };

  const handleDelete = async () => {
    const ok = await confirm(t('notebook.deleteConfirm'));
    if (!ok) return;
    dirtyRef.current = false;
    deletedRef.current = true;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    try {
      await deletePage(page.id);
      toast(t('toast.pageDeleted'), 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const tags = parseTags(draft.tagsText);
  const previewHtml = useMemo(() => renderMarkdown(draft.content), [draft.content]);
  const charCount = draft.content.replace(/\s/g, '').length;

  return (
    <div className="nb-editor">
      <div className="nb-editor-top">
        <input
          className="nb-title-input"
          value={draft.title}
          placeholder={t('notebook.pageTitlePlaceholder')}
          onChange={(e) => change({ title: e.target.value })}
          onBlur={() => void flush()}
        />
        <div className="nb-meta-row">
          <div className="nb-meta-left">
            <span>{t('notebook.updated', { time: formatTimestamp(page.updatedAt, lang) })}</span>
            <span className="dot-sep">·</span>
            <span>{t('notebook.wordCount', { n: charCount })}</span>
            {status === 'saving' && <span className="save-badge saving">{t('common.saving')}</span>}
            {status === 'saved' && <span className="save-badge saved"><Icon name="check" size={12} /> {t('common.saved')}</span>}
            {status === 'error' && <span className="save-badge error">{t('common.error')}</span>}
          </div>
          <div className="nb-meta-actions">
            <button className="icon-btn tiny" title={t('common.printExport')} onClick={() => openPrint({ kind: 'page', pageId: page.id })}>
              <Icon name="printer" size={16} />
            </button>
            <button className="icon-btn tiny danger" title={t('common.delete')} onClick={() => void handleDelete()}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="nb-toolbar">
        <div className="toolbar-group">
          <span className="toolbar-label">{t('notebook.template')}</span>
          <div className="segmented">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.key}
                className={`seg-btn ${draft.template === tpl.key ? 'active' : ''}`}
                onClick={() => change({ template: tpl.key })}
                title={t(tpl.labelKey)}
              >
                <Icon name={tpl.icon} size={15} />
                <span>{t(tpl.labelKey)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar-group">
          <div className="segmented">
            <button className={`seg-btn ${mode === 'edit' ? 'active' : ''}`} onClick={() => setMode('edit')}>
              <Icon name="pen" size={15} />
              <span>{t('notebook.editor')}</span>
            </button>
            <button className={`seg-btn ${mode === 'preview' ? 'active' : ''}`} onClick={() => setMode('preview')}>
              <Icon name="eye" size={15} />
              <span>{t('notebook.preview')}</span>
            </button>
          </div>
        </div>
        <div className="toolbar-group md-tools">
          <button className="tool-btn" title={t('notebook.bold')} disabled={mode !== 'edit'} onClick={() => wrapSelection('**', '**', t('notebook.bold'))}>
            <Icon name="bold" size={16} />
          </button>
          <button className="tool-btn" title={t('notebook.heading')} disabled={mode !== 'edit'} onClick={() => prefixLine('## ')}>
            <Icon name="heading" size={16} />
          </button>
          <button className="tool-btn" title={t('notebook.list')} disabled={mode !== 'edit'} onClick={() => prefixLine('- ')}>
            <Icon name="list" size={16} />
          </button>
          <button className="tool-btn" title={t('notebook.checkbox')} disabled={mode !== 'edit'} onClick={() => prefixLine('- [ ] ')}>
            <Icon name="checkbox" size={16} />
          </button>
          <button className="tool-btn text-tool" disabled={mode !== 'edit'} onClick={() => insertAtCursor(selectedDate)}>
            <Icon name="calendar" size={15} />
            <span>{t('notebook.insertDate')}</span>
          </button>
        </div>
      </div>

      <div className="nb-tags-row">
        <Icon name="tag" size={15} />
        <input
          className="nb-tags-input"
          value={draft.tagsText}
          placeholder={t('notebook.tagsPlaceholder')}
          onChange={(e) => change({ tagsText: e.target.value })}
          onBlur={() => void flush()}
        />
        {tags.length > 0 && (
          <div className="nb-tag-chips">
            {tags.map((tag) => (
              <span key={tag} className="tag-chip">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={`page-paper template-${draft.template} ${mode === 'preview' ? 'previewing' : ''}`}>
        {mode === 'edit' ? (
          <textarea
            ref={contentRef}
            className="nb-content-input"
            value={draft.content}
            placeholder={t('notebook.editorPlaceholder')}
            spellCheck={false}
            onChange={(e) => change({ content: e.target.value })}
            onBlur={() => void flush()}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                insertAtCursor('  ');
              }
            }}
          />
        ) : previewHtml ? (
          <div className="markdown-body" dangerouslySetInnerHTML={{ __html: previewHtml }} />
        ) : (
          <div className="preview-empty">{t('notebook.previewEmpty')}</div>
        )}
      </div>
    </div>
  );
}

export function NotebookView() {
  const { t, settings, data, activePageId, setActivePageId, createPage, toast } = useApp();
  const lang = settings.language;
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const pages = useMemo(() => [...data.pages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [data.pages]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter((p) => `${p.title}\n${p.content}\n${p.tags.join(' ')}`.toLowerCase().includes(q));
  }, [pages, query]);

  const activePage = useMemo(() => data.pages.find((p) => p.id === activePageId) ?? null, [data.pages, activePageId]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      await createPage();
      setQuery('');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="view notebook-view">
      <div className="nb-layout">
        <aside className="nb-sidebar">
          <div className="nb-side-head">
            <div>
              <div className="eyebrow">{lang === 'zh' ? '独立笔记 · Markdown' : 'Standalone notes · Markdown'}</div>
              <h1>{t('notebook.title')}</h1>
            </div>
            <button className="btn btn-primary btn-small" disabled={creating} onClick={() => void handleCreate()}>
              <Icon name="plus" size={15} />
              {t('notebook.newPage')}
            </button>
          </div>
          <div className="nb-search">
            <Icon name="search" size={15} />
            <input value={query} placeholder={t('notebook.searchPlaceholder')} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="nb-count">
            {lang === 'zh' ? `共 ${pages.length} 篇笔记` : `${pages.length} note${pages.length === 1 ? '' : 's'}`}
          </div>
          <div className="nb-list">
            {filtered.length === 0 ? (
              <div className="empty-note">{pages.length === 0 ? t('notebook.emptyList') : t('notebook.noResults')}</div>
            ) : (
              filtered.map((p) => {
                const snippet = stripMarkdown(p.content).slice(0, 56) || (lang === 'zh' ? '暂无内容' : 'No content yet');
                return (
                  <button key={p.id} className={`nb-item ${p.id === activePageId ? 'active' : ''}`} onClick={() => setActivePageId(p.id)}>
                    <div className="nb-item-title">{p.title.trim() || t('notebook.untitled')}</div>
                    <div className="nb-item-snippet">{snippet}</div>
                    <div className="nb-item-foot">
                      <span>{formatTimestamp(p.updatedAt, lang)}</span>
                      <span className="nb-item-tags">
                        {p.tags.slice(0, 2).map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="nb-main">
          {activePage ? (
            <PageEditor key={activePage.id} page={activePage} />
          ) : (
            <div className="nb-empty">
              <div className="nb-empty-icon">
                <Icon name="book" size={34} />
              </div>
              <h2>{t('notebook.emptyTitle')}</h2>
              <p>{t('notebook.emptyHint')}</p>
              <button className="btn btn-primary" disabled={creating} onClick={() => void handleCreate()}>
                <Icon name="plus" size={16} />
                {t('notebook.newPage')}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
