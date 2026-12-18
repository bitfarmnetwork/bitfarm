import 'server-only';
import { GitHubError, getToken } from './github';
import type { GitHubViewer } from '@/lib/github-types';

/**
 * Resolves the authenticated GitHub account from GITHUB_TOKEN and derives
 * whether it appears allowed to create repositories (based on the scope
 * headers classic PATs return).
 */
export async function getViewer(): Promise<GitHubViewer> {
  const token = getToken();
  if (!token) {
    throw new GitHubError(
      'GITHUB_TOKEN is not configured on the server.',
      503,
      'Add GITHUB_TOKEN in Vercel → Project Settings → Environment Variables, then redeploy.',
    );
  }

  let res: Response;
  try {
    res = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'bitfarm-studio',
      },
      cache: 'no-store',
    });
  } catch {
    throw new GitHubError('Could not reach GitHub. Check your connection and retry.', 502);
  }

  if (res.status === 401) {
    throw new GitHubError(
      'GitHub rejected the token (401 Unauthorized).',
      401,
      'The GITHUB_TOKEN is invalid, expired, or revoked. Update it in Vercel and redeploy.',
    );
  }
  if (!res.ok) {
    throw new GitHubError(`GitHub responded with ${res.status} while checking the account.`, res.status);
  }

  const user = (await res.json()) as {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
    plan?: { name?: string } | null;
  };

  // Classic PATs advertise scopes in a header; fine-grained tokens omit it.
  const scopesHeader = res.headers.get('x-oauth-scopes');
  const scopes = scopesHeader ? scopesHeader.split(',').map((s) => s.trim()).filter(Boolean) : null;
  const canCreateRepo = scopes === null ? true : scopes.includes('repo') || scopes.includes('public_repo');

  return {
    login: user.login,
    name: user.name,
    avatar_url: user.avatar_url,
    html_url: user.html_url,
    plan: user.plan ?? null,
    canCreateRepo,
    tokenHint: `••••${token.slice(-4)}`,
  };
}
