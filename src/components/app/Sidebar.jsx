import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronDown, Search, X } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import BrandLockup from '@/components/app/BrandLockup';
import SectorInboxBadge from '@/components/app/SectorInboxBadge';
import { useSectorInbox } from '@/components/app/SectorInboxProvider';
import { APP_NAVIGATION_SECTIONS, NAVIGATION_PERMISSION } from '@/config/navigationConfig';
import { visibleNavigation } from '@/lib/workspaceUX';
import {
  activeNavigationPath,
  filterNavigation,
  initialCollapsedSections,
} from '@/lib/sidebarNavigation';

function ScopedSidebar({ open, onClose }) {
  const { effectiveIsAdmin, experiencePersona, hasPermission } = useAuth();
  const { pathname } = useLocation();
  const inbox = useSectorInbox();
  const navigationId = useId();
  const sections = visibleNavigation(
    APP_NAVIGATION_SECTIONS,
    NAVIGATION_PERMISSION,
    effectiveIsAdmin,
    hasPermission,
  );
  const activePath = activeNavigationPath(sections, pathname);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => initialCollapsedSections(sections, pathname));
  const matchingSections = filterNavigation(sections, query);
  const searching = Boolean(query.trim());
  const resultCount = matchingSections.reduce((sum, section) => sum + section.items.length, 0);
  const activeSection = sections.find((section) =>
    section.items.some((item) => item.path === activePath),
  )?.label;
  useEffect(() => {
    setQuery('');
    if (activeSection) setCollapsed((previous) => ({ ...previous, [activeSection]: false }));
  }, [pathname, activeSection]);
  const arrivalSection = sections.find((section) =>
    section.items.some((item) => item.path === inbox?.autoPopupPath),
  )?.label;
  useEffect(() => {
    if (arrivalSection) setCollapsed((previous) => ({ ...previous, [arrivalSection]: false }));
  }, [arrivalSection]);
  const visitPage = () => {
    setQuery('');
    onClose();
  };
  const setAllCollapsed = (value) =>
    setCollapsed(Object.fromEntries(sections.map((section) => [section.label, value])));
  const content = (
    <>
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
        <BrandLockup compact inverse />
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar menu"
          className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="shrink-0 px-3 pb-1 pt-4">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
          />
          <input
            type="search"
            aria-label="Encontrar tela no menu"
            placeholder="Encontrar uma tela"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
              }
            }}
            className="h-10 w-full rounded-xl border border-white/10 bg-white/5 pl-9 pr-9 text-sm text-slate-100 outline-none placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Limpar busca de telas"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>
        {searching ? (
          <p role="status" className="px-2 pt-2 text-xs text-slate-400">
            {resultCount} {resultCount === 1 ? 'tela encontrada' : 'telas encontradas'}
          </p>
        ) : (
          <div className="mt-1 flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] text-slate-400">Áreas de trabalho</span>
            <button
              type="button"
              onClick={() => setAllCollapsed(true)}
              className="min-h-8 rounded-lg px-2 text-xs text-slate-300 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Recolher grupos
            </button>
          </div>
        )}
      </div>
      <nav
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2"
        aria-label="Navegação principal"
      >
        {matchingSections.map((section) => {
          const selected = section.items.some((item) => item.path === activePath);
          const isCollapsed = !searching && (collapsed[section.label] ?? !selected);
          const index = sections.findIndex((item) => item.label === section.label);
          const panelId = `${navigationId}-section-${index}`;
          return (
            <div key={section.label} className="mb-2 last:mb-0">
              <button
                type="button"
                disabled={searching}
                onClick={() =>
                  setCollapsed((previous) => ({
                    ...previous,
                    [section.label]: !(previous[section.label] ?? !selected),
                  }))
                }
                aria-expanded={!isCollapsed}
                aria-controls={panelId}
                className={`mb-1 flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary motion-safe:transition-colors ${selected ? 'bg-white/5 text-white' : 'text-slate-300 hover:bg-white/5'}`}
              >
                <span className="min-w-0">{section.label}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {selected && isCollapsed && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-primary"
                      aria-label="Contém a página atual"
                    />
                  )}
                  <span
                    className="text-[11px] font-normal text-slate-400"
                    aria-label={`${section.items.length} ${section.items.length === 1 ? 'tela' : 'telas'}`}
                  >
                    {section.items.length}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-150 ${isCollapsed ? '-rotate-90' : ''}`}
                  />
                </span>
              </button>
              <div
                id={panelId}
                hidden={isCollapsed}
                className="space-y-0.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-150"
              >
                {section.items.map(({ label, path, icon: Icon }) => {
                  const visibleLabel =
                    path === '/dashboard' && experiencePersona ? 'Meu trabalho' : label;
                  const isActive = path === activePath;
                  return (
                    <div key={path} className="flex items-center gap-1">
                      <Link
                        to={path}
                        onClick={visitPage}
                        aria-current={isActive ? 'page' : undefined}
                        className={`relative flex min-h-10 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary motion-safe:transition-colors ${isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}
                      >
                        {isActive && (
                          <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full brand-gradient" />
                        )}
                        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 break-words leading-5">{visibleLabel}</span>
                      </Link>
                      <SectorInboxBadge path={path} label={visibleLabel} />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {searching && !resultCount && (
          <div className="rounded-xl border border-white/10 p-3 text-sm text-slate-300">
            Nenhuma tela encontrada no seu perfil. Tente o nome da atividade, como compra ou
            atendimento.
          </div>
        )}
      </nav>
      <div className="shrink-0 border-t border-white/10 px-5 py-3">
        <p className="text-xs text-slate-300">ETHRA · Gestão integrada</p>
        <p className="mt-1 text-[11px] text-slate-400">Abra uma área para ver suas telas.</p>
      </div>
    </>
  );
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
        {!open && content}
      </aside>
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const trigger = document.querySelector('[aria-label="Abrir menu"]');
              if (trigger instanceof HTMLElement) trigger.focus();
            }}
            className="fixed inset-y-0 left-0 z-50 flex w-[min(300px,88vw)] flex-col bg-sidebar text-sidebar-foreground motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:slide-in-from-left motion-safe:data-[state=open]:duration-150"
          >
            <Dialog.Title className="sr-only">Menu principal</Dialog.Title>
            {content}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

export default function Sidebar(props) {
  const { scopeKey } = useActiveUnit();
  return <ScopedSidebar key={scopeKey} {...props} />;
}
