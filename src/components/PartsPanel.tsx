import { useMemo } from 'react';
import { PART_TEMPLATES } from '../store';
import { useBuilder } from '../store';
import { buildBom } from '../lib/bom';

function Icon({ kind }: { kind: string }) {
  const stroke = 'currentColor';
  switch (kind) {
    case 'box':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <path d="M4 8l8-4 8 4v8l-8 4-8-4V8z" />
          <path d="M4 8l8 4 8-4M12 12v8" />
        </svg>
      );
    case 'cylinder':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <ellipse cx="12" cy="6" rx="6.5" ry="2.6" />
          <path d="M5.5 6v12M18.5 6v12" />
          <ellipse cx="12" cy="18" rx="6.5" ry="2.6" />
        </svg>
      );
    case 'sphere':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <circle cx="12" cy="12" r="7.5" />
          <ellipse cx="12" cy="12" rx="7.5" ry="3" />
        </svg>
      );
    case 'capsule':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <rect x="8" y="3" width="8" height="18" rx="4" />
          <path d="M8 8h8M8 16h8" />
        </svg>
      );
    case 'revolute':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v5M12 16v5M3 12h5M16 12h5" />
        </svg>
      );
    case 'continuous':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <circle cx="12" cy="12" r="4" />
          <path d="M18.5 7.5A8 8 0 1 1 6 6.6" />
          <path d="M18.5 3.5v4h-4" />
        </svg>
      );
    case 'prismatic':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <rect x="4" y="9" width="9" height="6" rx="1" />
          <path d="M15 12h6M18 9l3 3-3 3" />
        </svg>
      );
    case 'fixed':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <path d="M7 4v6M17 4v6M5 10h14v4a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5v-4z" />
        </svg>
      );
    case 'ball':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <circle cx="12" cy="12" r="5" />
          <path d="M4 7c3 2 13 2 16 0M4 17c3-2 13-2 16 0" />
        </svg>
      );
    case 'panel':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <path d="M8 5h8a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z" />
          <path d="M9 9h6v6H9z" />
        </svg>
      );
    case 'head':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <rect x="6" y="3" width="12" height="15" rx="4" />
          <path d="M8 9h8" strokeWidth="2.6" />
          <path d="M10 21v-3M14 21v-3" />
        </svg>
      );
    case 'visor':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <path d="M3 10c4-3 14-3 18 0 0 3-4 5-9 5s-9-2-9-5z" />
          <path d="M6 9.5h12" />
        </svg>
      );
    case 'foot':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <path d="M5 17h12l3-3v-2H8l-3 3z" />
          <path d="M5 20h15" />
        </svg>
      );
    case 'wheel':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="2.6" />
          <path d="M12 4v5.4M12 14.6V20M4 12h5.4M14.6 12H20" />
        </svg>
      );
    case 'sensor-mount':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <path d="M6 20h12M8 20v-4h8v4" />
          <rect x="9" y="6" width="6" height="5" rx="1" />
          <path d="M15 8h3" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.4">
          <rect x="5" y="8" width="14" height="8" rx="2" />
          <circle cx="10" cy="12" r="1.6" />
        </svg>
      );
  }
}

const GROUPS: Array<'Shapes' | 'Body presets' | 'Joints' | 'Wheels' | 'Sensor mounts'> = [
  'Shapes',
  'Body presets',
  'Joints',
  'Wheels',
  'Sensor mounts',
];

export function PartsPanel() {
  const addPart = useBuilder((s) => s.addPart);
  const selection = useBuilder((s) => s.selection);
  const project = useBuilder((s) => s.project);
  const selectedName =
    selection?.kind === 'link'
      ? project.links.find((l) => l.id === selection.id)?.name
      : undefined;
  const bom = useMemo(() => buildBom(project), [project]);

  return (
    <div className="panel-body">
      <section className="bom-block">
        <header>
          <h3>Bill of materials</h3>
          <span>${bom.total.toFixed(2)} estimated</span>
        </header>
        <p className="field-note">
          {bom.partCount} parts, {bom.jointCount} moving joints, {bom.massKg.toFixed(2)} kg. Prices are
          estimates in US dollars, not quotes. The same list exports as bom/&lt;robot&gt;_bom.csv.
        </p>
        <ul className="bom-list">
          {bom.rows.map((row) => (
            <li key={row.item}>
              <span className="bom-qty">{row.qty}&times;</span>
              <span className="bom-item">{row.item}</span>
              <span className="bom-cost">${(row.qty * row.unitCost).toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </section>
      <p className="panel-hint">
        Adds to <strong>{selectedName ?? 'the base link'}</strong>. Select a part first to attach
        to it.
      </p>
      {GROUPS.map((group) => (
        <section key={group} className="library-group">
          <h3>{group}</h3>
          <div className="library-grid">
            {PART_TEMPLATES.filter((t) => t.group === group).map((template) => (
              <button
                key={template.key}
                type="button"
                className="library-item"
                onClick={() => addPart(template.key)}
                title={template.hint}
              >
                <span className="library-icon" style={{ color: template.material }}>
                  <Icon kind={template.key} />
                </span>
                <span className="library-label">{template.label}</span>
                <span className="library-meta">
                  {template.shape} · {template.jointType}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
