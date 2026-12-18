import { NextResponse } from 'next/server';
import { ghFetch, GitHubError } from '@/lib/server/github';
import { badRequest, jsonError, tooMany } from '@/lib/server/http';
import { clientKey, rateLimit } from '@/lib/server/rate';
import { sanitizeRepoPath } from '@/lib/server/files';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

type Ctx = { params: Promise<{ owner: string; name: string }> };

type UploadFile = { path: string; base64: string };

type UploadPayload = {
  branch?: string;
  message?: string;
  files?: UploadFile[];
  skipped?: number;
  truncated?: boolean;
};

const MAX_FILES = 500;
const MAX_TOTAL_BYTES = 24 * 1024 * 1024; // keep requests inside Vercel's body limit
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const AUTHOR = { name: 'Bitfarm Studio', email: 'studio@bitfarm.network' };

function encodeBranch(branch: string): string {
  return branch
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function isValidBranch(branch: string): boolean {
  return (
    branch.length > 0 &&
    branch.length <= 240 &&
    !/[\s~^:?*[\]\\]/.test(branch) &&
    !branch.startsWith('/') &&
    !branch.endsWith('/') &&
    !branch.includes('..') &&
    !branch.endsWith('.lock')
  );
}

async function createBlobTree(
  repoPath: string,
  files: { path: string; base64: string }[],
  baseTreeSha?: string,
): Promise<string> {
  const treeEntries: { path: string; mode: string; type: 'blob'; sha: string }[] = [];
  for (let i = 0; i < files.length; i += 8) {
    const batch = files.slice(i, i + 8);
    const results = await Promise.all(
      batch.map(async (f) => {
        const blob = await ghFetch<{ sha: string }>(`/repos/${repoPath}/git/blobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: f.base64, encoding: 'base64' }),
        });
        return { path: f.path, mode: '100644', type: 'blob' as const, sha: blob.sha };
      }),
    );
    treeEntries.push(...results);
  }
  const tree = await ghFetch<{ sha: string }>(`/repos/${repoPath}/git/trees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(baseTreeSha ? { base_tree: baseTreeSha, tree: treeEntries } : { tree: treeEntries }),
  });
  return tree.sha;
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    const limit = rateLimit(`upload:${clientKey(request)}`, 12, 60_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);

    const { owner, name } = await ctx.params;
    const repoOwner = decodeURIComponent(owner);
    const repoName = decodeURIComponent(name);
    const repoPath = `${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`;
    const repoFull = `${repoOwner}/${repoName}`;

    let body: UploadPayload;
    try {
      body = (await request.json()) as UploadPayload;
    } catch {
      return badRequest('Send a JSON body with the files to upload.');
    }

    if (!Array.isArray(body?.files) || body.files.length === 0) {
      return badRequest('No files were provided to upload.');
    }

    const message = (body.message ?? '').trim().slice(0, 72) || 'Upload files from Bitfarm Studio';

    const files: { path: string; base64: string }[] = [];
    let totalBytes = 0;
    let skipped = Math.max(0, Math.floor(Number(body.skipped ?? 0)) || 0);
    let truncated = Boolean(body.truncated);

    for (const f of body.files.slice(0, MAX_FILES)) {
      const safePath = sanitizeRepoPath(f?.path ?? '');
      if (!safePath || typeof f.base64 !== 'string' || !f.base64) {
        skipped += 1;
        continue;
      }
      const clean = f.base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      const size = Math.floor((clean.length * 3) / 4);
      if (size > MAX_FILE_BYTES || totalBytes + size > MAX_TOTAL_BYTES) {
        skipped += 1;
        if (totalBytes + size > MAX_TOTAL_BYTES) truncated = true;
        continue;
      }
      totalBytes += size;
      files.push({ path: safePath, base64: clean });
    }

    if (files.length === 0) {
      return badRequest(
        'None of the selected files could be uploaded.',
        'Each file must be under 5 MB and the batch under 24 MB. Try uploading in smaller batches.',
      );
    }

    // Resolve target branch.
    const repoInfo = await ghFetch<{ default_branch?: string }>(`/repos/${repoPath}`);
    const defaultBranch = repoInfo.default_branch || 'main';
    let branch = body.branch?.trim() || defaultBranch;
    if (!isValidBranch(branch)) return badRequest('That branch name is not valid.');
    if (branch !== defaultBranch) branch = defaultBranch;

    const branchHead = await ghFetch<{ commit: { sha: string } }>(
      `/repos/${repoPath}/branches/${encodeBranch(branch)}`,
      {},
      { allow404: true },
    ).catch(() => undefined);

    let commitSha: string;
    let commitUrl: string;

    if (branchHead?.commit?.sha) {
      const baseSha = branchHead.commit.sha;
      const { commit: baseCommit } = await ghFetch<{ commit: { tree: { sha: string } } }>(
        `/repos/${repoPath}/git/commits/${baseSha}`,
      );
      const treeSha = await createBlobTree(repoPath, files, baseCommit.tree.sha);
      const commit = await ghFetch<{ sha: string; html_url: string }>(`/repos/${repoPath}/git/commits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, tree: treeSha, parents: [baseSha], author: AUTHOR }),
      });
      commitSha = commit.sha;
      commitUrl = commit.html_url;

      await ghFetch(`/repos/${repoPath}/git/refs/heads/${encodeBranch(branch)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: commitSha, force: false }),
      });
    } else {
      // Empty repository: seed the first commit and create the branch ref.
      const treeSha = await createBlobTree(repoPath, files);
      const commit = await ghFetch<{ sha: string; html_url: string }>(`/repos/${repoPath}/git/commits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, tree: treeSha, parents: [], author: AUTHOR }),
      });
      commitSha = commit.sha;
      commitUrl = commit.html_url;

      await ghFetch(`/repos/${repoPath}/git/refs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commitSha }),
      });
    }

    return NextResponse.json({
      repo: repoFull,
      branch,
      commitSha,
      commitUrl,
      filesUploaded: files.length,
      skipped,
      truncated,
      message,
    });
  } catch (error) {
    if (error instanceof GitHubError) return jsonError(error);
    return jsonError(error);
  }
}
