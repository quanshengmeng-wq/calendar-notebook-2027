import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, RealtimeChannel } from '@supabase/supabase-js';
import type { SyncStatus } from '../shared/types';
import { getSupabaseClient, isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from '../lib/supabase';
import { useApp } from './AppContext';

export interface Workspace {
  id: string;
  name: string;
  owner_id: string;
  created_at?: string;
}

export interface WorkspaceMember {
  workspace_id: string;
  user_id: string;
  role: 'owner' | 'member';
  display_name: string;
  joined_at: string;
  last_seen_at: string;
}

export interface WorkspaceInvite {
  id: string;
  workspace_id: string;
  code: string;
  created_by: string;
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface FamilySyncContextValue {
  configured: boolean;
  ready: boolean;
  session: Session | null;
  userEmail: string;
  workspace: Workspace | null;
  members: WorkspaceMember[];
  invites: WorkspaceInvite[];
  syncStatus: SyncStatus;
  busy: boolean;
  error: string;
  refreshTeam: () => Promise<void>;
  createWorkspace: (name: string) => Promise<void>;
  createInvite: () => Promise<WorkspaceInvite | null>;
  revokeInvite: (id: string) => Promise<void>;
  redeemInvite: (code: string) => Promise<void>;
  transferOwner: (userId: string) => Promise<void>;
  removeMember: (userId: string) => Promise<void>;
  runSync: () => Promise<void>;
}

const EMPTY_STATUS: SyncStatus = {
  configured: false,
  syncing: false,
  lastSyncedAt: '',
  pending: 0,
  error: '',
  conflicts: 0,
  revision: 0,
};

const FamilySyncContext = createContext<FamilySyncContextValue | null>(null);

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function FamilySyncProvider({ children }: { children: ReactNode }) {
  const { reload, toast } = useApp();
  const [ready, setReady] = useState(!isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invites, setInvites] = useState<WorkspaceInvite[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(EMPTY_STATUS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const userId = session?.user.id ?? null;
  const workspaceId = workspace?.id ?? null;
  const lastRevision = useRef(0);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const realtimeTimer = useRef<number | null>(null);
  const loadTeamRef = useRef<() => Promise<void>>(async () => {});

  const loadTeam = useCallback(async (wsId: string) => {
    const client = getSupabaseClient();
    const [m, i] = await Promise.all([
      client.from('workspace_members').select('*').eq('workspace_id', wsId).order('joined_at', { ascending: true }),
      client.from('workspace_invites').select('*').eq('workspace_id', wsId).order('created_at', { ascending: false }),
    ]);
    if (!m.error) setMembers((m.data ?? []) as WorkspaceMember[]);
    if (!i.error) setInvites((i.data ?? []) as WorkspaceInvite[]);
  }, []);

  const refreshTeam = useCallback(async () => {
    if (workspaceId) await loadTeam(workspaceId);
  }, [workspaceId, loadTeam]);

  useEffect(() => {
    loadTeamRef.current = async () => {
      if (workspaceId) await loadTeam(workspaceId);
    };
  }, [workspaceId, loadTeam]);

  // Auth session + sync status listeners.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setReady(true);
      return;
    }
    const client = getSupabaseClient();
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setReady(true);
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    void window.api
      .syncStatus()
      .then((s) => {
        if (active) setSyncStatus(s);
      })
      .catch(() => {});
    const offStatus = window.api.onSyncStatus((s) => {
      setSyncStatus((prev) => {
        if (s.revision !== prev.revision) lastRevision.current = s.revision;
        return s;
      });
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
      offStatus();
    };
  }, []);

  // Reload local bootstrap data whenever a pull changed something.
  useEffect(() => {
    if (syncStatus.revision === lastRevision.current && lastRevision.current === 0) return;
    if (syncStatus.revision > 0) {
      lastRevision.current = syncStatus.revision;
      void reload().catch(() => {});
    }
  }, [syncStatus.revision, reload]);

  // Resolve the user's workspace, then start/stop main-process sync.
  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured || !userId) {
      setWorkspace(null);
      setMembers([]);
      setInvites([]);
      void window.api.syncConfigure(null).catch(() => {});
      return;
    }
    const client = getSupabaseClient();
    void (async () => {
      try {
        const { data, error: err } = await client
          .from('workspace_members')
          .select('workspace_id, role, display_name, workspaces(id, name, owner_id, created_at)')
          .eq('user_id', userId)
          .limit(1);
        if (!active) return;
        if (err) throw new Error(err.message);
        const row = (data?.[0] ?? null) as any;
        if (!row) {
          setWorkspace(null);
          setMembers([]);
          setInvites([]);
          await window.api.syncConfigure(null);
          return;
        }
        const ws = (Array.isArray(row.workspaces) ? row.workspaces[0] : row.workspaces) as Workspace;
        setWorkspace(ws);
        await client.rpc('touch_workspace_member', { p_workspace_id: ws.id });
        await loadTeam(ws.id);
        const token = (await client.auth.getSession()).data.session?.access_token;
        if (!token) throw new Error('登录状态已失效，请重新登录。');
        await window.api.syncConfigure({
          url: supabaseUrl,
          anonKey: supabasePublishableKey,
          accessToken: token,
          userId,
          workspaceId: ws.id,
        });
        await window.api.syncRun();
        if (active) setError('');
      } catch (err) {
        if (active) setError(errText(err));
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, loadTeam]);

  // Keep the main-process bearer token fresh when the renderer refreshes its JWT.
  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return;
    const client = getSupabaseClient();
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (event === 'TOKEN_REFRESHED' && next?.access_token) {
        void window.api
          .syncConfigure({
            url: supabaseUrl,
            anonKey: supabasePublishableKey,
            accessToken: next.access_token,
            userId: next.user.id,
            workspaceId: workspaceId ?? '',
          })
          .catch(() => {});
      }
    });
    return () => data.subscription.unsubscribe();
  }, [userId, workspaceId]);

  // Realtime: remote changes trigger a main-process pull/push cycle.
  useEffect(() => {
    if (!isSupabaseConfigured || !workspaceId || !userId) return;
    const client = getSupabaseClient();
    const channel = client.channel(`family-sync-${workspaceId}`);
    const triggerSync = () => {
      if (realtimeTimer.current) window.clearTimeout(realtimeTimer.current);
      realtimeTimer.current = window.setTimeout(() => {
        realtimeTimer.current = null;
        void window.api.syncRun().catch(() => {});
      }, 350);
    };
    for (const table of ['events', 'day_notes', 'week_notes', 'pages', 'workspace_settings', 'workspace_holidays']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `workspace_id=eq.${workspaceId}` }, triggerSync);
    }
    for (const table of ['workspace_members', 'workspace_invites', 'workspaces']) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: table === 'workspaces' ? `id=eq.${workspaceId}` : `workspace_id=eq.${workspaceId}` },
        () => void loadTeamRef.current(),
      );
    }
    channel.subscribe();
    channelRef.current = channel;
    return () => {
      if (realtimeTimer.current) window.clearTimeout(realtimeTimer.current);
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [workspaceId, userId]);

  const withBusy = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      const message = errText(err);
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  }, [toast]);

  const refreshWorkspace = useCallback(async () => {
    if (!userId) return;
    const client = getSupabaseClient();
    const { data, error: err } = await client
      .from('workspace_members')
      .select('workspace_id, role, display_name, workspaces(id, name, owner_id, created_at)')
      .eq('user_id', userId)
      .limit(1);
    if (err) throw new Error(err.message);
    const row = (data?.[0] ?? null) as any;
    if (!row) {
      setWorkspace(null);
      setMembers([]);
      setInvites([]);
      return;
    }
    const ws = (Array.isArray(row.workspaces) ? row.workspaces[0] : row.workspaces) as Workspace;
    setWorkspace(ws);
    await loadTeam(ws.id);
  }, [userId, loadTeam]);

  const createWorkspace = useCallback(
    async (name: string) => {
      await withBusy(async () => {
        const clean = name.trim();
        if (!clean) throw new Error('请输入家庭空间名称。');
        const { error: err } = await getSupabaseClient().rpc('create_workspace', { p_name: clean });
        if (err) throw new Error(err.message);
        await refreshWorkspace();
        toast('家庭空间已创建，正在同步本地数据…', 'success');
      });
    },
    [withBusy, refreshWorkspace, toast],
  );

  const redeemInvite = useCallback(
    async (code: string) => {
      await withBusy(async () => {
        const clean = code.trim();
        if (!clean) throw new Error('请输入邀请码。');
        const { error: err } = await getSupabaseClient().rpc('redeem_workspace_invite', { p_code: clean });
        if (err) throw new Error(err.message);
        await refreshWorkspace();
        toast('已加入家庭空间。', 'success');
      });
    },
    [withBusy, refreshWorkspace, toast],
  );

  const createInvite = useCallback(async () => {
    if (!workspace) return null;
    let invite: WorkspaceInvite | null = null;
    await withBusy(async () => {
      const { data, error: err } = await getSupabaseClient()
        .rpc('create_workspace_invite', { p_workspace_id: workspace.id })
        .single();
      if (err) throw new Error(err.message);
      invite = data as WorkspaceInvite;
      await loadTeam(workspace.id);
    });
    return invite;
  }, [workspace, withBusy, loadTeam]);

  const revokeInvite = useCallback(
    async (id: string) => {
      await withBusy(async () => {
        const { error: err } = await getSupabaseClient().rpc('revoke_workspace_invite', { p_invite_id: id });
        if (err) throw new Error(err.message);
        await refreshTeam();
      });
    },
    [withBusy, refreshTeam],
  );

  const transferOwner = useCallback(
    async (newOwnerId: string) => {
      if (!workspace) return;
      await withBusy(async () => {
        const { error: err } = await getSupabaseClient().rpc('transfer_workspace_owner', {
          p_workspace_id: workspace.id,
          p_new_owner_id: newOwnerId,
        });
        if (err) throw new Error(err.message);
        await refreshWorkspace();
        toast('家庭空间所有者已转让。', 'success');
      });
    },
    [workspace, withBusy, refreshWorkspace, toast],
  );

  const removeMember = useCallback(
    async (targetId: string) => {
      if (!workspace) return;
      await withBusy(async () => {
        const { error: err } = await getSupabaseClient().rpc('remove_workspace_member', {
          p_workspace_id: workspace.id,
          p_user_id: targetId,
        });
        if (err) throw new Error(err.message);
        await refreshTeam();
      });
    },
    [workspace, withBusy, refreshTeam],
  );

  const runSync = useCallback(async () => {
    await withBusy(async () => {
      const status = await window.api.syncRun();
      if (status.error) throw new Error(status.error);
    });
  }, [withBusy]);

  const value = useMemo<FamilySyncContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      ready,
      session,
      userEmail: session?.user.email ?? '',
      workspace,
      members,
      invites,
      syncStatus,
      busy,
      error,
      refreshTeam,
      createWorkspace,
      createInvite,
      revokeInvite,
      redeemInvite,
      transferOwner,
      removeMember,
      runSync,
    }),
    [
      ready,
      session,
      workspace,
      members,
      invites,
      syncStatus,
      busy,
      error,
      refreshTeam,
      createWorkspace,
      createInvite,
      revokeInvite,
      redeemInvite,
      transferOwner,
      removeMember,
      runSync,
    ],
  );

  return <FamilySyncContext.Provider value={value}>{children}</FamilySyncContext.Provider>;
}

export function useFamilySync(): FamilySyncContextValue {
  const ctx = useContext(FamilySyncContext);
  if (!ctx) throw new Error('useFamilySync must be used inside FamilySyncProvider');
  return ctx;
}
