import { useState } from 'react';
import type { RobotLink, RobotProject } from '../types';
import { buildTree } from '../lib/kinematics';
import { useBuilder } from '../store';

function iconFor(link: RobotLink): string {
  if (link.category === 'wheel') return '◉';
  if (link.category === 'sensor') return '◈';
  if (link.shape === 'sphere') return '●';
  if (link.shape === 'cylinder') return '▮';
  if (link.shape === 'capsule') return '▯';
  return '▣';
}

function Row({
  link,
  jointName,
  jointType,
  depth,
  project,
  expanded,
  selectedId,
}: {
  link: RobotLink;
  jointName?: string;
  jointType?: string;
  depth: number;
  project: RobotProject;
  expanded: Record<string, boolean>;
  selectedId: string | null;
}) {
  const tree = buildTree(project);
  const children = tree.children.get(link.id) ?? [];
  const hasChildren = children.length > 0;
  const select = useBuilder((s) => s.select);
  const toggleExpanded = useBuilder((s) => s.toggleExpanded);
  const rename = useBuilder((s) => s.rename);
  const duplicateLink = useBuilder((s) => s.duplicateLink);
  const deleteLink = useBuilder((s) => s.deleteLink);
  const addPart = useBuilder((s) => s.addPart);

  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(link.name);
  const isOpen = expanded[link.id] !== false;

  return (
    <li className="tree-item">
      <div
        className={`tree-row${selectedId === link.id ? ' is-selected' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        <button
          type="button"
          className={`tree-caret${hasChildren ? '' : ' is-empty'}`}
          aria-label={isOpen ? 'Collapse' : 'Expand'}
          onClick={() => hasChildren && toggleExpanded(link.id)}
        >
          {hasChildren ? (isOpen ? '▾' : '▸') : ''}
        </button>
        <button
          type="button"
          className="tree-main"
          onClick={() => select({ id: link.id, kind: 'link' })}
        >
          <span className="tree-icon">{iconFor(link)}</span>
          {renaming ? (
            <input
              className="tree-rename"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                setRenaming(false);
                if (draft.trim() && draft !== link.name) rename(link.id, draft);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') {
                  setDraft(link.name);
                  setRenaming(false);
                }
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span className="tree-name">{link.name}</span>
          )}
          {jointType ? <span className={`tree-joint is-${jointType}`}>{jointType}</span> : null}
        </button>
        <button
          type="button"
          className="tree-more"
          aria-label={`Actions for ${link.name}`}
          onClick={() => setMenuOpen((v) => !v)}
        >
          ⋯
        </button>
      </div>
      {menuOpen ? (
        <div className="tree-menu" style={{ marginLeft: 8 + depth * 14 }}>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setDraft(link.name);
              setRenaming(true);
            }}
          >
            Rename
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              duplicateLink(link.id);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              addPart('box', link.id);
            }}
          >
            Add child part
          </button>
          <button
            type="button"
            className="is-danger"
            onClick={() => {
              setMenuOpen(false);
              deleteLink(link.id);
            }}
          >
            Delete{hasChildren ? ' with children' : ''}
          </button>
        </div>
      ) : null}
      {jointName && isOpen ? (
        <div className="tree-joint-row" style={{ paddingLeft: 8 + depth * 14 + 22 }}>
          <button
            type="button"
            className="tree-joint-link"
            onClick={() => {
              const joint = project.joints.find((j) => j.childLinkId === link.id);
              if (joint) select({ id: joint.id, kind: 'joint' });
            }}
          >
            ↳ {jointName}
          </button>
        </div>
      ) : null}
      {hasChildren && isOpen ? (
        <ul className="tree-list">
          {children.map((child) => (
            <Row
              key={child.link.id}
              link={child.link}
              jointName={child.joint.name}
              jointType={child.joint.type}
              depth={depth + 1}
              project={project}
              expanded={expanded}
              selectedId={selectedId}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function TreePanel() {
  const project = useBuilder((s) => s.project);
  const expanded = useBuilder((s) => s.expanded);
  const selection = useBuilder((s) => s.selection);
  const tree = buildTree(project);

  if (!tree.root) {
    return (
      <div className="panel-body">
        <p className="panel-hint">No parts yet. Add one from the Parts tab.</p>
      </div>
    );
  }

  return (
    <div className="panel-body">
      <p className="panel-hint">
        {project.links.length} links · {project.joints.length} joints · tap ⋯ for rename,
        duplicate, delete
      </p>
      <ul className="tree-list tree-root">
        <Row
          link={tree.root}
          depth={0}
          project={project}
          expanded={expanded}
          selectedId={selection?.kind === 'link' ? selection.id : null}
        />
      </ul>
    </div>
  );
}
