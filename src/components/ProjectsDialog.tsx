import { useEffect, useState } from 'react';
import type { ProjectSummary } from '../types';
import { backend, supabaseConfigured } from '../lib/persistence';
import { supabase } from '../lib/supabase';
import { downloadExport } from '../lib/exporters';
import { useBuilder } from '../store';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ProjectsDialog({ open, onClose }: Props) {
  const project = useBuilder((s) => s.project);
  const replaceProject = useBuilder((s) => s.replaceProject);
  const newProject = useBuilder((s) => s.newProject);
  const loadDemo = useBuilder((s) => s.loadDemo);
  const markSaved = useBuilder((s) => s.markSaved);
  const showToast = useBuilder((s) => s.showToast);

  const [items, setItems] = useState<ProjectSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [session, setSession] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (supabaseConfigured && supabase) {
      supabase.auth.getUser().then(({ data }) => setSession(data.user?.email ?? null));
    }
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session]);

  async function refresh() {
    try {
      const list = await backend().list();
      setItems(list);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function saveCurrent(copy = false) {
    setBusy(true);
    setError(null);
    try {
      const target = copy
        ? { ...project, id: `prj_${Math.random().toString(36).slice(2, 12)}`, name: `${project.name} copy` }
        : project;
      if (copy) replaceProject(target);
      await backend().save(target);
      markSaved();
      showToast(supabaseConfigured && session ? 'Saved to the cloud' : 'Saved on this device');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function load(id: string) {
    setBusy(true);
    setError(null);
    try {
      const loaded = await backend().load(id);
      if (loaded) {
        replaceProject(loaded);
        showToast(`Opened ${loaded.name}`);
        onClose();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await backend().remove(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signIn() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === 'signin'
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({ email, password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) {
        setError('Check your email to confirm the account, then sign in.');
      } else {
        setSession(result.data.user?.email ?? null);
        setPassword('');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setItems([]);
  }

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h2>Projects</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="modal-body">
          {supabaseConfigured ? (
            <div className="auth-block">
              {session ? (
                <div className="auth-row">
                  <span>
                    Signed in as <strong>{session}</strong>
                  </span>
                  <button type="button" className="mini-button" onClick={signOut}>
                    Sign out
                  </button>
                </div>
              ) : (
                <>
                  <p className="panel-hint">Sign in to save projects to your account.</p>
                  <div className="auth-form">
                    <input
                      type="email"
                      inputMode="email"
                      autoCapitalize="off"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <input
                      type="password"
                      placeholder="Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button type="button" className="primary-button" onClick={signIn} disabled={busy}>
                      {mode === 'signin' ? 'Sign in' : 'Create account'}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
                  >
                    {mode === 'signin' ? 'Create an account instead' : 'I already have an account'}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="notice">
              <strong>Cloud saving is not connected yet.</strong> Projects save on this device.
              Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to switch
              saving to your Supabase project.
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="primary-button" onClick={() => saveCurrent(false)} disabled={busy}>
              Save current robot
            </button>
            <button type="button" className="ghost-button" onClick={() => saveCurrent(true)} disabled={busy}>
              Save as copy
            </button>
            <button type="button" className="ghost-button" onClick={() => { newProject(); onClose(); }}>
              New robot
            </button>
            <button type="button" className="ghost-button" onClick={() => { loadDemo(); onClose(); }}>
              Load demo robot
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                void downloadExport(project);
                showToast('Build files exported');
              }}
            >
              Export build files
            </button>
          </div>

          {error ? <p className="error-text">{error}</p> : null}

          <h3 className="list-title">Saved robots</h3>
          {items.length === 0 ? (
            <p className="panel-hint">Nothing saved yet.</p>
          ) : (
            <ul className="project-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" className="project-open" onClick={() => load(item.id)}>
                    <span className="project-name">{item.name}</span>
                    <span className="project-meta">
                      {item.linkCount} links · {new Date(item.updatedAt).toLocaleDateString()}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-button is-danger"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => remove(item.id)}
                  >
                    🗑
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
