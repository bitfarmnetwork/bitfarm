export type GitHubUser = {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  public_repos: number;
  total_private_repos?: number;
  followers: number;
  following: number;
  company?: string | null;
  location?: string | null;
  blog?: string | null;
  created_at?: string;
};

export type GitHubRepo = {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  size: number;
  default_branch: string;
  pushed_at: string;
  updated_at: string;
  created_at: string;
  topics?: string[];
  license?: { key: string; name: string; spdx_id: string | null } | null;
  visibility?: string;
  owner: { login: string; avatar_url: string };
};

export type GitHubViewer = {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  plan?: { name?: string } | null;
  /** true when the token can create repos (classic PAT with repo, or fine-grained with admin:org / repository creation). */
  canCreateRepo: boolean;
  tokenHint: string | null;
};

export type GitHubContentEntry = {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  html_url: string | null;
  download_url: string | null;
};

export type GitHubReadme = {
  name: string;
  path: string;
  html_url: string | null;
  download_url: string | null;
  content: string;
  size: number;
};

export type GitHubCommit = {
  sha: string;
  html_url: string;
  message: string;
  authorName: string;
  authorLogin: string | null;
  authorAvatar: string | null;
  date: string;
};

export type GitHubLanguageBreakdown = {
  language: string;
  bytes: number;
  percent: number;
};

export type GitHubRepoDetail = {
  repo: GitHubRepo;
  tree: GitHubContentEntry[];
  path: string;
  readme: GitHubReadme | null;
  languages: GitHubLanguageBreakdown[];
  commits: GitHubCommit[];
  branches: { name: string; protected?: boolean }[];
  release: { tag_name: string; name: string; published_at: string; html_url: string } | null;
  openPullRequests: number | null;
  defaultBranch: string;
};

export type GitHubFileResponse = {
  name: string;
  path: string;
  sha: string;
  size: number;
  language: string;
  isBinary: boolean;
  isImage: boolean;
  isMarkdown: boolean;
  truncated: boolean;
  content: string;
  /** Only set for files under 2 MB. */
  rawBase64: string | null;
  html_url: string | null;
  download_url: string | null;
};

export type GitHubRepoListResponse = {
  repos: GitHubRepo[];
  viewer: GitHubViewer;
  total: number;
  rateLimit: { remaining: number | null; resetAt: number | null };
};

export type GitHubCreateRepoInput = {
  name: string;
  description?: string;
  private?: boolean;
  auto_init?: boolean;
  gitignore_template?: string;
  license_template?: string;
  homepage?: string;
  topics?: string[];
};

export type GitHubCommitFileInput = {
  path: string;
  content: string;
  encoding?: 'utf-8' | 'base64';
};

export type GitHubCommitResponse = {
  sha: string;
  html_url: string;
  message: string;
  branch: string;
  filesChanged: number;
};

export type GitHubUploadResponse = {
  repo: string;
  branch: string;
  commitSha: string;
  commitUrl: string;
  filesUploaded: number;
  skipped: number;
  truncated: boolean;
  message: string;
};
