import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useCloud } from '../hooks/useCloud';
import { Icon } from './Icons';

type AuthMode = 'login' | 'signup';

const COPY = {
  zh: {
    eyebrow: 'SUPABASE 云端',
    title: '云端待办',
    intro: '登录后可以在多台设备间同步待办；本地日历与笔记仍然只保存在这台电脑。',
    login: '登录',
    signup: '注册',
    email: '邮箱',
    emailPlaceholder: 'name@example.com',
    password: '密码',
    passwordPlaceholderLogin: '输入密码',
    passwordPlaceholderSignup: '至少 6 位',
    show: '显示',
    hide: '隐藏',
    submitting: '处理中…',
    loginSubmit: '登录',
    signupSubmit: '创建账户',
    restoring: '正在恢复登录状态…',
    close: '关闭',
    signedInAs: '当前账户',
    signOut: '退出登录',
    signingOut: '退出中…',
    addPlaceholder: '添加一条云端待办，按 Enter 保存…',
    add: '添加',
    adding: '添加中…',
    refresh: '刷新',
    todoCount: (total: number, pending: number) => `共 ${total} 条 · ${pending} 条未完成`,
    emptyTitle: '还没有云端待办',
    emptySub: '写下第一件想记住的小事吧。',
    loadingTodos: '正在读取云端待办…',
    unconfigured: '云端功能尚未配置。请在 .env.local 中填写 VITE_SUPABASE_URL 和 VITE_SUPABASE_PUBLISHABLE_KEY，然后重新构建应用。',
    titleRequired: '请填写待办内容。',
    deleteConfirm: '删除这条云端待办吗？此操作无法撤销。',
    signedInToast: '已登录，云端待办已连接。',
    signedOutToast: '已退出登录。',
    signupPending: (email: string) => `确认邮件已发送到 ${email}。请打开邮件里的确认链接，然后回到这里登录。`,
    signupDone: '注册成功，已经自动登录。',
    emailInvalid: '请填写正确的邮箱地址。',
    passwordRequired: '请输入密码。',
    passwordTooShort: '密码至少需要 6 位。',
    todoSaved: '已保存到云端。',
    todoDeleted: '已删除。',
  },
  en: {
    eyebrow: 'SUPABASE CLOUD',
    title: 'Cloud to-dos',
    intro: 'Sign in to sync to-dos across devices. Your local calendar and notes stay on this computer.',
    login: 'Sign in',
    signup: 'Sign up',
    email: 'Email',
    emailPlaceholder: 'name@example.com',
    password: 'Password',
    passwordPlaceholderLogin: 'Enter your password',
    passwordPlaceholderSignup: 'At least 6 characters',
    show: 'Show',
    hide: 'Hide',
    submitting: 'Working…',
    loginSubmit: 'Sign in',
    signupSubmit: 'Create account',
    restoring: 'Restoring your session…',
    close: 'Close',
    signedInAs: 'Signed in as',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    addPlaceholder: 'Add a cloud to-do and press Enter…',
    add: 'Add',
    adding: 'Adding…',
    refresh: 'Refresh',
    todoCount: (total: number, pending: number) => `${total} total · ${pending} open`,
    emptyTitle: 'No cloud to-dos yet',
    emptySub: 'Write down the first thing you want to remember.',
    loadingTodos: 'Loading cloud to-dos…',
    unconfigured: 'Cloud features are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local, then rebuild the app.',
    titleRequired: 'Please enter a to-do first.',
    deleteConfirm: 'Delete this cloud to-do? This cannot be undone.',
    signedInToast: 'Signed in. Cloud to-dos are connected.',
    signedOutToast: 'Signed out.',
    signupPending: (email: string) => `A confirmation email was sent to ${email}. Open the link in that email, then come back and sign in.`,
    signupDone: 'Account created and signed in.',
    emailInvalid: 'Enter a valid email address.',
    passwordRequired: 'Enter your password.',
    passwordTooShort: 'Password must be at least 6 characters.',
    todoSaved: 'Saved to cloud.',
    todoDeleted: 'Deleted.',
  },
};

