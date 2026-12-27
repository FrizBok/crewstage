import type { Metadata } from 'next';
import { LogoOutline } from '../../components/logo.tsx';
import { FirstSteps, type Step } from '../../components/steps.tsx';
import type { CurrentUser } from '../../server/auth.ts';
import { can } from '../../server/permissions.ts';
import { articles, company, team } from '../../server/runtime.ts';
import { requireUser, tenantOf } from '../../server/session.ts';

export const metadata: Metadata = { title: 'Heute' };

export default async function TodayPage() {
  const user = await requireUser();
  const steps = can(user.roles, 'users:manage') ? await firstSteps(user) : [];
  return (
    <>
      <h1 className="cs-title-1">Heute</h1>
      {steps.some((step) => !step.done) ? (
        <FirstSteps steps={steps} />
      ) : (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Heute steht nichts an</h2>
          <p className="cs-muted">
            Sobald Aufträge dazukommen, siehst du hier, was rausgeht, was zurückkommt und was fällig
            ist.
          </p>
        </div>
      )}
    </>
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
