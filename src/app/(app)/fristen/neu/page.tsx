import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UrlFilter } from '../../../../components/url-filter.tsx';
import { vehicleKindLabels } from '../../../../server/audit-texts.ts';
import type { Target } from '../../../../server/deadlines/deadlines.ts';
import { type DeadlineTarget, kindsFor } from '../../../../server/deadlines/kinds.ts';
import { articles, deadlines, vehicles } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { createDeadline } from '../actions.ts';
import { DeadlineForm } from '../_teile/deadline-form.tsx';
import { targetHref, targetParams } from '../_teile/links.ts';

export const metadata: Metadata = { title: 'Frist anlegen' };

type Search = Record<string, string | string[] | undefined>;

export default async function NewDeadlinePage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('deadlines:manage');
  const query = await searchParams;
  const target = targetFrom(query);
  if (!target) {
    return <PickTarget user={user} search={typeof query.suche === 'string' ? query.suche : ''} />;
  }

  const subject = await deadlines.subject(user, target);
  if (!subject) notFound();
  const { name, devices, vehicleKind } = subject;
  const all = kindsFor(target.type);
  const wanted = all.find((kind) => kind === query.art);
  return (
    <>
      <div className="app-head">
        <BackLink href={targetHref(target)}>{name}</BackLink>
        <h1 className="cs-title-1">Frist anlegen</h1>
        {devices > 0 && (
          <p className="cs-muted app-text">
            {devices === 1 ? 'Das Gerät bekommt sie' : `Jedes der ${devices} Geräte bekommt sie`},
            falls es sie noch nicht hat. Beim Erledigen kannst du alle zusammen abhaken.
          </p>
        )}
      </div>
      <DeadlineForm
        action={createDeadline.bind(null, target)}
        kinds={wanted ? [wanted, ...all.filter((kind) => kind !== wanted)] : all}
        vehicleKind={vehicleKind}
        title={typeof query.titel === 'string' ? query.titel : ''}
        submit="Frist anlegen"
        cancelHref={targetHref(target)}
      />
    </>
  );
}

function targetFrom(query: Search): Target | null {
  for (const [type, param] of Object.entries(targetParams)) {
    const id = query[param];
    if (typeof id === 'string') return { type: type as DeadlineTarget, id };
  }
  return null;
}

const pickSize = 50;

/** Erster Schritt, wenn man von der Liste kommt: Wofür ist die Frist? */
async function PickTarget({ user, search }: { user: Actor; search: string }) {
  const [vehicleList, stock] = await Promise.all([
    vehicles.list(user),
    articles.list(user, { search, limit: pickSize }),
  ]);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = vehicleList.filter((one) =>
    words.every((word) => `${one.name} ${one.licensePlate}`.toLowerCase().includes(word)),
  );
  const row = (href: string, name: string, detail: string) => (
    <li key={href}>
      <Link className="cs-row app-row-link" href={href}>
        <div className="cs-row__text app-changes">
          <div className="cs-strong">{name}</div>
          <div className="cs-small cs-muted">{detail}</div>
        </div>
        <ChevronRight className="cs-icon" aria-hidden />
      </Link>
    </li>
  );
  return (
    <>
      <div className="app-head">
        <BackLink href="/fristen">Fristen</BackLink>
        <h1 className="cs-title-1">Wofür ist die Frist?</h1>
        <p className="cs-muted app-text">
          Für ein einzelnes Gerät legst du sie auf der Seite des Geräts an.
        </p>
      </div>
      <UrlFilter
        search={{ label: 'Fahrzeug oder Material suchen', placeholder: 'Name, Kennzeichen' }}
      />
      {found.length + stock.articles.length === 0 && (
        <div className="cs-empty">
          <h2 className="cs-title-2">
            {search ? `Nichts mit „${search}“ gefunden` : 'Noch keine Fahrzeuge und kein Material'}
          </h2>
        </div>
      )}
      {found.length > 0 && (
        <section className="app-section">
          <h2 className="cs-title-2">Fahrzeuge</h2>
          <ul className="app-full app-row-grid">
            {found.map((one) =>
              row(
                `/fristen/neu?fahrzeug=${one.id}`,
                one.name,
                [one.licensePlate, vehicleKindLabels[one.kind]].filter(Boolean).join(', '),
              ),
            )}
          </ul>
        </section>
      )}
      {stock.articles.length > 0 && (
        <section className="app-section">
          <h2 className="cs-title-2">Material</h2>
          <ul className="app-full app-row-grid">
            {stock.articles.map((one) =>
              row(
                `/fristen/neu?material=${one.id}`,
                one.name,
                [one.description || one.category, `${one.stock.toLocaleString('de-DE')} Stück`]
                  .filter(Boolean)
                  .join(', '),
              ),
            )}
          </ul>
          {stock.hasMore && (
            <p className="cs-small cs-muted">Such nach dem Namen, um den Rest zu sehen.</p>
          )}
        </section>
      )}
    </>
  );
}