function friendlyAuthError(message: string, zh: boolean): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) {
    return zh ? '邮箱或密码不正确。' : 'Incorrect email or password.';
  }
  if (m.includes('email not confirmed')) {
    return zh
      ? '邮箱还没有验证。请先打开确认邮件里的链接，再回来登录。'
      : 'Your email is not confirmed yet. Open the link in the confirmation email, then sign in again.';
  }
  if (m.includes('user already registered')) {
    return zh ? '这个邮箱已经注册过了，直接登录即可。' : 'That email is already registered — try signing in.';
  }
  if (m.includes('password should be at least') || m.includes('password is too short')) {
    return zh ? '密码至少需要 6 位。' : 'Password must be at least 6 characters.';
  }
  if (m.includes('unable to validate email') || m.includes('invalid email')) {
    return zh ? '邮箱格式不正确，请检查后再试。' : 'That email address looks invalid.';
  }
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) {
    return zh ? '操作太频繁了，请稍等一会儿再试。' : 'Too many attempts. Please wait a moment and try again.';
  }
  if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('network request failed')) {
    return zh ? '网络连接失败，请检查网络后重试。' : 'Network request failed. Check your connection and try again.';
  }
  if (m.includes('not configured') || m.includes('尚未配置')) {
    return zh ? '云端功能尚未配置。' : 'Cloud features are not configured.';
  }
  return message;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function CloudModal() {
  const { cloudOpen, closeCloud, settings, toast, confirm } = useApp();
  const zh = settings.language === 'zh';
  const c = COPY[zh ? 'zh' : 'en'];

  const cloud = useCloud();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!cloudOpen) {
      setPassword('');
      setShowPassword(false);
      setAuthError('');
      setAuthInfo('');
      setListError('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCloud();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cloudOpen, closeCloud]);

  useEffect(() => {
    setListError(cloud.todosError ? friendlyAuthError(cloud.todosError, zh) : '');
  }, [cloud.todosError, zh]);

  if (!cloudOpen) return null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setAuthError('');
    setAuthInfo('');
  };

  const handleAuth = async () => {
    const cleanEmail = email.trim();
    if (!isEmail(cleanEmail)) {
      setAuthError(c.emailInvalid);
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setAuthError(c.passwordTooShort);
      return;
    }
    if (!password) {
      setAuthError(c.passwordRequired);
      return;
    }

    setAuthBusy(true);
    setAuthError('');
    setAuthInfo('');
    try {
      if (mode === 'login') {
        await cloud.signIn(cleanEmail, password);
        setPassword('');
        setEmail(cleanEmail);
        toast(c.signedInToast, 'success');
      } else {
        const result = await cloud.signUp(cleanEmail, password);
        setPassword('');
        if (result.needsEmailConfirmation) {
          setAuthInfo(c.signupPending(cleanEmail));
          setMode('login');
        } else {
          toast(c.signupDone, 'success');
        }
      }
    } catch (err) {
      setAuthError(friendlyAuthError(err instanceof Error ? err.message : String(err), zh));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdd = async () => {
    if (!newTitle.trim()) {
      setListError(c.titleRequired);
      return;
    }
    setAdding(true);
    setListError('');
    try {
      await cloud.addTodo(newTitle);
      setNewTitle('');
    } catch (err) {
      setListError(friendlyAuthError(err instanceof Error ? err.message : String(err), zh));
    } finally {
      setAdding(false);
    }
  };

  const handleToggle = async (id: string, completed: boolean) => {
    setBusyId(id);
    setListError('');
    try {
      await cloud.toggleTodo(id, completed);
    } catch (err) {
      setListError(friendlyAuthError(err instanceof Error ? err.message : String(err), zh));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm(c.deleteConfirm);
    if (!ok) return;
    setBusyId(id);
    setListError('');
    try {
      await cloud.deleteTodo(id);
      toast(c.todoDeleted, 'success');
    } catch (err) {
      setListError(friendlyAuthError(err instanceof Error ? err.message : String(err), zh));
    } finally {
      setBusyId(null);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setListError('');
    try {
      await cloud.signOut();
      setPassword('');
      setAuthInfo('');
      setAuthError('');
      toast(c.signedOutToast, 'info');
    } catch (err) {
      setListError(friendlyAuthError(err instanceof Error ? err.message : String(err), zh));
    } finally {
      setSigningOut(false);
    }
  };

  const pending = cloud.todos.filter((todo) => !todo.completed).length;
  const signedIn = Boolean(cloud.session);

  return (
    <div className="modal-overlay cloud-overlay" onMouseDown={(e) => e.target === e.currentTarget && closeCloud()}>
      <div className="modal cloud-modal" role="dialog" aria-modal="true" aria-label={c.title}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">{c.eyebrow}</div>
            <h2>{c.title}</h2>
          </div>
          <button className="icon-btn round" type="button" onClick={closeCloud} aria-label={c.close}>
            <Icon name="close" />
          </button>
        </div>

        {!cloud.configured ? (
          <div className="modal-body">
            <div className="cloud-notice cloud-notice-warn">
              <Icon name="info" size={18} />
              <span>{c.unconfigured}</span>
            </div>
          </div>
        ) : cloud.initializing ? (
          <div className="modal-body">
            <div className="cloud-loading">
              <span className="cloud-spinner" aria-hidden="true" />
              {c.restoring}
            </div>
          </div>
        ) : signedIn ? (
          <>
            <div className="modal-body cloud-body">
              <div className="cloud-account">
                <div className="cloud-account-id">
                  <div className="cloud-avatar" aria-hidden="true">
                    <Icon name="cloud" size={18} />
                  </div>
                  <div>
                    <div className="field-label">{c.signedInAs}</div>
                    <div className="cloud-email" title={cloud.userEmail}>{cloud.userEmail}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                >
                  <Icon name="logout" size={14} />
                  {signingOut ? c.signingOut : c.signOut}
                </button>
              </div>

              <form
                className="cloud-add-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAdd();
                }}
              >
                <input
                  className="input input-lg"
                  value={newTitle}
                  maxLength={120}
                  placeholder={c.addPlaceholder}
                  aria-label={c.add}
                  onChange={(e) => {
                    setNewTitle(e.target.value);
                    if (listError) setListError('');
                  }}
                />
                <button type="submit" className="btn btn-primary" disabled={adding || !newTitle.trim()}>
                  <Icon name="plus" size={16} />
                  {adding ? c.adding : c.add}
                </button>
              </form>

              {listError && <div className="form-error cloud-error">{listError}</div>}

              <div className="cloud-list-head">
                <span>{c.todoCount(cloud.todos.length, pending)}</span>
                <button
                  type="button"
                  className="icon-btn tiny"
                  onClick={() => void cloud.loadTodos()}
                  disabled={cloud.todosLoading}
                  title={c.refresh}
                  aria-label={c.refresh}
                >
                  <Icon name="refresh" size={15} />
                </button>
              </div>

              {cloud.todosLoading && cloud.todos.length === 0 ? (
                <div className="cloud-loading">
                  <span className="cloud-spinner" aria-hidden="true" />
                  {c.loadingTodos}
                </div>
              ) : cloud.todos.length === 0 ? (
                <div className="cloud-empty">
                  <div className="cloud-empty-icon" aria-hidden="true">
                    <Icon name="cloud" size={26} />
                  </div>
                  <h3>{c.emptyTitle}</h3>
                  <p>{c.emptySub}</p>
                </div>
              ) : (
                <ul className="cloud-todo-list">
                  {cloud.todos.map((todo) => (
                    <li key={todo.id} className={`cloud-todo ${todo.completed ? 'done' : ''}`}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={todo.completed}
                        aria-label={todo.title}
                        className={`cloud-todo-check ${todo.completed ? 'checked' : ''}`}
                        disabled={busyId === todo.id}
                        onClick={() => void handleToggle(todo.id, !todo.completed)}
                      >
                        {todo.completed && <Icon name="check" size={13} />}
                      </button>
                      <span className="cloud-todo-title">{todo.title}</span>
                      <button
                        type="button"
                        className="icon-btn tiny danger cloud-todo-delete"
                        disabled={busyId === todo.id}
                        onClick={() => void handleDelete(todo.id)}
                        title={zh ? '删除' : 'Delete'}
                        aria-label={zh ? '删除' : 'Delete'}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn-ghost" onClick={closeCloud}>
                {c.close}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="modal-body cloud-body">
              <p className="cloud-intro">{c.intro}</p>

              <div className="cloud-tabs segmented" role="tablist" aria-label={c.title}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  className={`seg-btn ${mode === 'login' ? 'active' : ''}`}
                  onClick={() => switchMode('login')}
                >
                  {c.login}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  className={`seg-btn ${mode === 'signup' ? 'active' : ''}`}
                  onClick={() => switchMode('signup')}
                >
                  {c.signup}
                </button>
              </div>

              <form
                className="form-stack cloud-auth-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAuth();
                }}
              >
                <label className="field">
                  <span className="field-label">{c.email}</span>
                  <input
                    className="input input-lg"
                    type="email"
                    autoFocus
                    autoComplete="email"
                    inputMode="email"
                    spellCheck={false}
                    value={email}
                    placeholder={c.emailPlaceholder}
                    disabled={authBusy}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (authError) setAuthError('');
                    }}
                  />
                </label>

                <label className="field">
                  <span className="cloud-field-top">
                    <span className="field-label">{c.password}</span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setShowPassword((v) => !v)}
                      disabled={authBusy}
                      tabIndex={-1}
                    >
                      {showPassword ? c.hide : c.show}
                    </button>
                  </span>
                  <input
                    className="input input-lg"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    placeholder={mode === 'signup' ? c.passwordPlaceholderSignup : c.passwordPlaceholderLogin}
                    disabled={authBusy}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) setAuthError('');
                    }}
                  />
                </label>

                {authError && <div className="form-error" role="alert">{authError}</div>}
                {authInfo && <div className="cloud-notice" role="status">{authInfo}</div>}

                <button type="submit" className="btn btn-primary cloud-submit" disabled={authBusy}>
                  <Icon name="cloud" size={16} />
                  {authBusy ? c.submitting : mode === 'signup' ? c.signupSubmit : c.loginSubmit}
                </button>
              </form>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn-ghost" onClick={closeCloud}>
                {c.close}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
