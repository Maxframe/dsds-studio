import type {
  DraftState,
  DiffResult,
  EditOp,
  FileState,
  FolderInspection,
  FolderListing,
  LinkRequest,
  LinkResult,
  PackInfo,
  ProjectInfo,
  ProjectOverview,
  VersionInfo,
  RefTarget,
  ResolvedProject,
  FileNode,
  PathChanges,
} from '@shared/types';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const q = (path: string) => `path=${encodeURIComponent(path)}`;

export const api = {
  packs: () => call<PackInfo[]>('/api/packs'),
  schema: (version: string) => call<Record<string, unknown>>(`/api/packs/${version}/schema`),
  projects: () => call<ProjectInfo[]>('/api/projects'),
  createProject: (name: string, platforms: string[] = []) =>
    call<ProjectInfo>('/api/projects', post({ name, platforms })),
  folders: (path?: string) => call<FolderListing>(`/api/fs/folders${path ? `?${q(path)}` : ''}`),
  inspectFolder: (path: string) => call<FolderInspection>(`/api/fs/inspect?${q(path)}`),
  linkProject: (req: LinkRequest) => call<LinkResult>('/api/projects/link', post(req)),
  unlinkProject: (slug: string) =>
    call<{ unlinked: boolean }>(`/api/projects/${slug}/link`, { method: 'DELETE' }),
  project: (slug: string) => call<ProjectOverview>(`/api/projects/${slug}`),
  saveSettings: (slug: string, settings: { namespace: string }) =>
    call<{ namespace: string | null; renamed: number }>(`/api/projects/${slug}/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(settings),
    }),
  targets: (slug: string) => call<RefTarget[]>(`/api/projects/${slug}/targets`),
  file: (slug: string, path: string) => call<FileState>(`/api/projects/${slug}/file?${q(path)}`),
  applyOps: (slug: string, path: string, ops: EditOp[]) =>
    call<FileState>(`/api/projects/${slug}/file/ops?${q(path)}`, post({ ops })),
  draft: (slug: string) => call<DraftState>(`/api/projects/${slug}/draft`),
  discardDraft: (slug: string) =>
    call<DraftState & { discarded: boolean }>(`/api/projects/${slug}/draft/discard`, {
      method: 'POST',
    }),
  saveVersion: (slug: string, input: { label?: string; tag?: string; stamp?: boolean }) =>
    call<DraftState>(`/api/projects/${slug}/versions`, post(input)),
  diff: (slug: string, from: string, to: string) =>
    call<DiffResult>(
      `/api/projects/${slug}/diff?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  resolved: (slug: string) => call<ResolvedProject>(`/api/projects/${slug}/resolved`),
  versions: (slug: string) => call<VersionInfo[]>(`/api/projects/${slug}/versions`),
  tagVersion: (slug: string, id: string, tag: string) =>
    call<VersionInfo[]>(`/api/projects/${slug}/versions/${id}/tag`, post({ tag })),
  nameVersion: (slug: string, id: string, label: string) =>
    call<VersionInfo[]>(`/api/projects/${slug}/versions/${id}/name`, post({ label })),
  restoreVersion: (slug: string, id: string) =>
    call<DraftState>(`/api/projects/${slug}/versions/${id}/restore`, post({})),
  deleteFile: (slug: string, path: string) =>
    call<{ trashed: string } & PathChanges>(`/api/projects/${slug}/file?${q(path)}`, {
      method: 'DELETE',
    }),
  tree: (slug: string) => call<FileNode[]>(`/api/projects/${slug}/tree`),
  createPath: (slug: string, type: 'file' | 'folder', path: string, text = '') =>
    call<{ path: string }>(`/api/projects/${slug}/tree`, post({ type, path, text })),
  movePath: (slug: string, from: string, to: string) =>
    call<{ path: string } & PathChanges>(`/api/projects/${slug}/tree/move`, post({ from, to })),
  trashPath: (slug: string, path: string) =>
    call<{ trashed: string } & PathChanges>(`/api/projects/${slug}/tree?${q(path)}`, {
      method: 'DELETE',
    }),
  fileText: (slug: string, path: string) =>
    call<{ text: string }>(`/api/projects/${slug}/text?${q(path)}`),
  saveFileText: (slug: string, path: string, text: string) =>
    call<{ text: string }>(`/api/projects/${slug}/text?${q(path)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    }),
  saveText: (slug: string, path: string, text: string) =>
    call<FileState>(`/api/projects/${slug}/file?${q(path)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    }),
};
