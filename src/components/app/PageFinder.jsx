import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command as CommandPrimitive } from 'cmdk';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Boxes,
  ClipboardList,
  FileSignature,
  HeartPulse,
  Search,
  ShoppingCart,
  Ticket,
  WalletCards,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import {
  APP_NAVIGATION_SECTIONS,
  NAVIGATION_PERMISSION,
  ADMIN_NAVIGATION_LINKS,
} from '@/config/navigationConfig';
import { visibleNavigation } from '@/lib/workspaceUX';
import { cn } from '@/lib/utils';

const QUICK_ACTIONS = [
  {
    label: 'Nova solicitação de compra',
    description: 'Abrir um Protocolo de Compra',
    path: '/protocolos/novo?type=purchase',
    permission: 'process.create',
    icon: ShoppingCart,
    shortcut: 'C',
  },
  {
    label: 'Nova contratação',
    description: 'Abrir um Protocolo de Contratação',
    path: '/protocolos/novo?type=contracting',
    permission: 'process.create',
    icon: FileSignature,
    shortcut: 'T',
  },
  {
    label: 'Abrir Prontuário Eletrônico',
    description: 'Localizar paciente ou continuar atendimento',
    path: '/prontuario',
    permission: 'screen.clinical',
    icon: HeartPulse,
    shortcut: 'P',
  },
  {
    anyPermissions: ['inventory.view', 'inventory.manage', 'inventory.approve'],
    label: 'Abrir Recebimentos',
    description: 'Compras aguardando entrega, NF e ateste',
    path: '/almoxarifado?tab=receipts',
    permission: 'screen.inventory',
    icon: Boxes,
    shortcut: 'R',
  },
  {
    anyPermissions: [
      'inventory.request',
      'inventory.manage',
      'inventory.approve',
      'inventory.view',
    ],
    label: 'Abrir Requisições',
    description: 'Consumo interno, separação e atendimento parcial',
    path: '/almoxarifado?tab=requests',
    permission: 'screen.inventory',
    icon: ClipboardList,
    shortcut: 'Q',
  },
  {
    label: 'Abrir Painel de Senhas',
    description: 'Filas, chamadas e tempo de espera',
    path: '/painel-senhas',
    permission: 'screen.queues',
    icon: Ticket,
    shortcut: 'S',
  },
  {
    label: 'Abrir Financeiro',
    description: 'Títulos e ações financeiras',
    path: '/financeiro',
    permission: 'screen.finance',
    icon: WalletCards,
    shortcut: 'F',
  },
];

const itemClass =
  'relative flex cursor-default select-none items-center gap-3 rounded-xl px-3 py-2.5 text-sm outline-none data-[disabled=true]:pointer-events-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground data-[disabled=true]:opacity-50';

function CommandGroup({ heading, children }) {
  return (
    <CommandPrimitive.Group
      heading={heading}
      className="overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[.14em] [&_[cmdk-group-heading]]:text-muted-foreground"
    >
      {children}
    </CommandPrimitive.Group>
  );
}

