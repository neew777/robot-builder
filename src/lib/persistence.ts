import type { ProjectSummary, RobotProject } from '../types';
import { supabase, supabaseConfigured } from './supabase';

const LOCAL_INDEX = 'robotbuilder.projects.v1';

export interface ProjectRecord {
  id: string;
  name: string;
  data: RobotProject;
  updatedAt: string;
}

export interface Backend {
  kind: 'supabase' | 'local';
  list(): Promise<ProjectSummary[]>;
  load(id: string): Promise<RobotProject | null>;
  save(project: RobotProject): Promise<ProjectSummary>;
  remove(id: string): Promise<void>;
}

function readLocal(): ProjectRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_INDEX);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ProjectRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(records: ProjectRecord[]) {
  localStorage.setItem(LOCAL_INDEX, JSON.stringify(records));
}

export const localBackend: Backend = {
  kind: 'local',
  async list() {
    return readLocal()
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => ({
        id: r.id,
        name: r.name,
        updatedAt: r.updatedAt,
        linkCount: r.data.links?.length ?? 0,
      }));
  },
  async load(id) {
    const record = readLocal().find((r) => r.id === id);
    return record ? record.data : null;
  },
  async save(project) {
    const records = readLocal();
    const updatedAt = new Date().toISOString();
    const next: ProjectRecord = {
      id: project.id,
      name: project.name,
      data: { ...project, updatedAt },
      updatedAt,
    };
    const i = records.findIndex((r) => r.id === project.id);
    if (i >= 0) records[i] = next;
    else records.unshift(next);
    writeLocal(records);
    return { id: next.id, name: next.name, updatedAt, linkCount: project.links.length };
  },
  async remove(id) {
    writeLocal(readLocal().filter((r) => r.id !== id));
  },
};

/** Postgres row shape for public.projects (see supabase/schema.sql). */
interface ProjectRow {
  id: string;
  name: string;
  data: RobotProject;
  updated_at: string;
}

export const supabaseBackend: Backend = {
  kind: 'supabase',
  async list() {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('projects')
      .select('id,name,data,updated_at')
      .order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data ?? []) as ProjectRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      updatedAt: row.updated_at,
      linkCount: row.data?.links?.length ?? 0,
    }));
  },
  async load(id) {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('projects')
      .select('data')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.data as RobotProject | undefined) ?? null;
  },
  async save(project) {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) throw new Error('Sign in first to save to the cloud');
    const updatedAt = new Date().toISOString();
    const { data, error } = await supabase
      .from('projects')
      .upsert(
        {
          id: project.id,
          user_id: userData.user.id,
          name: project.name,
          data: { ...project, updatedAt },
          updated_at: updatedAt,
        },
        { onConflict: 'id' },
      )
      .select('id,name,updated_at')
      .single();
    if (error) throw new Error(error.message);
    return {
      id: (data?.id as string) ?? project.id,
      name: (data?.name as string) ?? project.name,
      updatedAt: (data?.updated_at as string) ?? updatedAt,
      linkCount: project.links.length,
    };
  },
  async remove(id) {
    if (!supabase) return;
    const { error } = await supabase.from('projects').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};

export function backend(): Backend {
  return supabaseConfigured ? supabaseBackend : localBackend;
}

export { supabaseConfigured };
