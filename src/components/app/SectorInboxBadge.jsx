import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { useSectorInbox } from './SectorInboxProvider';

export default function SectorInboxBadge({
  path = '',
  label = 'Caixas de entrada',
  aggregate = false,
}) {
  const inbox = useSectorInbox();
  const [manualOpen, setManualOpen] = useState(false);
  if (!inbox) return null;
  const sectors = inbox.sectors.filter((sector) => aggregate || sector.path === path);
  if (!sectors.length) return null;
  const keys = sectors.map((sector) => sector.key);
  const unread = sectors.reduce((sum, sector) => sum + sector.unread, 0);
  const rows = inbox.rows
    .filter((row) => row.recipient && row.unread && keys.includes(row.sector_key))
    .sort((a, b) => String(b.arrived_at).localeCompare(String(a.arrived_at)));
  const desktop =
    typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches;
  const autoOpen = aggregate
    ? !desktop && Boolean(inbox.autoPopupPath)
    : desktop && inbox.autoPopupPath === path;
  const close = () => {
    setManualOpen(false);
    inbox.closeAutoPopup();
  };
  if (!aggregate && !unread && !inbox.error) return null;
  return (
    <Popover
      open={manualOpen || Boolean(autoOpen)}
      onOpenChange={(open) => {
        setManualOpen(open);
        if (!open) inbox.closeAutoPopup();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            inbox.error
              ? `Não foi possível atualizar avisos de ${label}`
              : `${unread} novas solicitações em ${label}`
          }
          title={`${label}: ${unread} ainda não visualizadas`}
          className={
            aggregate
              ? 'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-muted'
              : 'mr-2 inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground motion-safe:animate-pulse'
          }
        >
          {aggregate ? (
            <>
              <Inbox aria-hidden="true" className="h-[19px] w-[19px]" />
              {(unread > 0 || inbox.error) && (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {inbox.error ? '!' : unread > 99 ? '99+' : unread}
                </span>
              )}
            </>
          ) : inbox.error ? (
            '!'
          ) : unread > 99 ? (
            '99+'
          ) : (
            unread
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={aggregate ? 'bottom' : 'right'}
        align="start"
        sideOffset={10}
        className="z-[70] w-[min(360px,calc(100vw-24px))] p-0"
        onOpenAutoFocus={(event) => {
          if (autoOpen && !manualOpen) event.preventDefault();
        }}
      >
        <div className="flex items-start justify-between gap-2 border-b p-4">
          <div>
            <p className="font-semibold">{label}</p>
            <p className="mt-1 text-xs text-muted-foreground" role="status">
              {unread} nova{unread === 1 ? ' solicitação' : 's solicitações'} para visualizar
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0"
            onClick={close}
            aria-label="Fechar aviso de chegada"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        {inbox.error ? (
          <p role="alert" className="p-4 text-sm text-destructive">
            {inbox.error}
          </p>
        ) : rows.length ? (
          <div className="max-h-72 overflow-y-auto divide-y">
            {rows.slice(0, 5).map((row) => (
              <Link
                key={row.delivery_key}
                to={row.href}
                onClick={close}
                className="block p-4 text-sm hover:bg-muted/50"
              >
                <span className="font-semibold">{row.protocol_number}</span>
                <p className="mt-1 break-words">{row.subject}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.unit_label} · {row.origin_label} → {row.sector_label}
                </p>
              </Link>
            ))}
          </div>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            Nenhuma solicitação nova neste recorte.
          </p>
        )}
        <div className="flex flex-wrap gap-2 border-t p-3">
          {sectors.map((sector) => (
            <Button key={sector.key} size="sm" variant="outline" asChild>
              <Link to={`${sector.path}?inbox=1`} onClick={close}>
                Abrir {sector.label}
              </Link>
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