export default function PageFinder() {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const sections = visibleNavigation(
    APP_NAVIGATION_SECTIONS,
    NAVIGATION_PERMISSION,
    effectiveIsAdmin,
    hasPermission,
  );

  const navigationGroups = useMemo(
    () =>
      sections.map((section) => ({
        label: section.label,
        items: section.items.filter(
          (item, index, all) => all.findIndex((other) => other.path === item.path) === index,
        ),
      })),
    [sections],
  );

  const adminItems = useMemo(
    () => (effectiveIsAdmin ? ADMIN_NAVIGATION_LINKS : []),
    [effectiveIsAdmin],
  );

  const quickActions = useMemo(
    () =>
      QUICK_ACTIONS.filter(
        (item) =>
          effectiveIsAdmin ||
          ((!item.permission || hasPermission(item.permission)) &&
            (!item.anyPermissions || item.anyPermissions.some(hasPermission))),
      ),
    [effectiveIsAdmin, hasPermission],
  );

  useEffect(() => {
    const keyboard = (event) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('[role="dialog"][data-state="open"]')
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, []);

  const go = (path) => {
    setOpen(false);
    navigate(path);
  };

  return (
    <>
      <Button
        variant="outline"
        className="group h-10 shrink-0 gap-2 rounded-xl bg-card/70 px-3 shadow-sm transition hover:border-primary/20 hover:bg-card"
        aria-label="Abrir Command Center (Ctrl+K)"
        onClick={() => setOpen(true)}
      >
        <Search className="h-4 w-4 text-muted-foreground transition group-hover:text-foreground" />
        <span className="hidden xl:inline">Buscar no ETHRA</span>
        <kbd className="hidden rounded-md border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground 2xl:inline">
          Ctrl K
        </kbd>
      </Button>

      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
          <DialogPrimitive.Content className="fixed left-1/2 top-[12vh] z-50 max-h-[76dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 overflow-hidden rounded-2xl border bg-card/98 p-0 shadow-2xl backdrop-blur-xl duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-2">
            <DialogPrimitive.Title className="sr-only">ETHRA Command Center</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              Navegação rápida e ações disponíveis conforme suas permissões.
            </DialogPrimitive.Description>
            <CommandPrimitive className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-card text-foreground">
              <div className="border-b bg-muted/15 px-5 pb-3 pt-5">
                <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-muted-foreground">
                  ETHRA Command Center
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Navegue e inicie tarefas sem sair do contexto.
                </p>
              </div>
              <div className="flex items-center border-b px-4">
                <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                <CommandPrimitive.Input
                  autoFocus
                  placeholder="Digite uma tela ou ação... Ex.: compras, prontuário, receber"
                  className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
                />
              </div>
              <CommandPrimitive.List className="max-h-[58dvh] overflow-y-auto overflow-x-hidden px-2 py-2">
                <CommandPrimitive.Empty className="px-5 py-8 text-center">
                  <Search className="mx-auto h-6 w-6 text-muted-foreground" />
                  <p className="mt-3 font-medium">Nada encontrado</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Tente o nome de um módulo ou de uma ação.
                  </p>
                </CommandPrimitive.Empty>

                <CommandGroup heading="Ações rápidas">
                  {quickActions.map(({ label, description, path, icon: Icon, shortcut }) => (
                    <CommandPrimitive.Item
                      key={path}
                      value={label + ' ' + description}
                      onSelect={() => go(path)}
                      className={cn(itemClass, 'py-3')}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border bg-background shadow-sm">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{label}</p>
                        <p className="truncate text-xs text-muted-foreground">{description}</p>
                      </div>
                      <span className="ml-auto text-[10px] font-semibold tracking-widest text-muted-foreground">
                        {shortcut}
                      </span>
                    </CommandPrimitive.Item>
                  ))}
                </CommandGroup>

                <CommandPrimitive.Separator className="my-2 h-px bg-border" />

                {navigationGroups.map((section) => (
                  <CommandGroup key={section.label} heading={section.label}>
                    {section.items.map(({ path, label, icon: Icon, keywords = [] }) => (
                      <CommandPrimitive.Item
                        key={path}
                        value={[label, section.label, ...keywords].join(' ')}
                        onSelect={() => go(path)}
                        className={itemClass}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span>{label}</span>
                      </CommandPrimitive.Item>
                    ))}
                  </CommandGroup>
                ))}

                {adminItems.length > 0 && (
                  <>
                    <CommandPrimitive.Separator className="my-2 h-px bg-border" />
                    <CommandGroup heading="Administração">
                      {adminItems.map(({ path, label, icon: Icon }) => (
                        <CommandPrimitive.Item
                          key={path}
                          value={label + ' Administração'}
                          onSelect={() => go(path)}
                          className={itemClass}
                        >
                          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span>{label}</span>
                        </CommandPrimitive.Item>
                      ))}
                    </CommandGroup>
                  </>
                )}
              </CommandPrimitive.List>
              <div className="flex items-center justify-between border-t bg-muted/15 px-4 py-2.5 text-[11px] text-muted-foreground">
                <span>Enter para abrir • Esc para fechar</span>
                <span>Ctrl K</span>
              </div>
            </CommandPrimitive>
            <DialogPrimitive.Close
              aria-label="Fechar Command Center"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
