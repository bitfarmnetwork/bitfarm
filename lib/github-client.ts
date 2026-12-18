import type {
  GitHubCommitFileInput,
  GitHubCommitResponse,
  GitHubCreateRepoInput,
  GitHubFileResponse,
  GitHubRepo,
  GitHubRepoDetail,
  GitHubRepoListResponse,
  GitHubUploadResponse,
  GitHubViewer,
} from './github-types';
import { fetchJson } from './utils';

async function api<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  return fetchJson<T>(path, { ...init, cache: 'no-store' });
}

export const githubApi = {
  viewer(signal?: AbortSignal) {
    return api<{ viewer: GitHubViewer }>('/api/github/user', { signal });
  },

  async listRepos(params: {
    sort?: string;
    direction?: string;
    q?: string;
    type?: string;
    perPage?: number;
    page?: number;
  } = {}): Promise<GitHubRepoListResponse> {
    const sp = new URLSearchParams();
    if (params.sort) sp.set('sort', params.sort);
    if (params.direction) sp.set('direction', params.direction);
    if (params.q) sp.set('q', params.q);
    if (params.type) sp.set('type', params.type);
    if (params.perPage) sp.set('perPage', String(params.perPage));
    if (params.page) sp.set('page', String(params.page));
    const qs = sp.toString();
    return api<GitHubRepoListResponse>(`/api/github/repos${qs ? `?${qs}` : ''}`);
  },

  repo(owner: string, name: string, branch?: string, path?: string) {
    const sp = new URLSearchParams();
    if (branch) sp.set('branch', branch);
    if (path) sp.set('path', path);
    const qs = sp.toString();
    return api<GitHubRepoDetail>(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}${qs ? `?${qs}` : ''}`);
  },

  file(owner: string, name: string, path: string, ref?: string) {
    const sp = new URLSearchParams({ path });
    if (ref) sp.set('ref', ref);
    return api<GitHubFileResponse>(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/file?${sp.toString()}`);
  },

  rawUrl(repo: GitHubRepo | { full_name: string; default_branch: string }, path: string, ref?: string): string {
    const [owner, name] = repo.full_name.split('/');
    return `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/raw?path=${encodeURIComponent(path)}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}`;
  },

  createRepo(input: GitHubCreateRepoInput) {
    return api<{ repo: GitHubRepo }>('/api/github/repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      timeoutMs: 45_000,
    });
  },

  commitFiles(
    owner: string,
    name: string,
    payload: { branch?: string; message: string; files: GitHubCommitFileInput[]; isNewRepo?: boolean },
  ) {
    return api<GitHubCommitResponse>(
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        timeoutMs: 120_000,
      },
    );
  },

  uploadZip(
    owner: string,
    name: string,
    payload: {
      branch?: string;
      message: string;
      files: { path: string; base64: string }[];
      skipped?: number;
      truncated?: boolean;
      isNewRepo?: boolean;
    },
  ) {
    return api<GitHubUploadResponse>(
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/upload`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        timeoutMs: 180_000,
      },
    );
  },
};
