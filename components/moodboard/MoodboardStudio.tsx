'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, Clipboard, ExternalLink, FileImage,
  Grid2X2, ImagePlus, Link2, ListFilter, Maximize2, MoreHorizontal, Plus, Search, Sparkles, Trash2, Upload, X,
} from 'lucide-react';
import { Button, EmptyState, IconButton, Modal, Spinner, useToast } from '@/components/ui/kit';
import { cn, formatDate, uid } from '@/lib/utils';

type MoodImage = { id: string; src: string; name: string; addedAt: number; note: string; source?: string };
type MoodBoard = { id: string; title: string; description: string; color: string; createdAt: number; updatedAt: number; images: MoodImage[] };
const STORAGE_KEY = 'bitfarm.moodboards.v1';
const COLORS = ['#d97757', '#708d78', '#7894b7', '#c6a45e', '#a27ca4', '#687d8f'];
const STARTER_BOARDS: MoodBoard[] = [
  { id: 'starter-editorial', title: 'Soft editorial', description: 'Warm light, tactile paper, quiet type.', color: COLORS[0], createdAt: Date.now(), updatedAt: Date.now(), images: [] },
  { id: 'starter-interiors', title: 'Natural interiors', description: 'Material references and calm spaces.', color: COLORS[1], createdAt: Date.now(), updatedAt: Date.now(), images: [] },
];

function parseStored(): MoodBoard[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return STARTER_BOARDS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((b) => b && typeof b.id === 'string' && Array.isArray(b.images)) : STARTER_BOARDS;
  } catch { return STARTER_BOARDS; }
}

