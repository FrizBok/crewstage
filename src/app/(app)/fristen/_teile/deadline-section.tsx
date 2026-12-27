import { Check, FileText, Pencil, Plus, X } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import { intervalText } from '../../../../server/audit-texts.ts';
import { formatDay } from '../../../../server/dates.ts';
import type { CheckRow, Coverage, Target } from '../../../../server/deadlines/deadlines.ts';
import type { DeadlineRow } from '../../../../server/deadlines/rows.ts';
import { can } from '../../../../server/permissions.ts';
import { deadlines } from '../../../../server/runtime.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { undoCheck } from '../actions.ts';
import { DueDate } from './due-date.tsx';
import { canManageDeadline, targetParams } from './links.ts';

const newHref = ({ type, id }: Target, more: Record<string, string> = {}) =>
  `/fristen/neu?${new URLSearchParams({ [targetParams[type]]: id, ...more })}`;

/** Fristen und Nachweise eines Fahrzeugs, eines Geräts, einer Menge oder einer Person. */
export async function DeadlineSection({
  user,
  target,
  today,
}: {
  user: Actor;
  target: Target;
  today: string;
}) {
  if (!can(user.roles, 'deadlines:read')) return null;
  const { open: all, checks } = await deadlines.ofTarget(user, target);
  // Die stehen schon mit ihrem Ablaufdatum bei den Qualifikationen.
  const open = all.filter((row) => row.kind !== 'certificate');
  const canManage = canManageDeadline(user, target.type);
  return (
    <>
      <Section target={target} canManage={canManage} isEmpty={open.length === 0}>
        {open.map((row) => (
          <DeadlineItem key={row.id} row={row} today={today} canManage={canManage}>
            {[intervalText(row.intervalMonths), row.note].filter(Boolean).join(', ')}
          </DeadlineItem>
        ))}
      </Section>
      {checks.length > 0 && <Checks checks={checks} today={today} canManage={canManage} />}
    </>
  );
}

/** Bei Einzelgeräten: eine Zeile je Fristart, auch wenn sie nicht alle Geräte haben. */
export async function CoverageSection({
  user,
  articleId,
  today,
}: {
  user: Actor;
  articleId: string;
  today: string;
}) {
  if (!can(user.roles, 'deadlines:read')) return null;
  const rows = await deadlines.coverage(user, articleId);
  const canManage = can(user.roles, 'deadlines:manage');
  const target: Target = { type: 'article', id: articleId };
  return (
    <Section target={target} canManage={canManage} isEmpty={rows.length === 0}>
      {rows.map((row) => (
        <DeadlineItem
          key={row.id}
          row={row}
          today={today}
          canManage={canManage}
          isForAll={row.count > 1}
        >
          {coverageText(row)}
          {row.missing > 0 && (
            <>
              {', '}
              <span className="app-warning">
                {row.missing === 1 ? 'bei 1 fehlt sie' : `bei ${row.missing} fehlt sie`}
              </span>
              {canManage && (
                <>
                  {' '}
                  <Link
                    className="app-link"
                    href={newHref(target, { art: row.kind, titel: row.title })}
                  >
                    Ergänzen
                  </Link>
                </>
              )}
            </>
          )}
        </DeadlineItem>
      ))}
    </Section>
  );
}

const coverageText = ({ count, due, intervalMonths }: Coverage) =>
  [
    intervalText(intervalMonths),
    count === 1 ? '1 Gerät' : `${count} Geräte`,
    count > 1 && due > 0 && (due === count ? 'alle offen' : `${due} davon offen`),
  ]
    .filter(Boolean)
    .join(', ');

function Section({
  target,
  canManage,
  isEmpty,
  children,
}: {
  target: Target;
  canManage: boolean;
  isEmpty: boolean;
  children: ReactNode;
}) {
  return (
    <section className="app-section">
      <div className="cs-bar app-full">
        <h2 className="cs-title-2">Fristen</h2>
        {canManage && (
          <Link className="cs-button cs-button--secondary" href={newHref(target)}>
            <Plus className="cs-icon" aria-hidden />
            Frist anlegen
          </Link>
        )}
      </div>
      {isEmpty ? (
        <p className="cs-muted">Noch keine Frist hinterlegt.</p>
      ) : (
        <ul className="app-pack app-full">{children}</ul>
      )}
    </section>
  );
}

function DeadlineItem({
  row,
  today,
  canManage,
  isForAll = false,
  children,
}: {
  row: DeadlineRow;
  today: string;
  canManage: boolean;
  isForAll?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="cs-row">
      <div className="cs-row__text app-changes">
        <div className="cs-strong">{row.label}</div>
        <DueDate deadline={row} today={today} />
        <div className="cs-small cs-muted">{children}</div>
      </div>
      {canManage && (
        <div className="app-row-actions">
          <Link
            className="cs-button cs-button--quiet"
            href={`/fristen/${row.id}`}
            aria-label={`${row.label} ändern`}
          >
            <Pencil className="cs-icon" aria-hidden />
            <span className="app-desktop">Ändern</span>
          </Link>
          <Link
            className="cs-button cs-button--secondary"
            href={`/fristen/${row.id}/erledigen${isForAll ? '?alle=1&von=material' : ''}`}
            aria-label={`${row.label} erledigen`}
          >
            <Check className="cs-icon" aria-hidden />
            Erledigen
          </Link>
        </div>
      )}
    </li>
  );
}

function Checks({
  checks,
  today,
  canManage,
}: {
  checks: CheckRow[];
  today: string;
  canManage: boolean;
}) {
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Nachweise</h2>
      <ul className="app-pack app-full">
        {checks.map((one) => (
          <li className="cs-row" key={one.id}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">{one.label}</div>
              <span className={`cs-status cs-status--${one.passed ? 'done' : 'danger'}`}>
                {one.passed ? (
                  <Check className="cs-icon" aria-hidden />
                ) : (
                  <X className="cs-icon" aria-hidden />
                )}
                {one.isInspection ? (one.passed ? 'Bestanden' : 'Nicht bestanden') : 'Erledigt'} am{' '}
                {formatDay(one.doneOn, today)}
              </span>
              <div className="cs-small cs-muted">
                {[one.inspector, one.note].filter(Boolean).join(', ')}
              </div>
            </div>
            <div className="app-row-actions">
              {one.hasReport && (
                <a
                  className="cs-button cs-button--quiet"
                  href={`/api/datei/pruefbericht/${one.id}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Bericht ansehen: ${one.label}`}
                >
                  <FileText className="cs-icon" aria-hidden />
                  <span className="app-desktop">Bericht</span>
                </a>
              )}
              {canManage && one.isLatest && (
                <ConfirmButton
                  label="Zurücknehmen"
                  question={`${one.label} zurücknehmen?`}
                  confirm="Zurücknehmen"
                  action={undoCheck.bind(null, one.id)}
                >
                  Der Nachweis wird gelöscht, und die Frist ist wieder am{' '}
                  {formatDay(one.dueOn, today)} fällig.
                </ConfirmButton>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
