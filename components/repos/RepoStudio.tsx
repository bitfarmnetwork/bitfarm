'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown, CircleAlert,
  Clock3, Code2, ExternalLink, Eye, GitFork, LockKeyhole, Plus, RefreshCw, Search, ShieldCheck,
  Sparkles, Star, Upload, X,
} from 'lucide-react';
import JSZip from 'jszip';
import { Button, EmptyState, IconButton, Modal, Spinner, useToast } from '@/components/ui/kit';
import { GithubIcon } from '@/components/ui/icons';
import { githubApi } from '@/lib/github-client';
import type { GitHubRepo, GitHubViewer } from '@/lib/github-types';
import { cn, formatBytes, formatRelativeTime, languageColor } from '@/lib/utils';

const SORTS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'pushed', label: 'Recently pushed' },
  { value: 'created', label: 'Recently created' },
  { value: 'name', label: 'Name' },
  { value: 'stars', label: 'Most stars' },
] as const;
type RepoSort = (typeof SORTS)[number]['value'];
type Visibility = 'all' | 'public' | 'private' | 'owner' | 'member';

export default function RepoStudio() {
  const toast = useToast();
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [viewer, setViewer] = useState<GitHubViewer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RepoSort>('updated');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [visibility, setVisibility] = useState<Visibility>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<GitHubRepo | null>(null);
  const [reload, setReload] = useState(0);

  const fetchRepos = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const result = await githubApi.listRepos({ sort, direction, q: query.trim(), type: visibility, perPage: 100 });
      if (signal?.aborted) return;
      setRepos(result.repos); setViewer(result.viewer);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'Could not load repositories.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [sort, direction, query, visibility]);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => void fetchRepos(ctrl.signal), query ? 250 : 0);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [fetchRepos, reload]);

  const openCreate = () => {
    if (viewer && !viewer.canCreateRepo) { toast.error('Token cannot create repositories', 'Update the GitHub token scope in Vercel to allow repository creation.'); return; }
    setCreateOpen(true);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="flex min-h-[72px] shrink-0 items-center justify-between gap-4 border-b border-line bg-panel px-5 py-3 sm:px-7">
        <div><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#24292f] text-white"><GithubIcon size={16}/></span><h1 className="font-serif text-[24px] leading-none tracking-tight text-ink">Repositories</h1></div><p className="mt-1 ml-10 text-[12px] text-muted">Your code, one calm workspace.</p></div>
        <div className="flex items-center gap-2">
          {viewer ? <a href={viewer.html_url} target="_blank" rel="noreferrer" className="hidden items-center gap-2 rounded-xl border border-line px-2.5 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-paper sm:flex"><img src={viewer.avatar_url} alt="" className="h-5 w-5 rounded-full"/>{viewer.name || viewer.login}<ExternalLink size={11}/></a> : null}
          <IconButton label="Refresh repositories" onClick={() => setReload((n) => n + 1)}><RefreshCw size={15}/></IconButton>
          <Button size="sm" variant="primary" onClick={openCreate}><Plus size={15}/> New repository</Button>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-7">
        <div className="mx-auto max-w-[1280px]">
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <StatCard icon={<GithubIcon size={16}/>} label="Repositories" value={loading && !repos.length ? '—' : String(repos.length)} accent="#292722"/>
            <StatCard icon={<LockKeyhole size={16}/>} label="Private" value={loading && !repos.length ? '—' : String(repos.filter((r) => r.private).length)} accent="#c08c45"/>
            <StatCard icon={<Star size={16}/>} label="Stars" value={loading && !repos.length ? '—' : formatCount(repos.reduce((n, r) => n + r.stargazers_count, 0))} accent="#d97757"/>
          </div>
          {!viewer && !loading && error ? <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber/30 bg-amber-soft/50 p-3.5 text-[12px] text-ink-soft"><CircleAlert size={17} className="mt-0.5 shrink-0 text-amber"/><div><p className="font-semibold text-ink">GitHub connection needs attention</p><p className="mt-0.5">The server could not read <code>GITHUB_TOKEN</code>. Verify the environment variable is set in Vercel and redeploy.</p></div></div> : null}
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-panel p-2.5">
            <label className="relative min-w-[190px] flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, description, language…" className="field h-9 w-full border-0 bg-transparent pl-9 focus:ring-0"/></label>
            <span className="hidden h-6 w-px bg-line sm:block"/>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)} className="field h-9 w-[125px] text-[12px]" aria-label="Filter visibility"><option value="all">All repos</option><option value="owner">Owned by me</option><option value="public">Public</option><option value="private">Private</option><option value="member">Collaborations</option></select>
            <select value={sort} onChange={(e) => setSort(e.target.value as RepoSort)} className="field h-9 w-[155px] text-[12px]" aria-label="Sort repositories">{SORTS.map((s) => <option key={s.value} value={s.value}>Sort: {s.label}</option>)}</select>
            <IconButton label={`Sort ${direction === 'desc' ? 'ascending' : 'descending'}`} onClick={() => setDirection((v) => v === 'desc' ? 'asc' : 'desc')}><ArrowUpDown size={15}/></IconButton>
            <span className="ml-auto hidden px-2 text-[11px] text-muted sm:block">{loading ? 'Syncing…' : `${repos.length} shown`}</span>
          </div>

          {error ? <div className="flex min-h-[38vh] items-center justify-center"><EmptyState icon={<CircleAlert size={22}/>} title="Couldn't load repositories" description={error} action={<Button size="sm" onClick={() => setReload((n) => n + 1)}><RefreshCw size={14}/> Try again</Button>}/></div> : loading && repos.length === 0 ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-44 animate-pulse rounded-2xl border border-line bg-panel p-4"><div className="h-4 w-2/3 rounded bg-paper-deep"/><div className="mt-4 h-3 w-full rounded bg-paper-deep"/><div className="mt-2 h-3 w-1/2 rounded bg-paper-deep"/></div>)}</div> : repos.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{repos.map((repo) => <RepoCard key={repo.id} repo={repo} onUpload={() => setUploadTarget(repo)}/>)}</div> : <div className="flex min-h-[40vh] items-center justify-center"><EmptyState icon={<Search size={22}/>} title="No repositories found" description={query ? 'Try a different search term or filter.' : 'Create a new GitHub repository to get started.'} action={!query ? <Button onClick={openCreate}><Plus size={15}/> Create repository</Button> : undefined}/></div>}
          <div className="mt-7 flex items-center justify-center gap-2 rounded-xl bg-paper-deep/50 px-4 py-3 text-[11px] text-muted"><ShieldCheck size={14} className="text-sage"/> GitHub token stays on the server. Repository actions happen through secure API routes.</div>
        </div>
      </main>
      <CreateRepoModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={(repo) => { setCreateOpen(false); setReload((n) => n + 1); toast.success('Repository created', repo.full_name); }}/>
      {uploadTarget ? <UploadModal repo={uploadTarget} onClose={() => setUploadTarget(null)} onUploaded={(count) => { setUploadTarget(null); toast.success('Upload committed', `${count} file${count === 1 ? '' : 's'} added to ${uploadTarget.name}.`); setReload((n) => n + 1); }}/> : null}
    </div>
  );
}

