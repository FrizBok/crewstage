import { ChevronRight, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoOutline } from '../../components/logo.tsx';
import { FirstSteps, type Step } from '../../components/steps.tsx';
import type { CurrentUser } from '../../server/auth.ts';
import { formatDay, formatPeriod, formatTime } from '../../server/dates.ts';
import type { DeadlineGroup } from '../../server/deadlines/rows.ts';
import { type OrderSummary, phaseOf } from '../../server/orders/orders.ts';
import { can } from '../../server/permissions.ts';
import {
  articles,
  bookings,
  company,
  deadlines,
  orders,
  repairs,
  team,
} from '../../server/runtime.ts';
import { requireUser, tenantOf } from '../../server/session.ts';
import { today } from '../../server/today.ts';
import { shortageText } from './auftraege/_teile/shortage-notice.tsx';
import { PhaseStatus } from './auftraege/_teile/status.tsx';
import { checkHref, groupDetail } from './fristen/_teile/deadline-table.tsx';
import { DueDate } from './fristen/_teile/due-date.tsx';
import { groupHref } from './fristen/_teile/links.ts';
import { RepairList } from './werkstatt/_teile/repair-list.tsx';

export const metadata: Metadata = { title: 'Heute' };

export default async function TodayPage() {
  const user = await requireUser();
  const day = today();
  const [steps, agenda, shortages, due, { repairs: broken, hasMore }] = await Promise.all([
    can(user.roles, 'users:manage') ? firstSteps(user) : [],
    orders.agenda(user),
    can(user.roles, 'orders:read-all') ? bookings.allShortages(user) : [],
    can(user.roles, 'deadlines:read') ? deadlines.due(user) : [],
    can(user.roles, 'repairs:read')
      ? repairs.list(user, { limit: repairLimit })
      : { repairs: [], hasMore: false },
  ]);
  const { overdue, leaving, returning, upcoming } = agenda;
  const isSettingUp = steps.some((step) => !step.done);
  const isEmpty = [overdue, leaving, returning, upcoming, due, broken].every(
    (list) => list.length === 0,
  );
  const hasSide = due.length + broken.length > 0;
  return (
    <>
      <h1 className="cs-title-1">Heute</h1>
      {isSettingUp && <FirstSteps steps={steps} />}
      {shortages.length > 0 && (
        <div className="cs-notice cs-notice--danger">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text cs-strong">
            {shortages.length === 1
              ? shortageText(shortages[0]!, day)
              : `${shortages.length} Engpässe bei Material oder Fahrzeugen`}
          </p>
          <Link className="cs-button cs-button--secondary" href="/auftraege/engpaesse">
            Ansehen
          </Link>
        </div>
      )}
      {isEmpty ? (
        !isSettingUp && (
          <div className="cs-empty">
            <LogoOutline />
            <h2 className="cs-title-2">Heute steht nichts an</h2>
            <p className="cs-muted">
              Sobald Aufträge dazukommen, siehst du hier, was rausgeht, was zurückkommt und was
              fällig ist.
            </p>
          </div>
        )
      ) : (
        <div className={hasSide ? 'app-split app-today' : 'app-split'}>
          <div className="app-split__column">
            <Orders title="Überfällig" orders={overdue} today={day}>
              {(order) => `Rückgabe war ${formatDay(order.endsOn, day)}`}
            </Orders>
            <Orders title="Geht raus" orders={leaving} today={day} empty="Heute geht nichts raus.">
              {(order) => formatTime(order.startsAt)}
            </Orders>
            <Orders
              title="Kommt zurück"
              orders={returning}
              today={day}
              empty="Heute kommt nichts zurück."
            >
              {(order) => formatTime(order.endsAt)}
            </Orders>
          </div>
          {hasSide && (
            <div className="app-split__column">
              {due.length > 0 && (
                <Due groups={due} today={day} canManage={can(user.roles, 'deadlines:manage')} />
              )}
              {broken.length > 0 && (
                <section className="app-section">
                  <h2 className="cs-title-2">Werkstatt</h2>
                  <RepairList repairs={broken} today={day} canOpen showTarget />
                  <Link className="cs-button cs-button--secondary" href="/werkstatt">
                    {hasMore ? 'Alle ansehen' : 'Zur Werkstatt'}
                  </Link>
                </section>
              )}
            </div>
          )}
          <div className="app-split__column">
            <Orders
              title="Als Nächstes"
              orders={upcoming}
              today={day}
              empty="Danach ist noch nichts geplant."
            >
              {(order) => formatPeriod(order.startsOn, order.endsOn, day)}
            </Orders>
          </div>
        </div>
      )}
    </>
  );
}

/** Ohne empty verschwindet der Abschnitt, wenn es nichts gibt. */
function Orders({
  title,
  orders: list,
  today: day,
  empty,
  children: when,
}: {
  title: string;
  orders: OrderSummary[];
  today: string;
  empty?: string;
  children: (order: OrderSummary) => ReactNode;
}) {
  if (list.length === 0 && !empty) return null;
  return (
    <section className="app-section">
      <h2 className="cs-title-2">{title}</h2>
      {list.length === 0 && <p className="cs-muted">{empty}</p>}
      <ul className="app-full">
        {list.map((order) => (
          <li key={order.id}>
            <Link className="cs-row app-row-link" href={`/auftraege/${order.id}`}>
              <div className="cs-row__text app-changes">
                <div className="cs-strong">{order.name}</div>
                <div className="cs-small cs-muted">
                  {when(order)}
                  {(order.place || order.customer) && `, ${order.place || order.customer}`}
                </div>
              </div>
              <PhaseStatus phase={phaseOf(order, day)} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const dueLimit = 8;
const repairLimit = 6;

/** Prüfungen und Termine, die überfällig sind oder bald anstehen. */
function Due({
  groups,
  today: day,
  canManage,
}: {
  groups: DeadlineGroup[];
  today: string;
  canManage: boolean;
}) {
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Fristen</h2>
      <ul className="app-full">
        {groups.slice(0, dueLimit).map((group) => (
          <li key={group.id}>
            <Link
              className="cs-row app-row-link"
              href={canManage ? checkHref(group) : groupHref(group)}
            >
              <div className="cs-row__text app-changes">
                <div className="cs-strong">{group.label}</div>
                <div className="cs-small cs-muted">
                  {[group.name, groupDetail(group)].filter(Boolean).join(', ')}
                </div>
                <DueDate deadline={group} today={day} />
              </div>
              <ChevronRight className="cs-icon" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <Link className="cs-button cs-button--secondary" href="/fristen">
        {groups.length > dueLimit ? `Alle ${groups.length} ansehen` : 'Alle Fristen'}
      </Link>
    </section>
  );
}

async function firstSteps(user: CurrentUser): Promise<Step[]> {
  const [own, members, stock] = await Promise.all([
    company.get(tenantOf(user)),
    team.list(user),
    articles.counts(user),
  ]);
  return [
    {
      href: '/einstellungen/firma',
      title: 'Firmendaten und Logo eintragen',
      text: 'Stehen später auf Angeboten und Lieferscheinen.',
      done: Boolean(own.street && own.city && own.logoFileId),
    },
    {
      href: '/einstellungen/nutzer',
      title: 'Team einladen',
      text: 'Jede Person bekommt ihren eigenen Zugang mit einer Rolle.',
      done: members.length > 1,
    },
    {
      href: '/lager/neu',
      title: 'Material anlegen',
      text: 'Gleiche Geräte entstehen in einem Schritt. Etiketten druckst du danach.',
      done: stock.all > 0,
    },
  ];
}