export default function MoodboardStudio() {
  const toast = useToast();
  const [boards, setBoards] = useState<MoodBoard[]>([]);
  const [activeId, setActiveId] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newBoardOpen, setNewBoardOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [urlName, setUrlName] = useState('');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<'manual' | 'newest' | 'oldest' | 'name'>('manual');
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [deleteBoardOpen, setDeleteBoardOpen] = useState(false);
  const [view, setView] = useState<'masonry' | 'compact'>('masonry');
  const [busy, setBusy] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const active = boards.find((b) => b.id === activeId) ?? boards[0];
  const lightboxImage = active?.images.find((img) => img.id === lightboxId);

  useEffect(() => {
    const stored = parseStored();
    setBoards(stored);
    setActiveId(stored[0]?.id ?? '');
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(boards)); }
    catch { toast.error('Storage is full', 'Remove a few large images or use image links instead.'); }
  }, [boards, hydrated, toast]);

  const updateActive = useCallback((fn: (b: MoodBoard) => MoodBoard) => {
    setBoards((prev) => prev.map((b) => b.id === activeId ? { ...fn(b), updatedAt: Date.now() } : b));
  }, [activeId]);

  const optimizeImage = useCallback(async (file: File): Promise<string> => {
    if (file.size > 25 * 1024 * 1024) throw new Error('Image is larger than 25 MB.');
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that file.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('This image could not be decoded.')); image.src = dataUrl; });
    const max = 1800;
    const ratio = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
    if (ratio === 1 && file.size < 1_800_000) return dataUrl;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84);
  }, []);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    if (!active) return;
    const accepted = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!accepted.length) { toast.error('No images found', 'Choose an image file or drop images here.'); return; }
    setBusy(true);
    const additions: MoodImage[] = [];
    let failures = 0;
    for (const file of accepted.slice(0, 12)) {
      try {
        const src = await optimizeImage(file);
        additions.push({ id: uid('img-'), src, name: file.name.replace(/\.[^.]+$/, '').slice(0, 80), addedAt: Date.now(), note: '' });
      } catch { failures++; }
    }
    if (additions.length) {
      updateActive((b) => ({ ...b, images: [...additions, ...b.images] }));
      toast.success(`${additions.length} image${additions.length === 1 ? '' : 's'} added`);
    }
    if (failures) toast.error(`${failures} image${failures === 1 ? '' : 's'} could not be added`);
    if (accepted.length > 12) toast.info('Added the first 12 images', 'Add fewer at a time for the best experience.');
    setBusy(false);
    setAddOpen(false);
  }, [active, optimizeImage, toast, updateActive]);

  const addUrl = useCallback(() => {
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) { toast.error('Enter a complete image URL', 'The address should start with https:// or http://.'); return; }
    updateActive((b) => ({ ...b, images: [{ id: uid('img-'), src: trimmed, name: urlName.trim() || trimmed.split('/').pop()?.split('?')[0] || 'Image reference', addedAt: Date.now(), note: '', source: trimmed }, ...b.images] }));
    setUrl(''); setUrlName(''); setAddOpen(false); toast.success('Image link added');
  }, [url, urlName, updateActive, toast]);

  const renameActive = () => {
    const clean = renameValue.trim().slice(0, 60);
    if (!clean || !active) return;
    updateActive((b) => ({ ...b, title: clean }));
    setRenaming(false);
  };
  const deleteActive = () => {
    if (!active) return;
    const next = boards.filter((b) => b.id !== active.id);
    setBoards(next);
    setActiveId(next[0]?.id ?? '');
    setDeleteBoardOpen(false);
    toast.success('Collection deleted');
  };

  const createBoard = (title: string, description: string) => {
    const clean = title.trim() || 'Untitled collection';
    const board: MoodBoard = { id: uid('mood-'), title: clean, description: description.trim(), color: COLORS[boards.length % COLORS.length], createdAt: Date.now(), updatedAt: Date.now(), images: [] };
    setBoards((prev) => [board, ...prev]); setActiveId(board.id); setNewBoardOpen(false); toast.success('Moodboard created');
  };

  const removeImage = (id: string) => {
    updateActive((b) => ({ ...b, images: b.images.filter((img) => img.id !== id) }));
    if (lightboxId === id) setLightboxId(null);
  };
  const moveImage = (id: string, dir: -1 | 1) => {
    setSortMode('manual');
    updateActive((b) => {
    const arr = [...b.images]; const i = arr.findIndex((im) => im.id === id); const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return b;
    [arr[i], arr[j]] = [arr[j], arr[i]]; return { ...b, images: arr };
    });
  };

  const visibleImages = useMemo(() => {
    if (!active) return [];
    const q = search.trim().toLowerCase();
    let imgs = active.images.filter((im) => !q || `${im.name} ${im.note} ${im.source ?? ''}`.toLowerCase().includes(q));
    if (sortMode === 'newest') imgs = [...imgs].sort((a, b) => b.addedAt - a.addedAt);
    if (sortMode === 'oldest') imgs = [...imgs].sort((a, b) => a.addedAt - b.addedAt);
    if (sortMode === 'name') imgs = [...imgs].sort((a, b) => a.name.localeCompare(b.name));
    return imgs;
  }, [active, search, sortMode]);

  const onPaste = useCallback((e: ClipboardEvent) => {
    if (!active) return;
    const target = e.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName))) return;
    const files = Array.from(e.clipboardData?.items ?? []).map((i) => i.getAsFile()).filter((f): f is File => !!f && f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); void addFiles(files); }
  }, [active, addFiles]);
  useEffect(() => { window.addEventListener('paste', onPaste); return () => window.removeEventListener('paste', onPaste); }, [onPaste]);

  if (!hydrated) return <div className="flex h-full items-center justify-center gap-2 text-sm text-muted"><Spinner /> Loading moodboards…</div>;
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="flex min-h-[68px] shrink-0 items-center justify-between gap-4 border-b border-line bg-panel px-5 py-3 sm:px-7">
        <div><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sage-soft text-sage"><Sparkles size={16} /></span><h1 className="font-serif text-[24px] leading-none tracking-tight text-ink">Moodboard</h1></div><p className="mt-1 ml-10 text-[12px] text-muted">Collect references, shape a feeling.</p></div>
        <div className="flex items-center gap-2"><Button size="sm" variant="secondary" onClick={() => setNewBoardOpen(true)}><Plus size={15} /> New board</Button><Button size="sm" variant="primary" onClick={() => setAddOpen(true)}><ImagePlus size={15} /> Add images</Button></div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[224px] shrink-0 flex-col border-r border-line bg-panel/70 p-3 sm:flex">
          <div className="mb-2 flex items-center justify-between px-2"><span className="text-[10.5px] font-semibold uppercase tracking-[.13em] text-muted">Collections</span><button className="tool-btn h-7 w-7" onClick={() => setNewBoardOpen(true)} aria-label="New collection"><Plus size={15}/></button></div>
          <div className="flex-1 space-y-1 overflow-y-auto">
            {boards.map((b) => <button key={b.id} onClick={() => setActiveId(b.id)} className={cn('flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors', active?.id === b.id ? 'bg-paper-deep' : 'hover:bg-paper')}><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: b.color }} /><span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-ink">{b.title}</span><span className="block text-[10.5px] text-muted">{b.images.length} reference{b.images.length === 1 ? '' : 's'}</span></span></button>)}
            <button onClick={() => setNewBoardOpen(true)} className="mt-1 flex w-full items-center gap-2 rounded-xl border border-dashed border-line px-2.5 py-2 text-left text-[12px] font-medium text-muted hover:border-line-strong hover:text-ink"><Plus size={14}/> Create collection</button>
          </div>
          <div className="mt-3 rounded-xl bg-paper-deep/70 p-3 text-[11px] leading-relaxed text-muted"><span className="font-semibold text-ink-soft">Quick add</span><br/>Paste an image with <kbd className="rounded border border-line bg-panel px-1 py-0.5 font-mono text-[10px]">⌘V</kbd>, or drag files into the board.</div>
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-7" onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files); }}>
          {active ? <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0"><div className="mb-1 flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: active.color }} /><span className="text-[11px] font-semibold uppercase tracking-[.12em] text-muted">Collection</span></div>{renaming ? <input autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} onBlur={renameActive} onKeyDown={(e) => { if (e.key === 'Enter') renameActive(); if (e.key === 'Escape') setRenaming(false); }} maxLength={60} className="field h-10 w-full max-w-lg font-serif text-[26px]"/> : <button onClick={() => { setRenameValue(active.title); setRenaming(true); }} className="group/title flex items-center gap-2 text-left" title="Rename collection"><h2 className="font-serif text-[32px] leading-tight tracking-tight text-ink">{active.title}</h2><span className="text-[11px] text-muted opacity-0 group-hover/title:opacity-100">Rename</span></button>}<p className="mt-1 max-w-xl text-[13px] text-muted">{active.description || 'A visual collection in progress.'}</p></div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="ghost" className="hidden text-danger sm:inline-flex" onClick={() => setDeleteBoardOpen(true)}><Trash2 size={13}/> Delete board</Button>
                <div className="relative"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter references" className="field h-9 w-[170px] pl-8 text-[12px]" /></div>
                <select value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} className="field h-9 w-[125px] text-[12px]" aria-label="Sort images"><option value="manual">Custom order</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option></select>
                <div className="flex rounded-xl border border-line bg-panel p-0.5"><button className={cn('rounded-lg p-1.5', view === 'masonry' ? 'bg-paper-deep text-ink' : 'text-muted')} onClick={() => setView('masonry')} aria-label="Masonry view"><Grid2X2 size={15}/></button><button className={cn('rounded-lg px-2 py-1.5 text-[11px]', view === 'compact' ? 'bg-paper-deep text-ink' : 'text-muted')} onClick={() => setView('compact')}>Compact</button></div>
              </div>
            </div>
            {visibleImages.length ? <div className={cn('columns-1 gap-4 sm:columns-2 xl:columns-3 2xl:columns-4', view === 'compact' && 'sm:columns-3 xl:columns-4 2xl:columns-5')}>
              {visibleImages.map((img, index) => <article key={img.id} className="group mb-4 break-inside-avoid overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_1px_2px_rgba(31,27,22,.03)] transition-all hover:-translate-y-0.5 hover:shadow-lift">
                <div className="relative overflow-hidden bg-paper-deep/40"><img src={img.src} alt={img.name} loading={index > 5 ? 'lazy' : 'eager'} className={cn('block h-auto max-h-[520px] w-full object-cover transition-transform duration-500 group-hover:scale-[1.015]', view === 'compact' && 'max-h-[280px]')} onError={(e) => { e.currentTarget.classList.add('hidden'); const sibling = e.currentTarget.nextElementSibling; sibling?.classList.remove('hidden'); }} /><div className="hidden aspect-[4/3] items-center justify-center text-muted"><div className="text-center"><FileImage size={24} className="mx-auto mb-2 opacity-40"/><span className="text-xs">Image unavailable</span></div></div>
                  <div className="absolute inset-x-0 top-0 flex justify-end gap-1 bg-gradient-to-b from-black/25 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"><IconButton label="View image" className="h-8 w-8 border border-white/30 bg-white/90 text-ink" onClick={() => setLightboxId(img.id)}><Maximize2 size={14}/></IconButton><IconButton label="Remove image" className="h-8 w-8 border border-white/30 bg-white/90 text-danger" onClick={() => removeImage(img.id)}><Trash2 size={14}/></IconButton></div>
                </div><div className="px-3.5 py-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-[13px] font-semibold text-ink">{img.name}</h3><p className="mt-0.5 text-[10.5px] text-muted">Added {formatDate(img.addedAt)}</p></div><div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100"><button className="tool-btn h-7 w-7" aria-label="Move earlier" onClick={() => moveImage(img.id, -1)}><ArrowUp size={13}/></button><button className="tool-btn h-7 w-7" aria-label="Move later" onClick={() => moveImage(img.id, 1)}><ArrowDown size={13}/></button></div></div><input value={img.note} onChange={(e) => updateActive((b) => ({ ...b, images: b.images.map((it) => it.id === img.id ? { ...it, note: e.target.value } : it) }))} placeholder="Add a note…" className="mt-2 w-full border-0 border-b border-transparent bg-transparent py-1 text-[11.5px] text-ink-soft outline-none placeholder:text-muted/70 focus:border-line" />{img.source ? <a href={img.source} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-[10px] text-sky hover:underline"><ExternalLink size={10}/>{img.source}</a> : null}</div>
              </article>)}
            </div> : <div className="flex min-h-[48vh] items-center justify-center"><EmptyState icon={<ImagePlus size={22}/>} title={search ? 'No matches found' : 'Start collecting references'} description={search ? 'Try another search term.' : 'Add image files, paste from your clipboard, or save a URL. Drop files anywhere in this space.'} action={!search ? <Button size="sm" variant="primary" onClick={() => setAddOpen(true)}><ImagePlus size={14}/> Add your first image</Button> : undefined}/></div>}
          </> : <EmptyState icon={<Grid2X2 size={22}/>} title="Create a collection" description="Make a moodboard to start gathering your visual references." action={<Button onClick={() => setNewBoardOpen(true)}><Plus size={15}/> New moodboard</Button>}/>}
          {busy ? <div className="fixed bottom-5 right-5 flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-3 text-xs shadow-lift"><Spinner/> Processing images…</div> : null}
        </main>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add to moodboard" description="Choose images from your device, or add a direct image link." width="max-w-lg">
        <div className="grid gap-3 sm:grid-cols-2"><button onClick={() => uploadRef.current?.click()} className="flex min-h-[130px] flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-paper/60 text-center transition-colors hover:border-accent/60 hover:bg-accent-soft/30"><span className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-panel text-accent shadow-soft"><Upload size={18}/></span><span className="text-[13px] font-semibold text-ink">Upload image files</span><span className="mt-1 text-[11px] text-muted">PNG, JPG, GIF, WebP · up to 12 at once</span></button><button onClick={() => document.getElementById('moodboard-url')?.focus()} className="flex min-h-[130px] flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-paper/60 text-center transition-colors hover:border-accent/60 hover:bg-accent-soft/30"><span className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-panel text-sky shadow-soft"><Link2 size={18}/></span><span className="text-[13px] font-semibold text-ink">Add image URL</span><span className="mt-1 text-[11px] text-muted">Direct link to an image file</span></button></div>
        <div className="mt-4 rounded-xl border border-line bg-paper/50 p-3"><label className="mb-1.5 block text-[11px] font-semibold text-ink-soft">Image URL</label><div className="flex gap-2"><input id="moodboard-url" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addUrl(); }} placeholder="https://example.com/image.jpg" className="field h-9 flex-1 text-[12px]"/><Button size="sm" variant="secondary" onClick={addUrl} disabled={!url.trim()}><Plus size={14}/> Add link</Button></div><input value={urlName} onChange={(e) => setUrlName(e.target.value)} placeholder="Optional reference name" className="field mt-2 h-9 w-full text-[12px]"/></div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">Images are stored in this browser. Large uploads are resized to keep your collection manageable. Use direct image URLs for web references.</p>
        <input ref={uploadRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) void addFiles(e.target.files); e.currentTarget.value = ''; }}/>
      </Modal>

      <Modal open={deleteBoardOpen} onClose={() => setDeleteBoardOpen(false)} title="Delete this collection?" description={`“${active?.title ?? ''}” and its saved references will be removed from this browser.`} width="max-w-sm" footer={<><Button variant="ghost" onClick={() => setDeleteBoardOpen(false)}>Cancel</Button><Button variant="danger" onClick={deleteActive}><Trash2 size={14}/> Delete collection</Button></>}>This cannot be undone. If you want to keep the images, download them before deleting this collection.</Modal>
      <NewBoardModal open={newBoardOpen} onClose={() => setNewBoardOpen(false)} onCreate={createBoard}/>
      <Modal open={Boolean(lightboxImage)} onClose={() => setLightboxId(null)} title={lightboxImage?.name ?? 'Reference'} width="max-w-6xl">
        {lightboxImage ? <div className="flex max-h-[76vh] items-center justify-center bg-paper-deep/40 p-2"><img src={lightboxImage.src} alt={lightboxImage.name} className="max-h-[72vh] max-w-full object-contain"/></div> : null}
      </Modal>
    </div>
  );
}

function NewBoardModal({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (title: string, description: string) => void }) {
  const [title, setTitle] = useState(''); const [description, setDescription] = useState('');
  useEffect(() => { if (!open) { setTitle(''); setDescription(''); } }, [open]);
  return <Modal open={open} onClose={onClose} title="New collection" description="Give your visual direction a name." width="max-w-md" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => onCreate(title, description)}><Plus size={14}/> Create board</Button></>}><label className="mb-1.5 block text-[12px] font-semibold text-ink">Collection name</label><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onCreate(title, description); }} placeholder="e.g. Spring campaign" className="field h-10 w-full" maxLength={60}/><label className="mb-1.5 mt-4 block text-[12px] font-semibold text-ink">Description <span className="font-normal text-muted">optional</span></label><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What are you exploring?" className="field w-full resize-none" maxLength={160}/><div className="mt-3 flex gap-1.5">{COLORS.map((c) => <span key={c} className="h-5 w-5 rounded-full" style={{ background: c }}/>)}</div></Modal>;
}
