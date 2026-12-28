import type { ReactNode } from 'react';
import { Tabs } from '../../../../components/navigation.tsx';
import { can, type Permission } from '../../../../server/permissions.ts';
import type { Actor } from '../../../../server/stock/shared.ts';

const areas: { href: string; label: string; permission: Permission; exact?: boolean }[] = [
  { href: '/angebote', label: 'Angebote', permission: 'quotes:manage', exact: true },
  {
    href: '/angebote/bestaetigungen',
    label: 'Auftragsbestätigungen',
    permission: 'quotes:manage',
  },
  { href: '/angebote/lieferscheine', label: 'Lieferscheine', permission: 'deliveries:manage' },
  { href: '/angebote/preisliste', label: 'Preisliste', permission: 'prices:manage' },
  { href: '/angebote/vorlagen', label: 'Vorlagen', permission: 'templates:manage' },
];

/** Kopf jeder Übersicht bei den Belegen: Titel, Hauptaktion, Unterseiten. */
export function DocumentsHeader({ user, children }: { user: Actor; children?: ReactNode }) {
  const visible = areas.filter((area) => can(user.roles, area.permission));
  return (
    <div className="app-head">
      <div className="cs-bar">
        <h1 className="cs-title-1">Angebote und Belege</h1>
        {children && <div className="cs-bar__group">{children}</div>}
      </div>
      {visible.length > 1 && (
        <Tabs
          label="Angebote und Belege"
          items={visible.map(({ href, label, exact }) => ({ href, label, exact }))}
        />
      )}
    </div>
  );
}
