import { useEffect, useMemo, useRef, useState } from 'react';
import { Viewport } from './components/Viewport';
import { PartsPanel } from './components/PartsPanel';
import { TreePanel } from './components/TreePanel';
import { Inspector } from './components/Inspector';
import { ProjectsDialog } from './components/ProjectsDialog';
import { PosePanel } from './components/PosePanel';
import { BrainPanel } from './components/BrainPanel';
import { RoomOverlay } from './components/RoomOverlay';
import { backend, supabaseConfigured } from './lib/persistence';
import { downloadExport } from './lib/exporters';
import { sampleClip } from './lib/clips';
import { useBuilder } from './store';

type Tab = 'parts' | 'tree' | 'pose' | 'brain' | 'edit';

function useIsMobile() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 959px)').matches : true,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 959px)');
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

export function App() {
  const project = useBuilder((s) => s.project);
  const angles = useBuilder((s) => s.angles);
  const physics = useBuilder((s) => s.physics);
  const gait = useBuilder((s) => s.gait);
  const selection = useBuilder((s) => s.selection);
  const select = useBuilder((s) => s.select);
  const setProjectName = useBuilder((s) => s.setProjectName);
  const dirty = useBuilder((s) => s.dirty);
  const markSaved = useBuilder((s) => s.markSaved);
  const showToast = useBuilder((s) => s.showToast);
  const toast = useBuilder((s) => s.toast);
  const roomMode = useBuilder((s) => s.roomMode);
  const staleAxes = useBuilder((s) => s.staleAxes);
  const dismissStaleAxes = useBuilder((s) => s.dismissStaleAxes);
  const loadDemo = useBuilder((s) => s.loadDemo);

  const isMobile = useIsMobile();
  const [tab, setTab] = useState<Tab>('parts');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => showToast(null), 1900);
    return () => window.clearTimeout(id);
  }, [toast, showToast]);

  const title = useMemo(() => project.name || 'Untitled robot', [project.name]);

  async function save() {
    setSaving(true);
    try {
      await backend().save(project);
      markSaved();
      showToast(supabaseConfigured ? 'Saved to the cloud' : 'Saved on this device');
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function openTab(next: Tab) {
    if (isMobile) {
      if (sheetOpen && tab === next) {
        setSheetOpen(false);
      } else {
        setTab(next);
        setSheetOpen(true);
      }
    } else {
      setTab(next);
    }
  }

  const selectionLabel = selection
    ? project.links.find((l) => l.id === selection.id)?.name ??
      project.joints.find((j) => j.id === selection.id)?.name ??
      'Selection'
    : 'Nothing selected';

  return (
    <div className={`app${isMobile ? ' is-mobile' : ''}${roomMode ? ' is-room' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">◉</span>
          <input
            className="project-name"
            value={project.name}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Robot name"
            spellCheck={false}
          />
        </div>
        <div className="topbar-actions">
          <span className={`save-state${dirty ? ' is-dirty' : ''}`}>
            {saving ? 'Saving…' : dirty ? 'Unsaved' : 'Saved'}
          </span>
          <button
            type="button"
            className="ghost-button compact"
            onClick={() => {
              void downloadExport(project)
                .then(() => showToast('Build files exported'))
                .catch((e) => showToast(`Export failed: ${e instanceof Error ? e.message : e}`));
            }}
            title="Export URDF, MJCF and STL as a zip"
          >
            Export
          </button>
          <button type="button" className="primary-button compact" onClick={save} disabled={saving}>
            Save
          </button>
          <button
            type="button"
            className="ghost-button compact"
            onClick={() => setProjectsOpen(true)}
          >
            Projects
          </button>
        </div>
      </header>

      <div className="workspace">
        {!isMobile ? (
          <aside className="panel panel-left">
            <div className="panel-tabs">
              <button
                type="button"
                className={tab === 'parts' ? 'is-active' : ''}
                onClick={() => setTab('parts')}
              >
                Parts
              </button>
              <button
                type="button"
                className={tab === 'tree' ? 'is-active' : ''}
                onClick={() => setTab('tree')}
              >
                Tree
              </button>
              <button
                type="button"
                className={tab === 'pose' ? 'is-active' : ''}
                onClick={() => setTab('pose')}
              >
                Pose
              </button>
            </div>
            <div className="panel-scroll">
              {tab === 'tree' ? <TreePanel /> : tab === 'pose' ? <PosePanel /> : <PartsPanel />}
            </div>
          </aside>
        ) : null}

        <main className="viewport">
          <Viewport
            project={project}
            angles={angles}
            physics={physics}
            gait={gait}
            selectedId={selection?.id ?? null}
            selectedKind={selection?.kind ?? null}
            onSelectLink={(id) => select(id ? { id, kind: 'link' } : null)}
            onSelectJoint={(id) => select({ id, kind: 'joint' })}
          />
          <div className="viewport-badge">{selectionLabel}</div>
          {staleAxes ? (
            <div className="notice">
              <span>Saved before the demo's leg axes were corrected.</span>
              <button type="button" onClick={() => loadDemo()}>
                Reload corrected demo
              </button>
              <button type="button" className="icon-button" aria-label="Dismiss notice" onClick={dismissStaleAxes}>
                ✕
              </button>
            </div>
          ) : null}
          {toast ? <div className="toast">{toast}</div> : null}
        </main>

        {!isMobile ? (
          <aside className="panel panel-right">
            <div className="panel-tabs">
              <button type="button" className="is-active">
                Edit
              </button>
            </div>
            <div className="panel-scroll">
              <Inspector />
            </div>
          </aside>
        ) : null}
      </div>

      {isMobile ? (
        <>
          {sheetOpen ? (
            <div className="sheet">
              <div className="sheet-head">
                <div className="sheet-tabs">
                  {(['parts', 'tree', 'pose', 'edit'] as Tab[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={tab === t ? 'is-active' : ''}
                      onClick={() => setTab(t)}
                    >
                      {t === 'parts' ? 'Parts' : t === 'tree' ? 'Tree' : t === 'pose' ? 'Pose' : 'Edit'}
                    </button>
                  ))}
                </div>
                <button type="button" className="icon-button" onClick={() => setSheetOpen(false)} aria-label="Close panel">
                  ✕
                </button>
              </div>
              <div className="panel-scroll">
                {tab === 'parts' ? (
                  <PartsPanel />
                ) : tab === 'tree' ? (
                  <TreePanel />
                ) : tab === 'pose' ? (
                  <PosePanel />
                ) : tab === 'brain' ? (
                  <BrainPanel />
                ) : (
                  <Inspector />
                )}
              </div>
            </div>
          ) : null}
          <nav className="bottom-nav">
            <button type="button" className={sheetOpen && tab === 'parts' ? 'is-active' : ''} onClick={() => openTab('parts')}>
              <span className="nav-icon">▦</span>Parts
            </button>
            <button type="button" className={sheetOpen && tab === 'tree' ? 'is-active' : ''} onClick={() => openTab('tree')}>
              <span className="nav-icon">⊟</span>Tree
            </button>
            <button type="button" className={sheetOpen && tab === 'pose' ? 'is-active' : ''} onClick={() => openTab('pose')}>
              <span className="nav-icon">◷</span>Pose
            </button>
            <button type="button" className={sheetOpen && tab === 'brain' ? 'is-active' : ''} onClick={() => openTab('brain')}>
              <span className="nav-icon">✦</span>Brain
            </button>
            <button type="button" className={sheetOpen && tab === 'edit' ? 'is-active' : ''} onClick={() => openTab('edit')}>
              <span className="nav-icon">✎</span>Edit
            </button>
            <button type="button" onClick={() => setProjectsOpen(true)}>
              <span className="nav-icon">⌸</span>Projects
            </button>
          </nav>
        </>
      ) : null}

      {roomMode ? <RoomOverlay /> : null}
      <ProjectsDialog open={projectsOpen} onClose={() => setProjectsOpen(false)} />
    </div>
  );
}
