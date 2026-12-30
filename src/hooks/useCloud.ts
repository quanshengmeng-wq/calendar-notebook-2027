import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

export interface CloudTodo {
  id: string;
  user_id: string;
  title: string;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

const TODO_COLUMNS = 'id,user_id,title,completed,created_at,updated_at';

function errorMessage(error: { message?: string } | null | undefined): string {
  return error?.message ?? 'Unknown Supabase error';
}

function requireClient() {
  if (!isSupabaseConfigured) {
    throw new Error('云端服务尚未配置。');
  }
  return getSupabaseClient();
}

export interface SignUpResult {
  needsEmailConfirmation: boolean;
}

/**
 * Renderer-side Supabase session + cloud todo state.
 * All row access is still enforced by Row Level Security on the server.
 */
export function useCloud() {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(isSupabaseConfigured);
  const [todos, setTodos] = useState<CloudTodo[]>([]);
  const [todosLoading, setTodosLoading] = useState(false);
  const [todosError, setTodosError] = useState('');

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitializing(false);
      return;
    }

    const client = getSupabaseClient();
    let active = true;

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setTodosError(errorMessage(error));
        setSession(data.session ?? null);
        setInitializing(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setTodosError(err instanceof Error ? err.message : String(err));
        setInitializing(false);
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setInitializing(false);
      if (!nextSession) {
        setTodos([]);
        setTodosError('');
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const loadTodos = useCallback(async () => {
    if (!userId) {
      setTodos([]);
      return;
    }
    setTodosLoading(true);
    setTodosError('');
    try {
      const { data, error } = await requireClient()
        .from('todos')
        .select(TODO_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(errorMessage(error));
      setTodos((data ?? []) as CloudTodo[]);
    } catch (err) {
      setTodosError(err instanceof Error ? err.message : String(err));
    } finally {
      setTodosLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId) void loadTodos();
    else {
      setTodos([]);
      setTodosError('');
    }
  }, [userId, loadTodos]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await requireClient().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(errorMessage(error));
    if (!data.session) throw new Error('登录成功但没有拿到会话，请稍后重试。');
    setSession(data.session);
    return data.session;
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<SignUpResult> => {
    const { data, error } = await requireClient().auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(errorMessage(error));
    if (data.session) setSession(data.session);
    return { needsEmailConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await requireClient().auth.signOut();
    if (error) throw new Error(errorMessage(error));
    setSession(null);
    setTodos([]);
  }, []);

  const addTodo = useCallback(
    async (title: string) => {
      const text = title.trim();
      if (!text) throw new Error('待办标题不能为空');
      if (!userId) throw new Error('请先登录');
      const { data, error } = await requireClient()
        .from('todos')
        .insert({ title: text, user_id: userId })
        .select(TODO_COLUMNS)
        .single();
      if (error) throw new Error(errorMessage(error));
      if (!data) throw new Error('新增待办失败');
      setTodos((prev) => [data as CloudTodo, ...prev]);
      return data as CloudTodo;
    },
    [userId],
  );

  const toggleTodo = useCallback(
    async (id: string, completed: boolean) => {
      if (!userId) throw new Error('请先登录');
      const { data, error } = await requireClient()
        .from('todos')
        .update({ completed, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', userId)
        .select(TODO_COLUMNS)
        .single();
      if (error) throw new Error(errorMessage(error));
      if (!data) throw new Error('更新待办失败');
      setTodos((prev) => prev.map((todo) => (todo.id === id ? (data as CloudTodo) : todo)));
    },
    [userId],
  );

  const deleteTodo = useCallback(
    async (id: string) => {
      if (!userId) throw new Error('请先登录');
      const { data, error } = await requireClient()
        .from('todos')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .select('id');
      if (error) throw new Error(errorMessage(error));
      if (!data || data.length === 0) throw new Error('待办不存在，或没有权限删除。');
      setTodos((prev) => prev.filter((todo) => todo.id !== id));
    },
    [userId],
  );

  return {
    configured: isSupabaseConfigured,
    initializing,
    session,
    userEmail: session?.user.email ?? '',
    todos,
    todosLoading,
    todosError,
    loadTodos,
    signIn,
    signUp,
    signOut,
    addTodo,
    toggleTodo,
    deleteTodo,
  };
}
