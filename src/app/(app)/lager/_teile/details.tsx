import { ArrowLeft, Check, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { type AuditEntry, timeZone } from '../../../../server/audit.ts';
import { auditChanges, conditionLabels } from '../../../../server/audit-texts.ts';
import type { Location } from '../../../../server/stock/places.ts';
import type { DeviceCondition } from '../../../../server/stock/devices.ts';
import type { Option } from './location-field.tsx';

export const locationOptions = (locations: Location[]): Option[] =>
  locations.map(({ id, path }) => ({ value: id, label: path }));

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="cs-button cs-button--quiet app-back" href={href}>
      <ArrowLeft className="cs-icon" aria-hidden />
      {children}
    </Link>
  );
}

/** Angaben als Liste. Was leer ist, fällt weg. */
export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="app-facts">
      {items
        .filter(([, value]) => value || value === 0)
        .map(([label, value]) => (
          <div key={label}>
            <dt className="cs-small cs-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Condition({ value }: { value: DeviceCondition }) {
  const label = conditionLabels[value];
  if (value === 'defective') {
    return (
      <span className="cs-status cs-status--warning">
        <TriangleAlert className="cs-icon" aria-hidden />
        {label}
      </span>
    );
  }
  if (value === 'retired') return <span className="cs-status cs-muted">{label}</span>;
  return (
    <span className="cs-status cs-status--done">
      <Check className="cs-icon" aria-hidden />
      {label}
    </span>
  );
}

const moment = new Intl.DateTimeFormat('de-DE', {
  timeZone,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** Was mit einem Teil passiert ist, das Neueste zuerst. */
export function History({ entries }: { entries: AuditEntry[] }) {
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Verlauf</h2>
      <ul className="app-full">
        {entries.map((entry) => (
          <li className="cs-row" key={entry.id}>
            <div className="cs-row__text app-changes">
              {entry.action === 'insert' && <div>Angelegt</div>}
              {auditChanges(entry).map((change) => (
                <div key={change}>{change}</div>
              ))}
              <div className="cs-small cs-muted">
                {entry.actor ?? 'CrewStage'}, {moment.format(entry.at)} Uhr
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
