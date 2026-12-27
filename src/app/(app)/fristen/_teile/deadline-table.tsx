import { Check } from 'lucide-react';
import Link from 'next/link';
import { intervalText } from '../../../../server/audit-texts.ts';
import type { DeadlineGroup } from '../../../../server/deadlines/rows.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { DueDate } from './due-date.tsx';
import { canManageDeadline, groupHref } from './links.ts';

/** Fahrzeug, Gerät oder „12 Geräte“. */
export const groupDetail = ({ items, detail }: DeadlineGroup) =>
  items.length > 1 ? `${items.length} Geräte` : detail;

export const checkHref = ({ id, items }: DeadlineGroup) =>
  `/fristen/${id}/erledigen?von=liste${items.length > 1 ? '&alle=1' : ''}`;

export function DeadlineTable({
  groups,
  today,
  user,
}: {
  groups: DeadlineGroup[];
  today: string;
  user: Actor;
}) {
  const canManage = groups.some((group) => canManageDeadline(user, group.type));
  return (
    <table className="cs-table app-orders app-deadlines">
      <thead>
        <tr>
          <th scope="col">Wofür</th>
          <th scope="col" className="app-desktop">
            Frist
          </th>
          <th scope="col" className="app-desktop">
            Fällig
          </th>
          <th scope="col" className="app-roomy">
            Wiederholung
          </th>
          {canManage && (
            <th scope="col">
              <span className="app-visually-hidden">Erledigen</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <tr key={group.id}>
            <th scope="row">
              <Link className="app-cell-link" href={groupHref(group)}>
                <span className="cs-strong">{group.name}</span>
                {groupDetail(group) && (
                  <span className="cs-small cs-muted">{groupDetail(group)}</span>
                )}
                <span className="cs-small app-phone-block">
                  {group.label}
                  <br />
                  <DueDate deadline={group} today={today} />
                </span>
              </Link>
            </th>
            <td className="app-desktop">{group.label}</td>
            <td className="app-desktop">
              <DueDate deadline={group} today={today} />
            </td>
            <td className="app-roomy app-nowrap cs-muted">{intervalText(group.intervalMonths)}</td>
            {canManage && (
              <td className="cs-num">
                {canManageDeadline(user, group.type) && (
                  <Link
                    className="cs-button cs-button--secondary"
                    href={checkHref(group)}
                    aria-label={`${group.label} erledigen: ${group.name}`}
                  >
                    <Check className="cs-icon" aria-hidden />
                    <span className="app-desktop">Erledigen</span>
                  </Link>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
