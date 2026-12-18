import { NextResponse } from 'next/server';
import { ghFetch, GitHubError } from '@/lib/server/github';
import { badRequest, jsonError, tooMany } from '@/lib/server/http';
import { clientKey, rateLimit } from '@/lib/server/rate';
import { sanitizeRepoPath } from '@/lib/server/files';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

type Ctx = { params: Promise<{ owner: string; name: string }> };

type CommitPayload = {
  branch?: string;
  message?: string;
  files?: { path: string; content?: string; encoding?: 'utf-8' | 'base64' }[];
};

const MAX_FILES = 100;
const AUTHOR = { name: 'Bitfarm Studio', email: 'studio@bitfarm.network' };

/** Commits one or more UTF-8/base64 text files in a single atomic commit (Git Data API). */
export async function POST(request: Request, ctx: Ctx) {
  try {
    const limit = rateLimit(`commit:${clientKey(request)}`, 20, 60_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);

    const { owner, name } = await ctx.params;
    const repoOwner = decodeURIComponent(owner);
    const repoName = decodeURIComponent(name);
    const repoPath = `${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`;

    let body: CommitPayload;
    try {
      body = (await request.json()) as CommitPayload;
    } catch {
      return badRequest('Send a JSON body with the files to commit.');
    }

    if (!Array.isArray(body?.files) || body.files.length === 0) {
      return badRequest('Provide at least one file to commit.');
    }
    if (body.files.length > MAX_FILES) {
      return badRequest(`Commit at most ${MAX_FILES} files at a time.`);
    }

    const message = (body.message ?? '').trim().slice(0, 500) || 'Update files from Bitfarm Studio';

    const files: { path: string; content: string; encoding: 'utf-8' | 'base64' }[] = [];
    for (const f of body.files) {
      const safePath = sanitizeRepoPath(f?.path ?? '');
      if (!safePath) continue;
      if (typeof f.content !== 'string') continue;
      files.push({ path: safePath, content: f.content, encoding: f.encoding === 'base64' ? 'base64' : 'utf-8' });
    }
    if (!files.length) return badRequest('None of the provided file paths were valid.');

    const repoInfo = await ghFetch<{ default_branch?: string }>(`/repos/${repoPath}`);
    const branch = body.branch?.trim() || repoInfo.default_branch || 'main';

    const branchHead = await ghFetch<{ commit: { sha: string } }>(
      `/repos/${repoPath}/branches/${branch
        .split('/')
        .map((p) => encodeURIComponent(p))
        .join('/')}`,
      {},
      { allow404: true },
    ).catch(() => undefined);

    const baseSha = branchHead?.commit?.sha;
    let baseTreeSha: string | undefined;
    if (baseSha) {
      const { commit } = await ghFetch<{ commit: { tree: { sha: string } } }>(`/repos/${repoPath}/git/commits/${baseSha}`);
      baseTreeSha = commit.tree.sha;
    }

    const treeEntries: { path: string; mode: string; type: 'blob'; sha: string }[] = [];
    for (const f of files) {
      const blob = await ghFetch<{ sha: string }>(`/repos/${repoPath}/git/blobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: f.content, encoding: f.encoding }),
      });
      treeEntries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    const tree = await ghFetch<{ sha: string }>(`/repos/${repoPath}/git/trees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseTreeSha ? { base_tree: baseTreeSha, tree: treeEntries } : { tree: treeEntries }),
    });

    const commit = await ghFetch<{ sha: string; html_url: string }>(`/repos/${repoPath}/git/commits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        tree: tree.sha,
        parents: baseSha ? [baseSha] : [],
        author: AUTHOR,
      }),
    });

    if (baseSha) {
      await ghFetch(`/repos/${repoPath}/git/refs/heads/${branch}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });
    } else {
      await ghFetch(`/repos/${repoPath}/git/refs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
      });
    }

    return NextResponse.json({
      sha: commit.sha,
      html_url: commit.html_url,
      message,
      branch,
      filesChanged: files.length,
    });
  } catch (error) {
    if (error instanceof GitHubError) return jsonError(error);
    return jsonError(error);
  }
}
