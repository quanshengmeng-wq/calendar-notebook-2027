import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useFamilySync } from '../state/FamilySyncContext';
import type { RecycleItem, RecycleKind } from '../shared/types';
import { formatTimestamp } from '../lib/date';
import { Icon } from './Icons';

const KIND_LABEL: Record<RecycleKind, { zh: string; en: string }> = {
  event: { zh: '日程', en: 'Event' },
  page: { zh: '笔记', en: 'Note' },
  dayNote: { zh: '日备注', en: 'Day note' },
  weekNote: { zh: '周备注', en: 'Week note' },
};

export function FamilyPanel() {
  const { settings, data, reload, openCloud, toast, confirm } = useApp();
  const zh = settings.language === 'zh';
  const family = useFamilySync();
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [createdInvite, setCreatedInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [purgeBusy, setPurgeBusy] = useState('');

  const activeInvites = useMemo(
    () => family.invites.filter((i) => !i.used_at && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now()),
    [family.invites],
  );
  const me = family.session?.user.id ?? '';

  const syncText = family.syncStatus.syncing
    ? zh ? '同步中…' : 'Syncing…'
    : family.syncStatus.error
      ? family.syncStatus.error
      : family.syncStatus.pending > 0
        ? zh ? `待同步 ${family.syncStatus.pending} 项` : `${family.syncStatus.pending} pending`
        : family.syncStatus.lastSyncedAt
          ? `${zh ? '已同步' : 'Synced'} · ${formatTimestamp(family.syncStatus.lastSyncedAt, zh ? 'zh' : 'en')}`
          : zh ? '已连接，等待首次同步' : 'Connected, waiting for first sync';

  const copyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast(zh ? '邀请码已复制。' : 'Invite code copied.', 'success');
    } catch {
      toast(zh ? '复制失败，请手动选择邀请码。' : 'Copy failed — select the code manually.', 'error');
    }
  };

  const handleCreateInvite = async () => {
    const invite = await family.createInvite();
    if (invite) setCreatedInvite({ code: invite.code, expires_at: invite.expires_at });
  };

  const handleRestore = async (item: RecycleItem) => {
    try {
      await window.api.restoreRecycle(item.kind, item.key);
      await reload();
      toast(zh ? '已从回收站恢复。' : 'Restored from recycle bin.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handlePurge = async (item: RecycleItem) => {
    const ok = await confirm(
      zh ? `彻底删除「${item.title}」吗？此操作无法撤销。` : `Permanently delete "${item.title}"? This cannot be undone.`,
    );
    if (!ok) return;
    setPurgeBusy(`${item.kind}:${item.key}`);
    try {
      await window.api.purgeRecycle(item.kind, item.key);
      await reload();
      toast(zh ? '已彻底删除。' : 'Permanently deleted.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setPurgeBusy('');
    }
  };

  return (
    <>
      <section className="settings-card settings-wide family-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Icon name="cloud" size={18} /></div>
          <div>
            <h2>{zh ? '家庭空间与多设备同步' : 'Family workspace & sync'}</h2>
            <div className="about-version">
              {zh ? '登录后与家人共享日历、笔记、日/周备注、设置和节假日数据' : 'Share calendar, notes, day/week notes, settings and holidays with your family after signing in'}
            </div>
          </div>
        </div>

        {!family.configured ? (
          <div className="cloud-notice cloud-notice-warn">
            <Icon name="info" size={18} />
            <span>{zh ? '云端服务尚未配置，请先在 .env.local 填写 Supabase 公共配置并重新构建。' : 'Cloud service is not configured. Set Supabase public keys in .env.local and rebuild.'}</span>
          </div>
        ) : !family.session ? (
          <div className="family-setup">
            <p className="setting-hint">
              <Icon name="info" size={14} />
              <span>{zh ? '登录或注册 Supabase 账户后，就可以创建或加入家庭空间。' : 'Sign in or sign up for a Supabase account to create or join a family workspace.'}</span>
            </p>
            <button className="btn btn-primary" type="button" onClick={openCloud}>
              <Icon name="cloud" size={16} />
              {zh ? '打开云端登录' : 'Open cloud sign in'}
            </button>
          </div>
        ) : family.error && !family.workspace ? (
          <div className="cloud-notice cloud-notice-warn">
            <Icon name="info" size={18} />
            <span>{family.error}</span>
          </div>
        ) : !family.workspace ? (
          <div className="family-onboarding">
            <p className="setting-hint">
              <Icon name="info" size={14} />
              <span>
                {zh
                  ? `已登录 ${family.userEmail}。创建新家庭空间，或输入家人分享的 16 位邀请码加入。`
                  : `Signed in as ${family.userEmail}. Create a new family workspace, or join one with the 16-character invite code.`}
              </span>
            </p>
            <div className="family-form-row">
              <input
                className="input"
                value={name}
                maxLength={60}
                placeholder={zh ? '家庭空间名称，例如：我们家' : 'Workspace name, e.g. Our family'}
                onChange={(e) => setName(e.target.value)}
              />
              <button className="btn btn-primary" type="button" disabled={family.busy || !name.trim()} onClick={() => void family.createWorkspace(name)}>
                <Icon name="plus" size={16} />
                {zh ? '创建家庭空间' : 'Create workspace'}
              </button>
            </div>
            <div className="family-form-row">
              <input
                className="input"
                value={joinCode}
                maxLength={32}
                placeholder={zh ? '输入 16 位邀请码' : 'Enter 16-character invite code'}
                onChange={(e) => setJoinCode(e.target.value)}
              />
              <button className="btn btn-secondary" type="button" disabled={family.busy || !joinCode.trim()} onClick={() => void family.redeemInvite(joinCode)}>
                {zh ? '加入家庭空间' : 'Join workspace'}
              </button>
            </div>
            {family.error && <div className="form-error">{family.error}</div>}
          </div>
        ) : (
          <>
            <div className="family-status-bar">
              <div>
                <div className="tile-label">{zh ? '家庭空间' : 'Workspace'}</div>
                <strong className="family-name">{family.workspace.name}</strong>
              </div>
              <div className="family-sync-state">
                <span className={`sync-dot ${family.syncStatus.syncing ? 'busy' : family.syncStatus.error ? 'error' : 'ok'}`} />
                <span>{syncText}</span>
              </div>
              <div className="family-actions">
                <button className="btn btn-ghost btn-small" type="button" disabled={family.busy || family.syncStatus.syncing} onClick={() => void family.runSync()}>
                  <Icon name="refresh" size={15} />
                  {zh ? '立即同步' : 'Sync now'}
                </button>
              </div>
            </div>
            {family.syncStatus.conflicts > 0 && (
              <div className="cloud-notice cloud-notice-warn">
                <Icon name="info" size={18} />
                <span>{zh ? `检测到 ${family.syncStatus.conflicts} 处编辑冲突，已自动保留为「冲突副本」。` : `${family.syncStatus.conflicts} edit conflicts detected and kept as conflict copies.`}</span>
              </div>
            )}

            <div className="family-columns">
              <div className="family-pane">
                <h3>{zh ? '成员' : 'Members'} <span className="family-count">{family.members.length}</span></h3>
                <ul className="family-list">
                  {family.members.map((m) => (
                    <li key={m.user_id} className="family-member-row">
                      <div>
                        <strong>{m.display_name || m.user_id.slice(0, 8)}</strong>
                        {m.user_id === me && <span className="family-me">{zh ? '（我）' : ' (me)'}</span>}
                        <div className="family-member-meta">
                          {m.role === 'owner' ? (zh ? '所有者' : 'Owner') : zh ? '成员' : 'Member'}
                          {' · '}
                          {zh ? '最近在线' : 'last seen'} {formatTimestamp(m.last_seen_at, zh ? 'zh' : 'en')}
                        </div>
                      </div>
                      {family.workspace?.owner_id === me && m.user_id !== me && (
                        <div className="family-row-actions">
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            disabled={family.busy}
                            onClick={async () => {
                              const ok = await confirm(zh ? `把家庭空间所有者转让给 ${m.display_name} 吗？` : `Transfer ownership to ${m.display_name}?`);
                              if (ok) await family.transferOwner(m.user_id);
                            }}
                          >
                            {zh ? '转让所有权' : 'Make owner'}
                          </button>
                          <button
                            className="btn btn-ghost btn-small danger"
                            type="button"
                            disabled={family.busy}
                            onClick={async () => {
                              const ok = await confirm(zh ? `把 ${m.display_name} 移出家庭空间吗？` : `Remove ${m.display_name} from the workspace?`);
                              if (ok) await family.removeMember(m.user_id);
                            }}
                          >
                            {zh ? '移出' : 'Remove'}
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="family-pane">
                <h3>{zh ? '邀请家人' : 'Invite family'}</h3>
                <p className="setting-hint">
                  <Icon name="info" size={14} />
                  <span>{zh ? '邀请码 24 小时内有效、只能使用一次；只有所有者可以生成和撤销。' : 'Invite codes expire in 24 hours and are single-use; only the owner can create or revoke them.'}</span>
                </p>
                {family.workspace?.owner_id === me ? (
                  <button className="btn btn-secondary btn-small" type="button" disabled={family.busy} onClick={() => void handleCreateInvite()}>
                    <Icon name="plus" size={14} />
                    {zh ? '生成邀请码' : 'Create invite code'}
                  </button>
                ) : (
                  <div className="empty-note">{zh ? '只有家庭空间所有者可以邀请成员。' : 'Only the workspace owner can invite members.'}</div>
                )}
                {createdInvite && (
                  <div className="family-invite-new">
                    <span className="tile-label">{zh ? '新邀请码' : 'New invite code'}</span>
                    <div className="family-invite-code">{createdInvite.code}</div>
                    <div className="family-member-meta">
                      {zh ? '有效期至' : 'Expires'} {formatTimestamp(createdInvite.expires_at, zh ? 'zh' : 'en')}
                    </div>
                    <button className="btn btn-primary btn-small" type="button" onClick={() => void copyInvite(createdInvite.code)}>
                      {zh ? '复制邀请码' : 'Copy code'}
                    </button>
                  </div>
                )}
                {activeInvites.length > 0 && (
                  <ul className="family-list family-invite-list">
                    {activeInvites.map((inv) => (
                      <li key={inv.id} className="family-member-row">
                        <div>
                          <code className="family-invite-code small">{inv.code}</code>
                          <div className="family-member-meta">
                            {zh ? '到期' : 'Expires'} {formatTimestamp(inv.expires_at, zh ? 'zh' : 'en')}
                          </div>
                        </div>
                        <div className="family-row-actions">
                          <button className="btn btn-ghost btn-small" type="button" onClick={() => void copyInvite(inv.code)}>
                            {zh ? '复制' : 'Copy'}
                          </button>
                          <button className="btn btn-ghost btn-small danger" type="button" disabled={family.busy} onClick={() => void family.revokeInvite(inv.id)}>
                            {zh ? '撤销' : 'Revoke'}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {family.error && <div className="form-error">{family.error}</div>}
          </>
        )}
      </section>

      <section className="settings-card settings-wide family-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Icon name="trash" size={18} /></div>
          <div>
            <h2>{zh ? '回收站' : 'Recycle bin'}</h2>
            <div className="about-version">
              {zh ? '删除的日程、笔记和备注会保留 30 天，可随时恢复。' : 'Deleted events, notes and note entries stay here for 30 days and can be restored.'}
            </div>
          </div>
        </div>
        {data.recycle.length === 0 ? (
          <div className="empty-note">{zh ? '回收站是空的。' : 'The recycle bin is empty.'}</div>
        ) : (
          <ul className="family-list recycle-list">
            {data.recycle.map((item) => {
              const key = `${item.kind}:${item.key}`;
              return (
                <li key={key} className="family-member-row">
                  <div className="recycle-main">
                    <span className="recycle-kind">{KIND_LABEL[item.kind][zh ? 'zh' : 'en']}</span>
                    <strong>{item.title || (zh ? '未命名' : 'Untitled')}</strong>
                    {item.preview && <span className="recycle-preview">{item.preview}</span>}
                    <span className="family-member-meta">
                      {zh ? '删除于' : 'Deleted'} {formatTimestamp(item.deletedAt, zh ? 'zh' : 'en')}
                    </span>
                  </div>
                  <div className="family-row-actions">
                    <button className="btn btn-ghost btn-small" type="button" onClick={() => void handleRestore(item)}>
                      {zh ? '恢复' : 'Restore'}
                    </button>
                    <button
                      className="btn btn-ghost btn-small danger"
                      type="button"
                      disabled={purgeBusy === key}
                      onClick={() => void handlePurge(item)}
                    >
                      {zh ? '彻底删除' : 'Delete forever'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
