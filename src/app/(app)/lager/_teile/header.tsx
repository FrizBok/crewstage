import type { ReactNode } from 'react';
import { Tabs } from '../../../../components/navigation.tsx';
import { can, type Permission, type Role } from '../../../../server/permissions.ts';

const areas: { href: string; label: string; permission: Permission; exact?: boolean }[] = [
  { href: '/lager', label: 'Material', permission: 'stock:read', exact: true },
  { href: '/lager/frei', label: 'Frei pro Tag', permission: 'stock:read' },
  { href: '/lager/cases', label: 'Cases', permission: 'stock:read' },
  { href: '/lager/etiketten', label: 'Etiketten', permission: 'stock:manage' },
  { href: '/lager/orte', label: 'Lagerorte', permission: 'stock:manage' },
  { href: '/lager/gewerke', label: 'Gewerke', permission: 'stock:manage' },
  { href: '/lager/staffel', label: 'Mietstaffel', permission: 'prices:manage' },
];

/** Kopf jeder Übersicht im Lager: Titel, Hauptaktion, Unterseiten. */
export function StockHeader({ roles, children }: { roles: Role[]; children?: ReactNode }) {
  return (
    <div className="app-head app-noprint">
      <div className="cs-bar">
        <h1 className="cs-title-1">Lager</h1>
        {children && <div className="cs-bar__group">{children}</div>}
      </div>
      <Tabs
        label="Lager"
        items={areas
          .filter((area) => can(roles, area.permission))
          .map(({ href, label, exact }) => ({ href, label, exact }))}
      />
    </div>
  );
}
