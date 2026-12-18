'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js/lib/common';
import {
  ArrowLeft, ArrowUpRight, BookOpen, Braces, ChevronRight, Clock3, Code2, Copy, Download, ExternalLink,
  File, FileCode2, Folder, GitBranch, GitCommitHorizontal, HardDrive, Languages,
  LockKeyhole, RefreshCw, Search, Star, Upload,
} from 'lucide-react';
import { Button, EmptyState, IconButton, Modal, Spinner, useToast } from '@/components/ui/kit';
import { GithubIcon } from '@/components/ui/icons';
import { UploadModal } from './RepoStudio';
import { githubApi } from '@/lib/github-client';
import type { GitHubFileResponse, GitHubRepoDetail, GitHubContentEntry } from '@/lib/github-types';
import { cn, formatBytes, formatDate, formatRelativeTime, languageColor } from '@/lib/utils';

export default function RepoDetail({ owner, name }: { owner: string; name: string }) {
  const toast = useToast();
  const [detail, setDetail] = useState<GitHubRepoDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [branch, setBranch] = useState('');
  const [path, setPath] = useState('');
  const [file, setFile] = useState<GitHubFileResponse | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [preview, setPreview] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const loadRepo = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const data = await githubApi.repo(owner, name, branch || undefined, path || undefined);
      if (signal?.aborted) return;
      setDetail(data);
      if (!branch) setBranch(data.defaultBranch);
    } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Could not load this repository.'); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [owner, name, branch, path, refresh]);
  useEffect(() => { const c = new AbortController(); void loadRepo(c.signal); return () => c.abort(); }, [loadRepo]);

  const loadFile = useCallback(async (entryPath: string) => {
    if (!detail) return;
    setPath(entryPath); setFileLoading(true); setFile(null);
    try { const data = await githubApi.file(owner, name, entryPath, branch || detail.defaultBranch); setFile(data); setPreview(data.isMarkdown); }
    catch (e) { toast.error('Could not open file', e instanceof Error ? e.message : 'Try another file.'); }
    finally { setFileLoading(false); }
  }, [detail, owner, name, branch, toast]);

  const backToRepo = () => { setFile(null); setPath(''); };
  const openDirectory = (entry: GitHubContentEntry) => { setFile(null); setPath(entry.path); };
  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !detail) return detail?.tree ?? [];
    return detail.tree.filter((e) => e.name.toLowerCase().includes(q) || e.path.toLowerCase().includes(q));
  }, [detail, search]);
  const crumbs = path.split('/').filter(Boolean);

  const copyContent = async () => {
    if (!file?.content) return;
    try { await navigator.clipboard.writeText(file.content); setCopied(true); setTimeout(() => setCopied(false), 1400); toast.success('Copied to clipboard'); }
    catch { toast.error('Could not copy file'); }
  };

  if (loading && !detail) return <div className="flex h-full items-center justify-center gap-2 text-sm text-muted"><Spinner/> Loading repository…</div>;
  if (error && !detail) return <div className="flex h-full items-center justify-center p-6"><EmptyState icon={<GithubIcon size={24}/>} title="Repository unavailable" description={error} action={<Button onClick={() => setRefresh((n) => n + 1)}><RefreshCw size={14}/> Try again</Button>}/></div>;
  if (!detail) return null;
  const repo = detail.repo;

  return <div className="flex h-full min-h-0 flex-col overflow-hidden">
    <header className="shrink-0 border-b border-line bg-panel px-4 py-3 sm:px-7">
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-3 flex items-center justify-between"><Link href="/repos" className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-muted hover:text-ink"><ArrowLeft size={14}/> All repositories</Link><div className="flex items-center gap-2"><Button size="sm" variant="secondary" onClick={() => setUploadOpen(true)}><Upload size={14}/> Upload files</Button><a href={repo.html_url} target="_blank" rel="noreferrer" className="tool-btn" aria-label="Open GitHub"><ExternalLink size={15}/></a></div></div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><div className="flex min-w-0 items-center gap-2"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-paper-deep text-ink"><GithubIcon size={17}/></span><h1 className="truncate text-[20px] font-semibold tracking-tight text-ink sm:text-[23px]"><span className="font-normal text-muted">{repo.owner.login} / </span>{repo.name}</h1></div><span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium text-muted">{repo.private ? 'Private' : 'Public'}</span>{repo.archived ? <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-medium text-amber">Archived</span> : null}<span className="ml-auto flex items-center gap-1.5 text-[11px] text-muted"><Star size={13}/>{repo.stargazers_count.toLocaleString()} stars</span></div>
        <p className="mt-2 max-w-3xl text-[12.5px] text-ink-soft">{repo.description || 'No description provided.'}</p>
      </div>
    </header>
    <main className="min-h-0 flex-1 overflow-y-auto bg-paper/70 p-3 sm:p-6">
      <div className="mx-auto grid max-w-[1440px] gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/60 px-3 py-2.5 sm:px-4">
            <div className="flex min-w-0 flex-wrap items-center gap-1 text-[11px]">
              <button onClick={backToRepo} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-semibold text-sky hover:bg-sky-soft/50"><HardDrive size={12}/>{repo.name}</button>
              {crumbs.map((part, i) => <span key={`${part}-${i}`} className="inline-flex min-w-0 items-center gap-1"><ChevronRight size={12} className="shrink-0 text-muted"/><button onClick={() => { const p = crumbs.slice(0, i + 1).join('/'); setPath(p); setFile(null); }} className="max-w-[140px] truncate rounded-md px-1 py-1 text-ink-soft hover:bg-paper-deep">{part}</button></span>)}
            </div>
            <div className="flex items-center gap-2"><label className="relative hidden sm:block"><Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find file" className="field h-7 w-36 pl-7 text-[10.5px]"/></label><select value={branch} onChange={(e) => { setBranch(e.target.value); setFile(null); }} className="field h-7 max-w-[130px] text-[10.5px]" aria-label="Select branch">{detail.branches.length ? detail.branches.map((b) => <option key={b.name} value={b.name}>{b.name}</option>) : <option value={detail.defaultBranch}>{detail.defaultBranch}</option>}</select></div>
          </div>
          {file ? <FileViewer file={file} loading={fileLoading} preview={preview} setPreview={setPreview} onCopy={copyContent} copied={copied} branch={branch} repo={repo}/> : fileLoading ? <div className="flex h-72 items-center justify-center gap-2 text-sm text-muted"><Spinner/> Loading file…</div> : <div>
            <div className="divide-y divide-line/70">
              {filteredTree.map((entry) => <button key={entry.path} onClick={() => entry.type === 'dir' ? openDirectory(entry) : void loadFile(entry.path)} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-paper/80"><span className={cn('text-muted', entry.type === 'dir' && 'text-sky')}>{entry.type === 'dir' ? <Folder size={15}/> : <FileCode2 size={14}/>}</span><span className="min-w-0 flex-1 truncate text-[12px] font-medium text-sky hover:underline">{entry.name}</span><span className="hidden max-w-[45%] truncate text-[10px] text-muted sm:block">{entry.type === 'dir' ? 'Directory' : formatBytes(entry.size)}</span><ChevronRight size={13} className="text-muted/60"/></button>)}
              {!filteredTree.length ? <div className="p-8 text-center text-[12px] text-muted">{search ? 'No matching files in this folder.' : 'This repository is empty.'}</div> : null}
            </div>
            {!path && detail.readme ? <div className="border-t border-line"><div className="flex items-center gap-2 border-b border-line bg-paper/50 px-4 py-2.5 text-[11px] font-semibold text-ink-soft"><BookOpen size={14}/> {detail.readme.name}</div><div className="markdown-body max-w-none p-5 sm:p-8"><ReactMarkdown remarkPlugins={[remarkGfm]}>{decodeReadme(detail.readme.content)}</ReactMarkdown></div></div> : null}
          </div>}
        </section>
        <aside className="space-y-4">
          <section className="rounded-2xl border border-line bg-panel p-4"><h2 className="mb-3 text-[12px] font-semibold text-ink">About</h2><p className="text-[11.5px] leading-relaxed text-ink-soft">{repo.description || 'No description provided.'}</p><div className="mt-3 flex flex-wrap gap-1.5">{repo.topics?.map((t) => <span key={t} className="rounded-full bg-sky-soft px-2 py-0.5 text-[10px] font-medium text-sky">{t}</span>)}</div><div className="mt-4 grid grid-cols-2 gap-y-2 border-t border-line pt-3 text-[10.5px]"><span className="text-muted">Default branch</span><span className="flex items-center gap-1 text-ink-soft"><GitBranch size={11}/>{detail.defaultBranch}</span><span className="text-muted">Created</span><span className="text-ink-soft">{formatDate(repo.created_at)}</span><span className="text-muted">Updated</span><span className="text-ink-soft">{formatRelativeTime(repo.pushed_at || repo.updated_at)}</span><span className="text-muted">Size</span><span className="text-ink-soft">{formatBytes(repo.size * 1024)}</span></div></section>
          <section className="rounded-2xl border border-line bg-panel p-4"><h2 className="mb-3 flex items-center gap-2 text-[12px] font-semibold text-ink"><Languages size={14} className="text-muted"/> Languages</h2>{detail.languages.length ? <><div className="mb-3 flex h-2 overflow-hidden rounded-full bg-paper-deep">{detail.languages.map((l) => <span key={l.language} title={`${l.language} ${l.percent}%`} style={{ width: `${l.percent}%`, backgroundColor: languageColor(l.language) }}/>)}</div><div className="grid grid-cols-2 gap-x-2 gap-y-2">{detail.languages.slice(0, 6).map((l) => <div key={l.language} className="flex min-w-0 items-center gap-1.5 text-[10.5px]"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: languageColor(l.language) }}/><span className="truncate text-ink-soft">{l.language}</span><span className="ml-auto text-muted">{l.percent}%</span></div>)}</div></> : <p className="text-[11px] text-muted">No language data available.</p>}</section>
          <section className="rounded-2xl border border-line bg-panel p-4"><h2 className="mb-3 flex items-center gap-2 text-[12px] font-semibold text-ink"><GitCommitHorizontal size={14} className="text-muted"/> Recent commits</h2>{detail.commits.length ? <div className="space-y-3">{detail.commits.slice(0, 5).map((c) => <a key={c.sha} href={c.html_url} target="_blank" rel="noreferrer" className="flex gap-2"><span className="mt-0.5 h-6 w-6 shrink-0 overflow-hidden rounded-full bg-paper-deep">{c.authorAvatar ? <img src={c.authorAvatar} alt="" className="h-full w-full"/> : <span className="flex h-full items-center justify-center"><GithubIcon size={12}/></span>}</span><span className="min-w-0"><span className="line-clamp-2 block text-[10.5px] font-medium leading-snug text-ink-soft hover:text-sky">{c.message.split('\n')[0]}</span><span className="mt-0.5 block text-[9.5px] text-muted">{c.authorName} · {formatRelativeTime(c.date)}</span></span></a>)}</div> : <p className="text-[11px] text-muted">No commits yet.</p>}</section>
        </aside>
      </div>
    </main>
    {uploadOpen ? <UploadModal repo={repo} onClose={() => setUploadOpen(false)} onUploaded={(n) => { setUploadOpen(false); toast.success('Upload committed', `${n} file${n === 1 ? '' : 's'} uploaded.`); setRefresh((v) => v + 1); }}/> : null}
  </div>;
}

