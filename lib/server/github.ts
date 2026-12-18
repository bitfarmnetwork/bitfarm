import 'server-only';

const API = 'https://api.github.com';

export class GitHubError extends Error {
  status: number;
  hint?: string;
  constructor(message: string, status: number, hint?: string) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.hint = hint;
  }
}

export function getToken(): string | null {
  const token = process.env.GITHUB_TOKEN?.trim();
  return token ? token : null;
}

export function requireToken(): string {
  const token = getToken();
  if (!token) {
    throw new GitHubError(
      'GITHUB_TOKEN is not configured on the server.',
      503,
      'Add GITHUB_TOKEN in your Vercel project → Settings → Environment Variables, then redeploy.',
    );
  }
  return token;
}

type GhFetchInit = Omit<RequestInit, 'headers'> & {
  headers?: Record<string, string>;
  /** Cache for N seconds (server-side data cache). Omit for no-store. */
  revalidate?: number;
  tags?: string[];
};

function explain403(status: number, body: unknown, path: string, token: string): GitHubError | null {
  const message = (body as { message?: string } | null)?.message ?? '';
  const lower = message.toLowerCase();
  if (status === 401) {
    return new GitHubError('GitHub rejected the token (401 Unauthorized).', 401, 'The GITHUB_TOKEN is invalid, expired, or revoked. Update it in Vercel and redeploy.');
  }
  if (status === 403) {
    if (/rate limit/i.test(message)) {
      const rate = (body as { documentation_url?: string })?.documentation_url ?? '';
      return new GitHubError('GitHub API rate limit reached. Try again in a few minutes.', 403, rate || undefined);
    }
    if (path.startsWith('/user/repos') || /repository creation/i.test(lower)) {
      return new GitHubError(
        'This token is not allowed to create repositories.',
        403,
        'Use a classic PAT with the `repo` scope (or fine-grained with Administration: write + Contents: write).',
      );
    }
    return new GitHubError(message || 'GitHub refused the request (403 Forbidden).', 403, token ? undefined : 'Check GITHUB_TOKEN scopes.');
  }
  if (status === 404) {
    return new GitHubError('Not found on GitHub (404).', 404, path.startsWith('/repos/') ? 'Either the repository does not exist or the token cannot see it (missing `repo` scope for private repos).' : undefined);
  }
  if (status === 422) {
    return new GitHubError(message || 'GitHub could not process that request (422).', 422);
  }
  if (status >= 500) {
    return new GitHubError('GitHub is having trouble right now. Please retry shortly.', status);
  }
  return null;
}

/** Low-level GitHub REST call with normalized errors. */
export async function ghFetch<T>(
  path: string,
  init: GhFetchInit = {},
  opts: { allow404?: boolean } = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'bitfarm-studio',
    ...(init.headers ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const { revalidate, tags, ...rest } = init;
  const fetchInit: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {
    ...rest,
    headers,
    cache: revalidate === undefined ? 'no-store' : undefined,
    next: revalidate !== undefined ? { revalidate, tags } : undefined,
  };

  let res: Response;
  try {
    res = await fetch(`${API}${path}`, fetchInit);
  } catch {
    throw new GitHubError('Could not reach GitHub. Check the network and try again.', 502);
  }

  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }
  if (opts.allow404 && res.status === 404) return undefined as T;

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-json error */
  }
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (remaining === '0') {
      const reset = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000;
      const when = reset ? new Date(reset).toLocaleTimeString() : 'in a few minutes';
      throw new GitHubError(`GitHub API rate limit reached. Resets at ${when}.`, 403);
    }
  }
  const explained = explain403(res.status, body, path, token ?? '');
  if (explained) throw explained;
  const msg = (body as { message?: string } | null)?.message;
  throw new GitHubError(msg ? `GitHub error: ${msg}` : `GitHub request failed (${res.status}).`, res.status);
}

export function repoTag(fullName: string): string {
  return `gh-repo:${fullName.toLowerCase()}`;
}
export function listTag(): string {
  return 'gh-repos';
}

export function encodeRepoPath(fullName: string): string {
  return fullName
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

export function encodeContentPath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
}

export async function getAuthenticatedUser() {
  return ghFetch<{
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
    plan?: { name?: string } | null;
  }>('/user', { revalidate: 60, tags: ['gh-user'] });
}
