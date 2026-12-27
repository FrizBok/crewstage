import { Wrench } from 'lucide-react';
import Link from 'next/link';
import type { RepairTarget } from '../../../../server/workshop/blocking.ts';
import { can } from '../../../../server/permissions.ts';
import { repairs } from '../../../../server/runtime.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { effortOf } from './amounts.ts';
import { reportHref } from './links.ts';
import { RepairList } from './repair-list.tsx';

/** Alle Reparaturen eines Geräts, Fahrzeugs oder einer Menge, mit dem, was sie zusammen gekostet haben. */
export async function RepairSection({
  user,
  target,
  today,
  canReport,
}: {
  user: Actor;
  target: RepairTarget;
  today: string;
  /** Ausgemustertes geht nicht mehr in die Werkstatt. */
  canReport: boolean;
}) {
  const list = await repairs.ofTarget(user, target);
  const canOpen = can(user.roles, 'repairs:read');
  const sum = (key: 'costCents' | 'minutes') =>
    list.reduce((total, one) => total + (one[key] ?? 0), 0);
  const effort = effortOf({ costCents: sum('costCents'), minutes: sum('minutes') });
  return (
    <section className="app-section">
      <div className="cs-bar app-full">
        <h2 className="cs-title-2">Werkstatt</h2>
        {canReport && can(user.roles, 'repairs:report') && (
          <Link className="cs-button cs-button--secondary" href={reportHref(target)}>
            <Wrench className="cs-icon" aria-hidden />
            {target.type === 'vehicle' ? 'Schaden melden' : 'Defekt melden'}
          </Link>
        )}
      </div>
      {list.length === 0 ? (
        <p className="cs-muted">{canOpen ? 'Noch keine Reparaturen.' : 'Kein Defekt gemeldet.'}</p>
      ) : (
        <RepairList repairs={list} today={today} canOpen={canOpen} />
      )}
      {effort && <p className="cs-strong">Zusammen {effort}</p>}
    </section>
  );
}