function decodeReadme(content: string) { try { return decodeURIComponent(escape(atob(content.replace(/\s/g, '')))); } catch { try { return atob(content); } catch { return content; } } }

function FileViewer({ file, preview, setPreview, onCopy, copied, branch, repo }: { file: GitHubFileResponse; loading: boolean; preview: boolean; setPreview: (v: boolean) => void; onCopy: () => void; copied: boolean; branch: string; repo: { full_name: string; default_branch: string } }) {
  const [highlighted, setHighlighted] = useState('');
  useEffect(() => {
    if (file.content && !file.isBinary) {
      try { const lang = file.language.toLowerCase(); const result = hljs.getLanguage(lang) ? hljs.highlight(file.content, { language: lang }).value : hljs.highlightAuto(file.content).value; setHighlighted(result); }
      catch { setHighlighted(escapeHtml(file.content)); }
    }
  }, [file]);
  if (file.isImage) return <div className="p-8 text-center"><img src={githubApi.rawUrl(repo, file.path, branch)} alt={file.name} className="mx-auto max-h-[70vh] max-w-full object-contain"/><p className="mt-3 text-[11px] text-muted">{file.name} · {formatBytes(file.size)}</p></div>;
  return <div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2"><div className="flex items-center gap-2 text-[10.5px] text-muted"><FileCode2 size={13}/>{file.language} · {formatBytes(file.size)}{file.truncated ? ' · truncated' : ''}</div><div className="flex items-center gap-1">{file.isMarkdown ? <div className="mr-1 flex rounded-lg border border-line bg-paper p-0.5"><button className={cn('rounded-md px-2 py-1 text-[10px]', preview ? 'bg-panel font-semibold text-ink shadow-sm' : 'text-muted')} onClick={() => setPreview(true)}>Preview</button><button className={cn('rounded-md px-2 py-1 text-[10px]', !preview ? 'bg-panel font-semibold text-ink shadow-sm' : 'text-muted')} onClick={() => setPreview(false)}>Source</button></div> : null}<IconButton label={copied ? 'Copied' : 'Copy file'} className="h-7 w-7" onClick={onCopy}><Copy size={13}/></IconButton><a href={githubApi.rawUrl(repo, file.path, branch)} download={file.name} className="tool-btn h-7 w-7" aria-label="Download file"><Download size={13}/></a></div></div>
    {file.isBinary ? <div className="p-10 text-center text-[12px] text-muted"><File size={22} className="mx-auto mb-2 opacity-50"/>Binary file cannot be previewed.</div> : preview && file.isMarkdown ? <div className="markdown-body max-w-none p-5 sm:p-8"><ReactMarkdown remarkPlugins={[remarkGfm]}>{file.content}</ReactMarkdown></div> : <div className="max-h-[72vh] overflow-auto bg-[#fbfaf7] p-4"><pre className="m-0 min-w-max text-[11.5px] leading-[1.65]"><code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted || escapeHtml(file.content) }}/></pre></div>}
  </div>;
}
function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c); }
