import type { ReactNode } from 'react';
import { Tabs } from '../../../../components/navigation.tsx';
import { can, type Permission } from '../../../../server/permissions.ts';
import type { Actor } from '../../../../server/stock/shared.ts';

const areas: { href: string; label: string; permission: Permission; exact?: boolean }[] = [
  { href: '/stunden', label: 'Meine Stunden', permission: 'hours:own', exact: true },
  { href: '/stunden/abwesend', label: 'Abwesenheiten', permission: 'hours:own' },
  { href: '/stunden/freigeben', label: 'Freigeben', permission: 'hours:approve' },
  { href: '/stunden/uebersicht', label: 'Übersicht', permission: 'hours:approve' },
];

/** Kopf jeder Übersicht bei den Stunden: Titel, Hauptaktion, Unterseiten. */
export function HoursHeader({ user, children }: { user: Actor; children?: ReactNode }) {
  return (
    <div className="app-head app-noprint">
      <div className="cs-bar">
        <h1 className="cs-title-1">Stunden</h1>
        {children && <div className="cs-bar__group">{children}</div>}
      </div>
      <Tabs
        label="Stunden"
        items={areas
          .filter((area) => can(user.roles, area.permission))
          .map(({ href, label, exact }) => ({ href, label, exact }))}
      />
    </div>
  );
}
