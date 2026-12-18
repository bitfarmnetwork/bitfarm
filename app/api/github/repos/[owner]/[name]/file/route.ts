import { NextResponse } from 'next/server';
import { encodeContentPath, encodeRepoPath, ghFetch } from '@/lib/server/github';
import { badRequest, jsonError } from '@/lib/server/http';
import { detectLanguage, extOf, fileNameOf, isBinaryPath, isImagePath, isMarkdownPath, looksBinary, sanitizeRepoPath } from '@/lib/server/files';
import type { GitHubFileResponse } from '@/lib/github-types';

export const dynamic = 'force-dynamic';

const MAX_TEXT_BYTES = 512 * 1024; // 512 KB of text returned inline
const MAX_B64_BYTES = 2 * 1024 * 1024; // 2 MB inline base64 (used for images in Markdown)

type Ctx = { params: Promise<{ owner: string; name: string }> };

function decodeBase64Utf8(b64: string): string {
  const binary = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    const { owner, name } = await ctx.params;
    const url = new URL(request.url);
    const rawPath = url.searchParams.get('path') ?? '';
    const path = sanitizeRepoPath(rawPath);
    if (path === null || path === '') return badRequest('A valid file path is required.');
    const ref = url.searchParams.get('ref')?.trim() || undefined;

    const repoFull = `${decodeURIComponent(owner)}/${decodeURIComponent(name)}`;
    const encodedRepo = encodeRepoPath(repoFull);
    const refQuery = ref ? `?ref=${encodeURIComponent(ref)}` : '';

    // Contents API gives us base64 content + sha; fall back to the blob API for big files.
    type ContentsResponse = {
      type: string;
      name: string;
      path: string;
      sha: string;
      size: number;
      content?: string;
      encoding?: string;
      html_url?: string;
      download_url?: string;
    };

    let file: ContentsResponse | null = null;
    let truncated = false;
    let contentBase64: string | null = null;

    try {
      file = await ghFetch<ContentsResponse>(`/repos/${encodedRepo}/contents/${encodeContentPath(path)}${refQuery}`);
    } catch {
      file = null;
    }

    const fileSize = file?.size ?? 0;
    const ext = extOf(path);
    const binaryByExt = isBinaryPath(path);

    if (file && file.type === 'file' && typeof file.content === 'string' && file.encoding === 'base64') {
      contentBase64 = file.content;
    }

    if (file && file.type === 'file' && !contentBase64 && file.size > 0) {
      // Large file: blob API returns up to 100 MB as base64, still capped by us below.
      const blob = await ghFetch<{ content: string; encoding: string; size: number }>(
        `/repos/${encodedRepo}/git/blobs/${file.sha}`,
      ).catch(() => null);
      if (blob?.content && blob.encoding === 'base64') contentBase64 = blob.content;
    }

    if (!file) {
      // Could be a symlink or submodule: fetch directory listing details as a fallback.
      const listing = await ghFetch<ContentsResponse[]>(`/repos/${encodedRepo}/contents/${encodeContentPath(path)}${refQuery}`);
      if (Array.isArray(listing)) {
        return badRequest('That path is a folder, not a file.');
      }
      return badRequest('File not found in this repository.', 'It may have been moved or deleted.');
    }

    if (file.type !== 'file') {
      return badRequest('Only files can be previewed.');
    }

    const cleanBase64 = contentBase64 ? contentBase64.replace(/\s/g, '') : '';
    const approxBytes = cleanBase64 ? Math.floor((cleanBase64.length * 3) / 4) : fileSize;

    let isBinary = binaryByExt;
    let content = '';
    let rawBase64: string | null = null;

    if (approxBytes <= MAX_B64_BYTES && cleanBase64) {
      rawBase64 = cleanBase64;
    }

    if (!isBinary && cleanBase64) {
      let sampleBytes: Uint8Array;
      try {
        const sampleBinary = atob(cleanBase64.slice(0, 8192));
        sampleBytes = new Uint8Array(sampleBinary.length);
        for (let i = 0; i < sampleBinary.length; i++) sampleBytes[i] = sampleBinary.charCodeAt(i);
        if (looksBinary(sampleBytes)) isBinary = true;
      } catch {
        /* ignore */
      }

      if (!isBinary) {
        if (approxBytes > MAX_TEXT_BYTES) {
          truncated = true;
          const slice = cleanBase64.slice(0, Math.floor((MAX_TEXT_BYTES * 4) / 3));
          content = decodeBase64Utf8(slice);
        } else {
          content = decodeBase64Utf8(cleanBase64);
        }
      }
    }

    const image = isImagePath(path);
    // SVG previews can be large; only inline small ones as data URLs.
    const response: GitHubFileResponse = {
      name: file.name || fileNameOf(path),
      path: file.path || path,
      sha: file.sha,
      size: file.size ?? approxBytes,
      language: detectLanguage(path, content.slice(0, 400)),
      isBinary,
      isImage: image,
      isMarkdown: isMarkdownPath(path),
      truncated,
      content,
      rawBase64: image || isBinary ? rawBase64 : null,
      html_url: file.html_url ?? null,
      download_url: file.download_url ?? null,
    };

    return NextResponse.json(response);
  } catch (error) {
    return jsonError(error);
  }
}

// Silence unused helper warning when tree-shaken in some bundlers.
void extOf;
