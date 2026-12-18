'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ImageIcon, Menu, PanelLeftClose, PanelLeftOpen, PenLine, X } from 'lucide-react';
import { GithubIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

const NAV = [
  {
    href: '/whiteboard',
    label: 'Whiteboard',
    hint: 'Sketch & diagram',
    icon: PenLine,
    accent: '#d97757',
  },
  {
    href: '/moodboard',
    label: 'Moodboard',
    hint: 'Collect & arrange',
    icon: ImageIcon,
    accent: '#5c7a6b',
  },
  {
    href: '/repos',
    label: 'Repositories',
    hint: 'GitHub workspace',
    icon: GithubIcon,
    accent: '#4c6fa5',
  },
];

const COLLAPSE_KEY = 'bitfarm.shell.collapsed.v1';

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COLLAPSE_KEY);
      if (saved === '1') setCollapsed(true);
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const active = NAV.find((n) => pathname?.startsWith(n.href));

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-paper">
      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-12 items-center gap-2 border-b border-line bg-panel/95 px-3 backdrop-blur md:hidden">
        <button type="button" onClick={() => setMobileOpen(true)} className="tool-btn" aria-label="Open navigation">
          <Menu size={18} />
        </button>
        <Link href="/whiteboard" className="flex items-center gap-2 font-semibold tracking-tight">
          <LogoMark />
          <span className="text-[14px]">Bitfarm Studio</span>
        </Link>
        {active ? <span className="ml-auto rounded-full bg-paper-deep px-2 py-0.5 text-[11px] font-medium text-muted">{active.label}</span> : null}
      </div>

      {/* Sidebar */}
      <aside
        className={cn(
          'z-50 flex shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200 ease-out',
          collapsed ? 'w-[68px]' : 'w-[232px]',
          'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:w-[248px] max-md:transition-transform max-md:duration-200',
          mobileOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
        )}
      >
        <div className={cn('flex h-16 items-center gap-2 border-b border-line/70 px-4', collapsed && 'justify-center px-0')}>
          <Link href="/whiteboard" className="flex min-w-0 items-center gap-2.5" aria-label="Bitfarm Studio home">
            <LogoMark />
            {!collapsed ? (
              <span className="min-w-0">
                <span className="block truncate font-serif text-[19px] leading-none tracking-tight text-ink">Bitfarm Studio</span>
                <span className="mt-0.5 block text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted">sketch · collect · ship</span>
              </span>
            ) : null}
          </Link>
          <button type="button" className="tool-btn ml-auto md:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={17} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 no-scrollbar">
          {!collapsed ? <p className="mb-2 px-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">Workspaces</p> : null}
          <div className="flex flex-col gap-1">
            {NAV.map((item) => {
              const isActive = pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    'group relative flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-all duration-150',
                    isActive ? 'bg-paper-deep text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]' : 'text-ink-soft hover:bg-paper',
                    collapsed && 'justify-center px-0',
                  )}
                >
                  {isActive ? (
                    <span className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full" style={{ background: item.accent }} />
                  ) : null}
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                      isActive ? 'text-white shadow-soft' : 'bg-paper-deep text-ink-soft group-hover:text-ink',
                    )}
                    style={isActive ? { background: item.accent } : undefined}
                  >
                    <item.icon size={16} />
                  </span>
                  {!collapsed ? (
                    <span className="min-w-0">
                      <span className="block text-[13.5px] font-semibold leading-tight">{item.label}</span>
                      <span className="block text-[11px] leading-tight text-muted">{item.hint}</span>
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>

          {!collapsed ? (
            <div className="mt-6 rounded-2xl border border-line bg-gradient-to-br from-paper to-paper-deep p-3.5">
              <p className="font-serif text-[17px] leading-tight text-ink">Everything saves as you go.</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Boards and moodboards live in this browser. Push boards to a GitHub repo from the Repositories tab.
              </p>
            </div>
          ) : null}
        </nav>

        <div className={cn('border-t border-line/70 p-3', collapsed && 'flex justify-center')}>
          <button
            type="button"
            onClick={toggleCollapsed}
            className={cn(
              'hidden w-full items-center gap-2 rounded-xl px-2.5 py-2 text-[12.5px] font-medium text-muted transition-colors hover:bg-paper-deep hover:text-ink md:flex',
              collapsed && 'w-auto justify-center px-2',
            )}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {!collapsed ? 'Collapse' : null}
          </button>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation overlay"
          className="fixed inset-0 z-40 bg-[#1f1b16]/30 backdrop-blur-[1px] animate-fade-in md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <main className="min-w-0 flex-1 overflow-hidden max-md:pt-12">{children}</main>
    </div>
  );
}

function LogoMark() {
  return (
    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink text-paper shadow-soft">
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden>
        <path d="M4 15.5c1.5-.3 2.2-1 3-3l2.4-6c.7-1.7 2.7-1.7 3.4 0L15 12.8c.5 1.2 1.2 1.7 2.6 1.7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="5.4" cy="17.4" r="1.9" fill="#d97757" />
        <path d="M11.5 17.6c1.8 0 4-.2 6-1.2" stroke="#d97757" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}
