import * as React from 'react';
import * as Tabs from '@radix-ui/react-tabs';

/** Related tasks only. Lazy first mount; retain state afterwards, without browser storage.
 * @param {{children: React.ReactNode, defaultValue?: string, value?: string, onValueChange?: (value: string) => void, label?: string}} props
 */
export default function WorkspaceTabs({
  children,
  defaultValue = '',
  value,
  onValueChange,
  label = 'Seções desta página',
}) {
  const panels = React.Children.toArray(children)
    .filter(React.isValidElement)
    .map(
      (child) =>
        /** @type {React.ReactElement<{value:string, label:React.ReactNode, count?:number, children:React.ReactNode}>} */ (
          child
        ),
    );
  const [localValue, setLocalValue] = React.useState(defaultValue || panels[0]?.props.value || '');
  const requested = value === undefined ? localValue : value;
  const selected = panels.some((panel) => panel.props.value === requested)
    ? requested
    : panels[0]?.props.value || '';
  const [visited, setVisited] = React.useState(() => new Set([selected]));
  React.useEffect(() => {
    setVisited((previous) =>
      previous.has(selected) ? previous : new Set([...previous, selected]),
    );
  }, [selected]);
  const select = (next) => {
    setLocalValue(next);
    onValueChange?.(next);
  };
  return (
    <Tabs.Root value={selected} onValueChange={select} activationMode="manual" className="min-w-0">
      <div className="mb-5 max-w-full overflow-x-auto rounded-xl border bg-muted/15 p-1">
        <Tabs.List aria-label={label} className="flex w-max min-w-full gap-1">
          {panels.map((panel) => (
            <Tabs.Trigger
              key={panel.props.value}
              value={panel.props.value}
              className="workspace-tab"
            >
              {panel.props.label}
              {panel.props.count !== undefined && (
                <span className="ml-2 rounded-full border bg-background/80 px-2 py-0.5 text-[11px] tabular-nums text-foreground">
                  {panel.props.count}
                </span>
              )}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </div>
      {panels.map((panel) => (
        <Tabs.Content
          key={panel.props.value}
          value={panel.props.value}
          forceMount
          hidden={panel.props.value !== selected}
          className="min-w-0 space-y-5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {visited.has(panel.props.value) || panel.props.value === selected
            ? panel.props.children
            : null}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
/** @param {{value: string, label: React.ReactNode, count?: number, children: React.ReactNode}} props */
export function WorkspaceTab({ children }) {
  return <>{children}</>;
}
