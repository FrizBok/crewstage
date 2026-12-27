import type { ReactNode } from 'react';
import { Tabs } from '../../../../components/navigation.tsx';
import { can, type Permission } from '../../../../server/permissions.ts';
import type { Actor } from '../../../../server/stock/shared.ts';

const areas: { href: string; label: string; permission: Permission; exact?: boolean }[] = [
  { href: '/auftraege', label: 'Aufträge', permission: 'orders:read', exact: true },
  { href: '/auftraege/engpaesse', label: 'Engpässe', permission: 'orders:read-all' },
  { href: '/auftraege/kunden', label: 'Kunden', permission: 'customers:manage' },
];

/** Kopf jeder Übersicht bei den Aufträgen: Titel, Hauptaktion, Unterseiten. */
export function OrdersHeader({ user, children }: { user: Actor; children?: ReactNode }) {
  const visible = areas.filter((area) => can(user.roles, area.permission));
  return (
    <div className="app-head">
      <div className="cs-bar">
        <h1 className="cs-title-1">Aufträge</h1>
        {children && <div className="cs-bar__group">{children}</div>}
      </div>
      {visible.length > 1 && (
        <Tabs
          label="Aufträge"
          items={visible.map(({ href, label, exact }) => ({ href, label, exact }))}
        />
      )}
    </div>
  );
}
