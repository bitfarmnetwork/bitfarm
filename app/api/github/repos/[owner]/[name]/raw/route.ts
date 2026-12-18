import { getToken } from '@/lib/server/github';
import { badRequest, jsonError } from '@/lib/server/http';
import { mimeForPath, sanitizeRepoPath } from '@/lib/server/files';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ owner: string; name: string }> };

/**
 * Streams raw file bytes (images, binaries, downloads) through the server so the
 * GitHub token never reaches the browser.
 */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const { owner, name } = await ctx.params;
    const url = new URL(request.url);
    const rawPath = url.searchParams.get('path') ?? '';
    const path = sanitizeRepoPath(rawPath);
    if (path === null || path === '') return badRequest('A valid file path is required.');
    const ref = url.searchParams.get('ref')?.trim();
    const download = url.searchParams.get('download') === '1';

    const token = getToken();
    const encoded = path
      .split('/')
      .map((p) => encodeURIComponent(p))
      .join('/');
    const repoPath = `${encodeURIComponent(decodeURIComponent(owner))}/${encodeURIComponent(decodeURIComponent(name))}`;
    const qs = ref ? `?ref=${encodeURIComponent(ref)}` : '';

    let upstream: Response | null = null;
    if (token) {
      upstream = await fetch(
        `https://api.github.com/repos/${repoPath}/contents/${encoded}${qs}`,
        {
          headers: {
            Accept: 'application/vnd.github.raw+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'bitfarm-studio',
          },
          cache: 'no-store',
        },
      );
    }

    if (!upstream || !upstream.ok) {
      // Public fallback for unauthenticated/anonymous access.
      const rawUrl = `https://raw.githubusercontent.com/${decodeURIComponent(owner)}/${decodeURIComponent(name)}/${encodeURIComponent(ref ?? 'HEAD')}/${encoded}`;
      upstream = await fetch(rawUrl, { cache: 'no-store' });
    }

    if (!upstream.ok || !upstream.body) {
      return new Response('File not found', { status: upstream.status === 404 ? 404 : 502 });
    }

    const filename = path.split('/').pop() ?? 'file';
    const headers = new Headers();
    headers.set('Content-Type', mimeForPath(path));
    headers.set('Cache-Control', 'private, max-age=30');
    headers.set(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${filename.replace(/["\\]/g, '_')}"`,
    );
    const len = upstream.headers.get('content-length');
    if (len) headers.set('Content-Length', len);

    return new Response(upstream.body, { status: 200, headers });
  } catch (error) {
    return jsonError(error);
  }
}
