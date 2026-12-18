import 'server-only';

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  py: 'Python',
  rb: 'Ruby',
  rs: 'Rust',
  go: 'Go',
  java: 'Java',
  kt: 'Kotlin',
  kts: 'Kotlin',
  swift: 'Swift',
  c: 'C',
  h: 'C',
  cc: 'C++',
  cpp: 'C++',
  cxx: 'C++',
  hpp: 'C++',
  cs: 'C#',
  php: 'PHP',
  dart: 'Dart',
  lua: 'Lua',
  r: 'R',
  scala: 'Scala',
  ex: 'Elixir',
  exs: 'Elixir',
  erl: 'Erlang',
  hs: 'Haskell',
  clj: 'Clojure',
  sol: 'Solidity',
  zig: 'Zig',
  nim: 'Nim',
  html: 'HTML',
  htm: 'HTML',
  vue: 'Vue',
  svelte: 'Svelte',
  astro: 'Astro',
  css: 'CSS',
  scss: 'SCSS',
  sass: 'SCSS',
  less: 'Less',
  md: 'Markdown',
  mdx: 'MDX',
  json: 'JSON',
  jsonc: 'JSON',
  yml: 'YAML',
  yaml: 'YAML',
  toml: 'TOML',
  xml: 'XML',
  svg: 'SVG',
  sh: 'Shell',
  bash: 'Shell',
  zsh: 'Shell',
  fish: 'Shell',
  ps1: 'PowerShell',
  bat: 'Batch',
  sql: 'SQL',
  graphql: 'GraphQL',
  gql: 'GraphQL',
  proto: 'Protocol Buffer',
  tf: 'HCL',
  hcl: 'HCL',
  dockerfile: 'Dockerfile',
  makefile: 'Makefile',
  txt: 'Text',
  log: 'Text',
  csv: 'CSV',
  env: 'Dotenv',
  ini: 'INI',
  conf: 'Config',
  lock: 'Lockfile',
};

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg']);

const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'ico', 'pdf', 'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'wav', 'ogg', 'flac', 'm4a', 'mp4', 'mov', 'webm', 'avi', 'mkv',
  'exe', 'dll', 'so', 'dylib', 'jar', 'class', 'wasm', 'pyc', 'o', 'a', 'bin', 'dat', 'db', 'sqlite', 'sqlite3',
  'psd', 'ai', 'sketch', 'fig', 'heic', 'tif', 'tiff', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
]);

export function extOf(path: string): string {
  const base = path.split('/').pop() ?? path;
  if (!base.includes('.')) {
    const lower = base.toLowerCase();
    if (lower === 'dockerfile' || lower === 'makefile' || lower === 'license' || lower === 'procfile' || lower === 'gemfile') return lower;
    return '';
  }
  return (base.split('.').pop() ?? '').toLowerCase();
}

export function fileNameOf(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

export function detectLanguage(path: string, content?: string): string {
  const ext = extOf(path);
  const lowerName = fileNameOf(path).toLowerCase();
  if (lowerName === 'dockerfile') return 'Dockerfile';
  if (lowerName === 'makefile') return 'Makefile';
  if (lowerName === '.gitignore' || lowerName === '.dockerignore') return 'Ignore file';
  if (lowerName === '.env' || lowerName.startsWith('.env.')) return 'Dotenv';
  if (LANGUAGE_BY_EXT[ext]) return LANGUAGE_BY_EXT[ext];
  if (content) {
    if (/^#!.*\bpython/.test(content)) return 'Python';
    if (/^#!.*\bnode/.test(content)) return 'JavaScript';
    if (/^#!.*\b(bash|sh|zsh)/.test(content)) return 'Shell';
  }
  return ext ? ext.toUpperCase() : 'Text';
}

/** Maps a detected language to a highlight.js language id (best effort). */
export function hljsLanguage(lang: string): string {
  const map: Record<string, string> = {
    TypeScript: 'typescript',
    JavaScript: 'javascript',
    Python: 'python',
    Ruby: 'ruby',
    Rust: 'rust',
    Go: 'go',
    Java: 'java',
    Kotlin: 'kotlin',
    Swift: 'swift',
    C: 'c',
    'C++': 'cpp',
    'C#': 'csharp',
    PHP: 'php',
    Dart: 'dart',
    Lua: 'lua',
    HTML: 'xml',
    XML: 'xml',
    SVG: 'xml',
    Vue: 'xml',
    Svelte: 'xml',
    CSS: 'css',
    SCSS: 'scss',
    Less: 'less',
    Markdown: 'markdown',
    MDX: 'markdown',
    JSON: 'json',
    YAML: 'yaml',
    TOML: 'ini',
    Shell: 'bash',
    Bash: 'bash',
    SQL: 'sql',
    GraphQL: 'graphql',
    Dockerfile: 'dockerfile',
    Makefile: 'makefile',
    HCL: 'ini',
    'Protocol Buffer': 'protobuf',
    Diff: 'diff',
  };
  return map[lang] ?? 'plaintext';
}

export function isImagePath(path: string): boolean {
  return IMAGE_EXT.has(extOf(path));
}

export function isMarkdownPath(path: string): boolean {
  const ext = extOf(path);
  return ext === 'md' || ext === 'mdx' || ext === 'markdown' || fileNameOf(path).toLowerCase() === 'readme';
}

export function isBinaryPath(path: string): boolean {
  const ext = extOf(path);
  if (ext === 'svg') return false;
  return BINARY_EXT.has(ext);
}

export function looksBinary(buffer: Uint8Array): boolean {
  const len = Math.min(buffer.length, 8192);
  for (let i = 0; i < len; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

export function mimeForPath(path: string): string {
  const ext = extOf(path);
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * Normalizes a repository-relative path and rejects traversal / absolute paths.
 * Returns null when the path is unsafe.
 */
export function sanitizeRepoPath(input: string): string | null {
  if (typeof input !== 'string') return null;
  let path = input.replace(/\\/g, '/').trim();
  path = path.replace(/^\.\//, '').replace(/^\/+/, '');
  if (!path) return '';
  if (path.length > 900) return null;
  if (/[\0\r\n]/.test(path)) return null;
  const parts: string[] = [];
  for (const raw of path.split('/')) {
    const part = raw.trim();
    if (!part || part === '.') continue;
    if (part === '..') return null;
    if (part.length > 240) return null;
    parts.push(part);
  }
  if (!parts.length) return '';
  const joined = parts.join('/');
  if (/^[a-zA-Z]:/.test(joined)) return null;
  return joined;
}

/** Directories that should not be uploaded from a dropped folder, by default. */
export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules', '.git', '.next', '.nuxt', '.svelte-kit', 'dist', 'build', 'out', 'coverage', '.vercel',
  '__pycache__', '.venv', 'venv', '.tox', '.cache', '.parcel-cache', '.turbo', '.DS_Store', 'target',
  '.idea', '.vscode', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.gradle', '.terraform', 'vendor',
]);

export const DEFAULT_IGNORED_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '.env.local']);

export function isIgnoredPath(path: string): boolean {
  const segments = path.split('/');
  for (const seg of segments.slice(0, -1)) {
    if (DEFAULT_IGNORED_DIRS.has(seg)) return true;
  }
  const last = segments[segments.length - 1] ?? '';
  return DEFAULT_IGNORED_FILES.has(last);
}