function formatCount(n: number) { return n > 999 ? `${(n / 1000).toFixed(n > 9999 ? 0 : 1).replace(/\.0$/, '')}k` : String(n); }
function StatCard({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent: string }) { return <div className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-4"><span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ color: accent, background: `${accent}14` }}>{icon}</span><span className="min-w-0"><span className="block text-[11px] font-medium text-muted">{label}</span><span className="block font-mono text-[20px] font-semibold leading-tight text-ink">{value}</span></span></div>; }

function RepoCard({ repo, onUpload }: { repo: GitHubRepo; onUpload: () => void }) {
  const hue = repo.language ? languageColor(repo.language) : '#8b8378';
  return <article className="group flex min-h-[190px] flex-col rounded-2xl border border-line bg-panel p-4 transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift">
    <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-paper-deep text-ink-soft">{repo.private ? <LockKeyhole size={16}/> : <GithubIcon size={16}/>}</span><div className="min-w-0"><Link href={`/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}`} className="block truncate text-[14px] font-semibold text-ink hover:text-accent-deep hover:underline">{repo.name}</Link><span className="block truncate text-[10.5px] text-muted">{repo.owner.login} · {repo.private ? 'Private' : 'Public'}{repo.fork ? ' · Fork' : ''}</span></div></div><a href={repo.html_url} target="_blank" rel="noreferrer" className="tool-btn h-8 w-8 shrink-0" aria-label="Open on GitHub"><ExternalLink size={14}/></a></div>
    <p className="mt-3 line-clamp-2 min-h-[36px] text-[12px] leading-relaxed text-ink-soft">{repo.description || 'No description provided.'}</p>
    {repo.topics?.length ? <div className="mt-2 flex flex-wrap gap-1">{repo.topics.slice(0, 3).map((t) => <span key={t} className="rounded-full bg-sky-soft/70 px-2 py-0.5 text-[9.5px] font-medium text-sky">{t}</span>)}</div> : null}
    <div className="mt-auto flex items-center gap-3 border-t border-line/70 pt-3 text-[10.5px] text-muted"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: hue }}/>{repo.language || '—'}</span><span className="flex items-center gap-1"><Star size={11}/>{formatCount(repo.stargazers_count)}</span><span className="flex items-center gap-1"><GitFork size={11}/>{formatCount(repo.forks_count)}</span><span className="ml-auto flex items-center gap-1"><Clock3 size={11}/>{formatRelativeTime(repo.pushed_at || repo.updated_at)}</span></div>
    <div className="mt-2 flex gap-2"><Link href={`/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}`} className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-paper-deep/70 text-[11px] font-semibold text-ink-soft transition-colors hover:bg-paper-deep"><Eye size={13}/> View repo</Link><button onClick={onUpload} className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-[11px] font-semibold text-ink-soft transition-colors hover:border-line-strong hover:bg-paper"><Upload size={13}/> Upload files</button></div>
  </article>;
}

function CreateRepoModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (repo: GitHubRepo) => void }) {
  const toast = useToast(); const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [isPrivate, setIsPrivate] = useState(true); const [initialize, setInitialize] = useState(true); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setName(''); setDescription(''); setBusy(false); } }, [open]);
  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { const { repo } = await githubApi.createRepo({ name: name.trim(), description: description.trim(), private: isPrivate, auto_init: initialize }); onCreated(repo); }
    catch (e) { toast.error('Could not create repository', e instanceof Error ? e.message : 'Check GitHub token permissions and try again.'); }
    finally { setBusy(false); }
  };
  return <Modal open={open} onClose={onClose} title="Create a repository" description="Start a new GitHub repository without leaving Studio." width="max-w-lg" footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" onClick={submit} loading={busy} disabled={!name.trim()}><Plus size={14}/> Create repository</Button></>}>
    <label className="mb-1.5 block text-[12px] font-semibold text-ink">Repository name</label><input autoFocus value={name} onChange={(e) => setName(e.target.value.replace(/\s+/g, '-'))} onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }} placeholder="my-awesome-project" maxLength={100} className="field h-10 w-full font-mono text-[13px]"/><p className="mt-1 text-[10.5px] text-muted">Letters, numbers, hyphens, underscores and dots.</p>
    <label className="mb-1.5 mt-4 block text-[12px] font-semibold text-ink">Description <span className="font-normal text-muted">optional</span></label><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={350} placeholder="What will you build?" className="field w-full resize-none text-[13px]"/>
    <div className="mt-4 grid gap-2 sm:grid-cols-2"><button onClick={() => setIsPrivate(true)} className={cn('rounded-xl border p-3 text-left', isPrivate ? 'border-accent bg-accent-soft/40' : 'border-line')}><LockKeyhole size={15} className="mb-2 text-amber"/><span className="block text-[12px] font-semibold text-ink">Private</span><span className="text-[10.5px] text-muted">Only you and collaborators</span></button><button onClick={() => setIsPrivate(false)} className={cn('rounded-xl border p-3 text-left', !isPrivate ? 'border-accent bg-accent-soft/40' : 'border-line')}><GithubIcon size={15} className="mb-2 text-ink-soft"/><span className="block text-[12px] font-semibold text-ink">Public</span><span className="text-[10.5px] text-muted">Visible to everyone</span></button></div>
    <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-line p-3"><input type="checkbox" checked={initialize} onChange={(e) => setInitialize(e.target.checked)} className="mt-0.5 accent-[#d97757]"/><span><span className="block text-[12px] font-semibold text-ink">Initialize with README</span><span className="block text-[10.5px] text-muted">Makes the repo ready for browsing and uploads.</span></span></label>
  </Modal>;
}

