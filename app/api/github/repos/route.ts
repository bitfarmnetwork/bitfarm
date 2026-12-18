import { NextResponse } from 'next/server';
import { ghFetch, GitHubError } from '@/lib/server/github';
import { badRequest, jsonError, tooMany } from '@/lib/server/http';
import { clientKey, rateLimit } from '@/lib/server/rate';
import { getViewer } from '@/lib/server/viewer';
import type { GitHubCreateRepoInput, GitHubRepo, GitHubRepoListResponse } from '@/lib/github-types';

export const dynamic = 'force-dynamic';

const SORTS = new Set(['updated', 'pushed', 'created', 'full_name', 'name', 'stars']);
const AFFILIATIONS = new Set(['owner', 'collaborator', 'organization_member']);

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sort = url.searchParams.get('sort') ?? 'updated';
    const direction = url.searchParams.get('direction') ?? 'desc';
    const type = url.searchParams.get('type') ?? 'all';
    const affiliation = url.searchParams.get('affiliation') ?? 'owner,collaborator,organization_member';
    const perPage = Math.min(Math.max(Number(url.searchParams.get('perPage') ?? 100) || 100, 1), 100);
    const page = Math.max(Number(url.searchParams.get('page') ?? 1) || 1, 1);
    const q = (url.searchParams.get('q') ?? '').trim();

    if (!SORTS.has(sort)) return badRequest('Unsupported sort value.');
    if (!['asc', 'desc'].includes(direction)) return badRequest('Unsupported direction value.');
    if (!['all', 'owner', 'public', 'private', 'member'].includes(type)) return badRequest('Unsupported type value.');

    const safeAffiliation = affiliation
      .split(',')
      .map((a) => a.trim())
      .filter((a) => AFFILIATIONS.has(a))
      .join(',') || 'owner,collaborator,organization_member';

    const viewer = await getViewer().catch(() => null);

    const sp = new URLSearchParams({
      sort,
      direction,
      visibility: 'all',
      affiliation: safeAffiliation,
      per_page: String(perPage),
      page: String(page),
    });
    if (type !== 'all') sp.set('type', type);

    const repos = await ghFetch<GitHubRepo[]>(`/user/repos?${sp.toString()}`);

    let filtered = repos;
    if (q) {
      const needle = q.toLowerCase();
      filtered = repos.filter((r) => {
        return (
          r.name.toLowerCase().includes(needle) ||
          r.full_name.toLowerCase().includes(needle) ||
          (r.description ?? '').toLowerCase().includes(needle) ||
          (r.language ?? '').toLowerCase().includes(needle) ||
          (r.topics ?? []).some((t) => t.toLowerCase().includes(needle))
        );
      });
    }

    // GitHub has no "sort by stars" on /user/repos; apply locally when asked.
    if (sort === 'stars') {
      filtered = [...filtered].sort((a, b) =>
        direction === 'asc' ? a.stargazers_count - b.stargazers_count : b.stargazers_count - a.stargazers_count,
      );
    }

    const payload: GitHubRepoListResponse = {
      repos: filtered,
      viewer: viewer ?? {
        login: repos[0]?.owner.login ?? '',
        name: null,
        avatar_url: repos[0]?.owner.avatar_url ?? '',
        html_url: repos[0]?.owner.avatar_url ?? '',
        canCreateRepo: false,
        tokenHint: null,
      },
      total: filtered.length,
      rateLimit: { remaining: null, resetAt: null },
    };

    return NextResponse.json(payload);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const limit = rateLimit(`create:${clientKey(request)}`, 10, 60_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);

    let body: GitHubCreateRepoInput;
    try {
      body = (await request.json()) as GitHubCreateRepoInput;
    } catch {
      return badRequest('Send a JSON body with repository details.');
    }

    const name = (body?.name ?? '').trim();
    if (!name) return badRequest('Repository name is required.');
    if (name.length > 100) return badRequest('Repository name must be 100 characters or fewer.');
    if (name.startsWith('.') || name.endsWith('.') || name.endsWith('.git')) {
      return badRequest('Repository names cannot start or end with a dot, or end with ".git".');
    }
    if (!/^[A-Za-z0-9._-]+$/.test(name)) {
      return badRequest('Repository names may only contain letters, numbers, hyphens, underscores, and dots.');
    }
    const description = (body?.description ?? '').trim().slice(0, 350);
    const privateRepo = Boolean(body?.private);
    const autoInit = Boolean(body?.auto_init);
    const gitignore = body?.gitignore_template?.trim() || undefined;
    const license = body?.license_template?.trim() || undefined;
    const homepage = body?.homepage?.trim() || undefined;

    if (homepage && !/^https?:\/\//i.test(homepage)) {
      return badRequest('Homepage must start with http:// or https://.');
    }

    const topics = Array.isArray(body?.topics)
      ? body.topics
          .map((t) => String(t).trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, ''))
          .filter(Boolean)
          .slice(0, 20)
      : [];

    const payload: Record<string, unknown> = {
      name,
      description: description || undefined,
      private: privateRepo,
      auto_init: autoInit,
      has_issues: true,
      has_projects: false,
      has_wiki: false,
    };
    if (autoInit) {
      if (gitignore) payload.gitignore_template = gitignore;
      if (license) payload.license_template = license;
    }
    if (homepage) payload.homepage = homepage;

    let repo = await ghFetch<GitHubRepo>('/user/repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (topics.length) {
      try {
        const updated = await ghFetch<GitHubRepo>(`/repos/${repo.full_name}/topics`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Accept: 'application/vnd.github.mercy-preview+json' },
          body: JSON.stringify({ names: topics }),
        });
        repo = { ...repo, topics: updated.topics ?? topics };
      } catch (error) {
        // Repo creation succeeded; topic assignment is best-effort.
        if (!(error instanceof GitHubError)) throw error;
      }
    }

    return NextResponse.json({ repo }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
