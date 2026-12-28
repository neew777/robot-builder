// Surface presets. Values are picked to read clearly on a phone screen under
// the single key light in the viewport, and to survive being exported: URDF and
// MJCF only carry a colour, so the rest is presentation and the README says so.

import type { Appearance } from '../types';

export interface MaterialPreset {
  id: string;
  label: string;
  metalness: number;
  roughness: number;
  transmission: number;
  emissive: string;
  /** Suggested colour when the preset is applied, or null to keep the part's. */
  colour: string | null;
  /** One line the UI shows under the sliders. */
  note: string;
}

export const PRESETS: MaterialPreset[] = [
  { id: 'brushed', label: 'Brushed metal', metalness: 0.92, roughness: 0.34, transmission: 0, emissive: '#000000', colour: '#9aa3b2', note: 'Satin aluminium.' },
  { id: 'matte', label: 'Matte polymer', metalness: 0.04, roughness: 0.86, transmission: 0, emissive: '#000000', colour: '#5b6472', note: '3D-printed nylon.' },
  { id: 'carbon', label: 'Carbon', metalness: 0.32, roughness: 0.42, transmission: 0, emissive: '#000000', colour: '#1f2430', note: 'Dark weave, soft sheen.' },
  { id: 'glass', label: 'Glass', metalness: 0, roughness: 0.06, transmission: 0.9, emissive: '#000000', colour: '#cfe8ff', note: 'Clear, see-through.' },
  { id: 'rubber', label: 'Rubber', metalness: 0, roughness: 0.96, transmission: 0, emissive: '#000000', colour: '#2b2f36', note: 'Foot pad, tyre tread.' },
  { id: 'gloss', label: 'Painted gloss', metalness: 0.12, roughness: 0.18, transmission: 0, emissive: '#000000', colour: '#0ea5e9', note: 'Painted shell.' },
];

export function presetById(id: string | undefined): MaterialPreset | undefined {
  return PRESETS.find((p) => p.id === id);
}

export function applyPreset(appearance: Appearance | undefined, preset: MaterialPreset): Appearance {
  return {
    metalness: preset.metalness,
    roughness: preset.roughness,
    transmission: preset.transmission,
    emissive: appearance?.emissive ?? preset.emissive,
    preset: preset.id,
  };
}

export const DEFAULT_APPEARANCE: Appearance = {
  metalness: 0.25,
  roughness: 0.62,
  emissive: '#000000',
  transmission: 0,
  preset: '',
};