type UploadFile = { path: string; base64: string; size: number };
function readBase64(file: File): Promise<string> { return new Promise((resolve, reject) => { const r = new FileReader(); r.onerror = () => reject(new Error(`Could not read ${file.name}`)); r.onload = () => resolve(String(r.result).split(',')[1] || ''); r.readAsDataURL(file); }); }
function safePath(path: string) { return path.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..').join('/').replace(/^\/+/, '').slice(0, 240); }

export function UploadModal({ repo, onClose, onUploaded }: { repo: GitHubRepo; onClose: () => void; onUploaded: (count: number) => void }) {
  const toast = useToast(); const inputRef = useRef<HTMLInputElement>(null); const [files, setFiles] = useState<File[]>([]); const [message, setMessage] = useState('Upload files from Bitfarm Studio'); const [busy, setBusy] = useState(false); const [progress, setProgress] = useState(''); const [dragging, setDragging] = useState(false);
  const add = (incoming: FileList | File[]) => setFiles((prev) => { const combined = [...prev]; for (const f of Array.from(incoming)) { const p = safePath((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name); if (p && !combined.some((x) => ((x as File & { webkitRelativePath?: string }).webkitRelativePath || x.name) === ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name))) combined.push(f); } return combined.slice(0, 500); });
  const submit = async () => {
    if (!files.length) return;
    setBusy(true); let uploaded = 0;
    try {
      let prepared: UploadFile[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 5 * 1024 * 1024) { toast.info(`Skipped ${file.name}`, 'The server limit is 5 MB per file.'); continue; }
        const path = safePath((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name);
        prepared.push({ path, base64: await readBase64(file), size: file.size });
      }
      const batches: UploadFile[][] = []; let batch: UploadFile[] = []; let total = 0;
      for (const f of prepared) { if (batch.length && total + f.size > 2_800_000) { batches.push(batch); batch = []; total = 0; } batch.push(f); total += f.size; }
      if (batch.length) batches.push(batch);
      for (let bi = 0; bi < batches.length; bi++) {
        setProgress(`Committing batch ${bi + 1} of ${batches.length}…`);
        const result = await githubApi.uploadZip(repo.owner.login, repo.name, { message: batches.length > 1 ? `${message} (${bi + 1}/${batches.length})` : message, files: batches[bi].map(({ path, base64 }) => ({ path, base64 })) });
        uploaded += result.filesUploaded;
      }
      if (!uploaded) throw new Error('No files were accepted. Check file sizes and try again.');
      onUploaded(uploaded);
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'Please try again.';
      toast.error(uploaded ? 'Upload partially completed' : 'Upload did not complete', uploaded ? `${uploaded} file${uploaded === 1 ? '' : 's'} were committed before the next batch failed. ${reason}` : reason);
    }
    finally { setBusy(false); setProgress(''); }
  };
  const addZip = async (file: File) => {
    setBusy(true); setProgress('Reading archive…');
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error('Zip archive is too large (30 MB maximum).');
      const zip = await JSZip.loadAsync(file, { checkCRC32: false }); const found: File[] = [];
      for (const [path, entry] of Object.entries(zip.files)) {
        const segments = path.split('/');
        if (entry.dir || path.startsWith('__MACOSX/') || segments.some((p) => p === '.git' || p === 'node_modules')) continue;
        const safe = safePath(path); if (!safe) continue;
        const uncompressedSize = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
        if (uncompressedSize > 5 * 1024 * 1024) continue;
        if (found.reduce((sum, f) => sum + f.size, 0) + uncompressedSize > 24 * 1024 * 1024) break;
        const blob = await entry.async('blob');
        if (blob.size > 5 * 1024 * 1024) continue;
        found.push(new File([blob], safe, { type: blob.type || 'application/octet-stream' }));
        Object.defineProperty(found[found.length - 1], 'webkitRelativePath', { value: safe });
        if (found.length >= 500) break;
      }
      setFiles((prev) => [...prev, ...found].slice(0, 500));
      if (!found.length) toast.error('No uploadable files found', 'Each file must be under 5 MB and total under 24 MB.');
      else toast.success(`${found.length} files extracted`);
    } catch (e) { toast.error('Could not read zip', e instanceof Error ? e.message : 'Invalid archive.'); }
    finally { setBusy(false); setProgress(''); }
  };
  return <Modal open onClose={busy ? () => {} : onClose} title={`Upload to ${repo.name}`} description={`Files will be committed to ${repo.default_branch || 'the default branch'}.`} width="max-w-2xl" footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" onClick={() => void submit()} loading={busy} disabled={!files.length}><Upload size={14}/> Commit {files.length} file{files.length === 1 ? '' : 's'}</Button></>}>
    <div onDragEnter={(e) => { e.preventDefault(); setDragging(true); }} onDragOver={(e) => e.preventDefault()} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }} onDrop={(e) => { e.preventDefault(); setDragging(false); const dropped = Array.from(e.dataTransfer.files); const zip = dropped.find((f) => f.name.toLowerCase().endsWith('.zip')); if (zip) void addZip(zip); add(dropped.filter((f) => !f.name.toLowerCase().endsWith('.zip'))); }} className={cn('rounded-2xl border-2 border-dashed p-7 text-center transition-colors', dragging ? 'border-accent bg-accent-soft/30' : 'border-line-strong bg-paper/40')}>
      <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-panel text-accent shadow-soft"><Upload size={18}/></span><p className="text-[13px] font-semibold text-ink">Drop files or a .zip archive here</p><p className="mt-1 text-[11px] text-muted">Up to 500 files · max 5 MB each · archives up to 30 MB</p><div className="mt-3 flex justify-center gap-2"><Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>Browse files</Button><Button size="sm" variant="ghost" onClick={() => { if (inputRef.current) { inputRef.current.accept = '.zip'; inputRef.current.click(); } }}>Choose ZIP</Button></div><input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => { const selected = Array.from(e.target.files ?? []); const zip = selected.find((f) => f.name.toLowerCase().endsWith('.zip')); if (zip) void addZip(zip); else add(selected); e.currentTarget.value = ''; }}/>
    </div>
    <label className="mb-1.5 mt-4 block text-[11px] font-semibold text-ink">Commit message</label><input value={message} onChange={(e) => setMessage(e.target.value)} className="field h-9 w-full text-[12px]" maxLength={72}/>
    {busy ? <div className="mt-3 flex items-center gap-2 text-[11px] text-muted"><Spinner size={13}/>{progress || 'Preparing files…'}</div> : null}
    <div className="mt-4 max-h-44 overflow-y-auto rounded-xl border border-line">{files.length ? files.map((f, i) => <div key={`${f.name}-${i}`} className="flex items-center gap-2 border-b border-line/70 px-3 py-2 last:border-0"><Code2 size={13} className="shrink-0 text-muted"/><span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-ink-soft">{(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name}</span><span className="shrink-0 text-[10px] text-muted">{formatBytes(f.size)}</span><button className="tool-btn h-6 w-6 shrink-0" onClick={() => setFiles((prev) => prev.filter((_, j) => i !== j))} aria-label={`Remove ${f.name}`}><X size={12}/></button></div>) : <div className="px-3 py-4 text-center text-[11px] text-muted">No files selected yet.</div>}</div>
    <p className="mt-3 text-[10.5px] leading-relaxed text-muted">Uploads are sent through a server-side GitHub integration. Avoid uploading secrets, credentials, or files you do not have permission to share.</p>
  </Modal>;
}
