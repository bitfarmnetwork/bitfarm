import { NextResponse } from 'next/server';
import { encodeContentPath, encodeRepoPath, ghFetch, GitHubError } from '@/lib/server/github';
import { badRequest, jsonError } from '@/lib/server/http';
import { sanitizeRepoPath } from '@/lib/server/files';
import type {
  GitHubCommit,
  GitHubContentEntry,
  GitHubLanguageBreakdown,
  GitHubReadme,
  GitHubRepo,
  GitHubRepoDetail,
} from '@/lib/github-types';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ owner: string; name: string }> };

export async function GET(request: Request, ctx: Ctx) {
  try {
    const { owner, name } = await ctx.params;
    if (!owner || !name) return badRequest('Owner and repository name are required.');

    const repoFull = `${decodeURIComponent(owner)}/${decodeURIComponent(name)}`;
    const encodedRepo = encodeRepoPath(repoFull);
    const url = new URL(request.url);

    const rawBranch = url.searchParams.get('branch') ?? undefined;
    const rawPath = url.searchParams.get('path') ?? '';
    const path = sanitizeRepoPath(rawPath);
    if (path === null) return badRequest('Invalid folder path.');

    const repo = await ghFetch<GitHubRepo>(`/repos/${encodedRepo}`, {
      revalidate: 30,
      tags: [`gh-repo:${repoFull.toLowerCase()}`, 'gh-repos'],
    });
    const defaultBranch = repo.default_branch || 'main';
    const branch = rawBranch && rawBranch !== defaultBranch ? rawBranch : undefined;

    const refQuery = branch ? `?ref=${encodeURIComponent(branch)}` : '';
    const treePath = path
      ? `/repos/${encodedRepo}/contents/${encodeContentPath(path)}${refQuery}`
      : `/repos/${encodedRepo}/contents${refQuery}`;

    const treePromise = ghFetch<GitHubContentEntry | GitHubContentEntry[]>(treePath, {
      revalidate: 20,
      tags: [`gh-tree:${repoFull.toLowerCase()}`, 'gh-repos'],
    }).catch((error: unknown) => {
      if (error instanceof GitHubError && error.status === 404) {
        if (!path) {
          // An empty repository returns 404 for /contents — that's fine.
          return [] as GitHubContentEntry[];
        }
      }
      throw error;
    });

    const readmePromise = path
      ? Promise.resolve(null)
      : ghFetch<GitHubReadme>(`/repos/${encodedRepo}/readme${refQuery}`, { revalidate: 60 }, { allow404: true }).catch(
          () => null,
        );

    const languagesPromise = ghFetch<Record<string, number>>(`/repos/${encodedRepo}/languages`, {
      revalidate: 120,
      tags: [`gh-repo:${repoFull.toLowerCase()}`],
    }).catch(() => ({}) as Record<string, number>);

    const commitsPromise = ghFetch<
      { sha: string; html_url: string; commit: { message: string; author?: { name?: string; date?: string } }; author?: { login?: string; avatar_url?: string } }[]
    >(`/repos/${encodedRepo}/commits?per_page=8${branch ? `&sha=${encodeURIComponent(branch)}` : ''}`, {
      revalidate: 20,
      tags: [`gh-commits:${repoFull.toLowerCase()}`],
    }).catch(() => []);

    const branchesPromise = ghFetch<{ name: string; protected?: boolean }[]>(
      `/repos/${encodedRepo}/branches?per_page=100`,
      { revalidate: 60 },
    ).catch(() => []);

    const releasePromise = ghFetch<{ tag_name: string; name: string; published_at: string; html_url: string }>(
      `/repos/${encodedRepo}/releases/latest`,
      { revalidate: 300 },
      { allow404: true },
    ).catch(() => null);

    const pullsPromise = ghFetch<unknown[]>(`/repos/${encodedRepo}/pulls?state=open&per_page=1`, {
      revalidate: 30,
    }).catch(() => null);

    const [treeRaw, readme, languagesRaw, commitsRaw, branches, release, pulls] = await Promise.all([
      treePromise,
      readmePromise,
      languagesPromise,
      commitsPromise,
      branchesPromise,
      releasePromise,
      pullsPromise,
    ]);

    const tree = (Array.isArray(treeRaw) ? [...treeRaw] : treeRaw ? [treeRaw] : []).sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

    const totalBytes = Object.values(languagesRaw).reduce((sum, n) => sum + n, 0) || 1;
    const languages: GitHubLanguageBreakdown[] = Object.entries(languagesRaw)
      .map(([language, bytes]) => ({ language, bytes, percent: Math.round((bytes / totalBytes) * 1000) / 10 }))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 8);

    const commits: GitHubCommit[] = commitsRaw.map((c) => ({
      sha: c.sha,
      html_url: c.html_url,
      message: c.commit.message,
      authorName: c.commit.author?.name ?? c.author?.login ?? 'Unknown',
      authorLogin: c.author?.login ?? null,
      authorAvatar: c.author?.avatar_url ?? null,
      date: c.commit.author?.date ?? new Date(0).toISOString(),
    }));

    const detail: GitHubRepoDetail = {
      repo,
      tree,
      path,
      readme: readme
        ? {
            name: readme.name,
            path: readme.path,
            html_url: readme.html_url,
            download_url: readme.download_url,
            content: readme.content ?? '',
            size: readme.size,
          }
        : null,
      languages,
      commits,
      branches: branches.map((b) => ({ name: b.name, protected: b.protected })),
      release: release ?? null,
      openPullRequests: pulls ? pulls.length : null,
      defaultBranch,
    };

    return NextResponse.json(detail);
  } catch (error) {
    return jsonError(error);
  }
}
