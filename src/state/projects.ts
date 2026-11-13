import type { ProjectData } from '../types/project';

const LEGACY_KEY = 'neonmatik-cad-v1';
const INDEX_KEY = 'neonmatik-cad-projects';
const CURRENT_KEY = 'neonmatik-cad-current';

export type ProjectMeta = {
  id: string;
  name: string;
  updatedAt: number;
};

function projectKey(id: string) {
  return `neonmatik-cad-project-${id}`;
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function readIndex(): ProjectMeta[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ProjectMeta[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(list: ProjectMeta[]) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(list));
}

export function getCurrentProjectId(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(CURRENT_KEY);
}

export function setCurrentProjectId(id: string) {
  localStorage.setItem(CURRENT_KEY, id);
}

export function loadProjectBlob(id: string): ProjectData | null {
  try {
    const raw = localStorage.getItem(projectKey(id));
    if (!raw) return null;
    return JSON.parse(raw) as ProjectData;
  } catch {
    return null;
  }
}

export function saveProjectBlob(id: string, project: ProjectData) {
  try {
    localStorage.setItem(projectKey(id), JSON.stringify(project));
  } catch {
    // Quota / private mode — keep the session alive; skip persist.
    return;
  }
  try {
    const index = readIndex();
    const name = project.name || 'Untitled';
    const updatedAt = Date.now();
    const next = index.some((item) => item.id === id)
      ? index.map((item) => (item.id === id ? { ...item, name, updatedAt } : item))
      : [{ id, name, updatedAt }, ...index];
    writeIndex(next.sort((a, b) => b.updatedAt - a.updatedAt));
    setCurrentProjectId(id);
  } catch {
    /* ignore index write failures */
  }
}

export function deleteProjectBlob(id: string) {
  localStorage.removeItem(projectKey(id));
  writeIndex(readIndex().filter((item) => item.id !== id));
  if (getCurrentProjectId() === id) localStorage.removeItem(CURRENT_KEY);
}

/** Migrate single-blob v1 into the multi-project index if needed. */
export function ensureProjectLibrary(fallback: ProjectData): { id: string; project: ProjectData } {
  const current = getCurrentProjectId();
  if (current) {
    const blob = loadProjectBlob(current);
    if (blob) return { id: current, project: blob };
  }

  const index = readIndex();
  if (index[0]) {
    const blob = loadProjectBlob(index[0].id);
    if (blob) {
      setCurrentProjectId(index[0].id);
      return { id: index[0].id, project: blob };
    }
  }

  // Legacy single project → first library entry.
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw) {
      const legacy = JSON.parse(raw) as ProjectData;
      const id = uid();
      saveProjectBlob(id, legacy);
      return { id, project: legacy };
    }
  } catch {
    /* ignore */
  }

  const id = uid();
  saveProjectBlob(id, fallback);
  return { id, project: fallback };
}

export function createProjectId() {
  return uid();
}
