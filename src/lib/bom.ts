// Bill of materials.
//
// Built from the parts actually in the model: one actuator per moving joint,
// sized by the torque that joint has to hold, one entry per link, plus a horn,
// bolts and a bearing per actuator. Prices are estimates in US dollars, and say
// so wherever they appear.

import type { RobotProject } from '../types';
import { checkJoints, type JointLoad } from './structural';

export interface BomRow {
  item: string;
  category: 'actuator' | 'structure' | 'fastener' | 'electronics' | 'power';
  qty: number;
  unit: string;
  unitCost: number;
  note: string;
}

export interface Bom {
  rows: BomRow[];
  total: number;
  currency: 'USD';
  jointCount: number;
  partCount: number;
  massKg: number;
}

const ACTUATOR_COST: Record<string, number> = {
  '0.2': 9, '0.5': 14, '1': 22, '2': 34, '4': 52, '8': 78, '15': 120, '30': 210, '60': 380,
};

function actuatorFor(load: JointLoad): { size: string; cost: number } {
  const need = load.torque * 1.5;
  const classes = [0.2, 0.5, 1, 2, 4, 8, 15, 30, 60];
  const pick = classes.find((c) => c >= need) ?? 60;
  return { size: `${pick} N·m class servo`, cost: ACTUATOR_COST[String(pick)] ?? 380 };
}

export function buildBom(project: RobotProject): Bom {
  const loads = checkJoints(project);
  const byJoint = new Map(loads.map((l) => [l.jointId, l]));
  const rows: BomRow[] = [];

  const bySize = new Map<string, { qty: number; cost: number }>();
  for (const joint of project.joints) {
    if (joint.type === 'fixed') continue;
    const load = byJoint.get(joint.id);
    const size = load ? actuatorFor(load) : { size: 'unrated servo', cost: 0 };
    const entry = bySize.get(size.size) ?? { qty: 0, cost: size.cost };
    entry.qty += 1;
    bySize.set(size.size, entry);
  }
  for (const [size, entry] of bySize) {
    rows.push({
      item: `Servo, ${size}`,
      category: 'actuator',
      qty: entry.qty,
      unit: 'each',
      unitCost: entry.cost,
      note: 'Sized from the torque each joint holds, with 50% headroom. Estimate.',
    });
  }

  const printed = project.links.filter((l) => !l.custom || l.custom.source !== 'imported');
  const bought = project.links.filter((l) => l.custom?.source === 'imported');
  if (printed.length) {
    rows.push({ item: 'Printed links', category: 'structure', qty: printed.length, unit: 'part', unitCost: 1.5, note: 'About 1.5 dollars of filament each at this size. Estimate.' });
  }
  if (bought.length) {
    rows.push({ item: 'Imported parts', category: 'structure', qty: bought.length, unit: 'part', unitCost: 6, note: 'Bought rather than printed; placeholder until a supplier is chosen.' });
  }

  const jointCount = project.joints.filter((j) => j.type !== 'fixed').length;
  if (jointCount) {
    rows.push({ item: 'Servo horn and screw set', category: 'fastener', qty: jointCount, unit: 'set', unitCost: 0.8, note: 'One per actuator.' });
    rows.push({ item: 'M3 bolt and nut', category: 'fastener', qty: jointCount * 4, unit: 'each', unitCost: 0.06, note: 'Four per joint for the brackets.' });
    rows.push({ item: 'Flanged bearing', category: 'fastener', qty: jointCount, unit: 'each', unitCost: 0.9, note: 'Takes the side load off each hinge.' });
  }

  const massKg = Math.round(project.links.reduce((sum, l) => sum + l.mass, 0) * 1000) / 1000;
  rows.push({ item: 'Battery, 3S 2200 mAh', category: 'power', qty: 1, unit: 'pack', unitCost: 26, note: `Sized by guess for a ${massKg.toFixed(1)} kg robot; check the draw once motors are chosen.` });
  rows.push({ item: 'Controller and wiring', category: 'electronics', qty: 1, unit: 'set', unitCost: 45, note: 'Board, driver, harness. Estimate.' });

  const total = Math.round(rows.reduce((sum, r) => sum + r.qty * r.unitCost, 0) * 100) / 100;
  return { rows, total, currency: 'USD', jointCount, partCount: project.links.length, massKg };
}

export function bomCsv(bom: Bom, robotName: string): string {
  const lines = [
    'item,category,quantity,unit,unit_cost_usd,line_total_usd,note',
    ...bom.rows.map((r) =>
      [
        `"${r.item.replace(/"/g, '""')}"`,
        r.category,
        r.qty,
        r.unit,
        r.unitCost.toFixed(2),
        (r.qty * r.unitCost).toFixed(2),
        `"${r.note.replace(/"/g, '""')}"`,
      ].join(','),
    ),
    `"TOTAL","","","","","${bom.total.toFixed(2)}","Prices are estimates in US dollars for ${robotName}"`,
  ];
  return lines.join('\n') + '\n';
}
