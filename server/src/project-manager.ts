import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { nanoid } from 'nanoid';
import { getDataDir } from './config.js';
import type { ProjectConfig } from '@shared';

function getProjectsPath(): string {
  return join(getDataDir(), 'projects.json');
}

let projects: ProjectConfig[] = [];

function save(): void {
  writeFileSync(getProjectsPath(), JSON.stringify(projects, null, 2));
}

export function initProjects(): void {
  const projectsPath = getProjectsPath();
  if (existsSync(projectsPath)) {
    try {
      projects = JSON.parse(readFileSync(projectsPath, 'utf-8'));
    } catch {
      projects = [];
    }
  }
}

export function listProjects(): ProjectConfig[] {
  return [...projects].sort(
    (a, b) => new Date(b.lastUsedAt).getTime() - new Date(a.lastUsedAt).getTime(),
  );
}

export function getProject(id: string): ProjectConfig | undefined {
  return projects.find((p) => p.id === id);
}

export function addProject(opts: { name?: string; path: string; defaultCliId?: string }): ProjectConfig {
  // Check if path already exists
  const existing = projects.find((p) => p.path === opts.path);
  if (existing) return existing;

  const project: ProjectConfig = {
    id: nanoid(12),
    name: opts.name || basename(opts.path),
    path: opts.path,
    defaultCliId: opts.defaultCliId,
    lastUsedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  projects.push(project);
  save();
  return project;
}

export function updateProject(id: string, partial: Partial<ProjectConfig>): ProjectConfig | undefined {
  const idx = projects.findIndex((p) => p.id === id);
  if (idx === -1) return undefined;
  projects[idx] = { ...projects[idx], ...partial };
  save();
  return projects[idx];
}

export function touchProject(id: string): void {
  const project = projects.find((p) => p.id === id);
  if (project) {
    project.lastUsedAt = new Date().toISOString();
    save();
  }
}

export function deleteProject(id: string): boolean {
  const idx = projects.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  projects.splice(idx, 1);
  save();
  return true;
}

export function validateProjectPath(path: string): { valid: boolean; error?: string } {
  try {
    if (!existsSync(path)) return { valid: false, error: '路径不存在' };
    if (!statSync(path).isDirectory()) return { valid: false, error: '不是目录' };
    return { valid: true };
  } catch (e: any) {
    return { valid: false, error: e.message };
  }
}
