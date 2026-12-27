import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { UrlFilter } from '../../../../components/url-filter.tsx';
import { vehicleKindLabels } from '../../../../server/audit-texts.ts';
import { can } from '../../../../server/permissions.ts';
import { articles, vehicles } from '../../../../server/runtime.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { BackLink } from '../../lager/_teile/details.tsx';

const pickSize = 50;

/** Erster Schritt, wenn man von einer Liste kommt: Um welches Fahrzeug oder Material geht es? */
export async function PickTarget({
  user,
  search,
  path,
  title,
  hint,
  back,
}: {
  user: Actor;
  search: string;
  /** Die Seite selbst. Dorthin geht es mit der Auswahl in der Adresse zurück. */
  path: string;
  title: string;
  hint: string;
  back: { href: string; label: string };
}) {
  const canSeeFleet = can(user.roles, 'fleet:read');
  const [vehicleList, stock] = await Promise.all([
    canSeeFleet ? vehicles.list(user) : [],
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
        <BackLink href={back.href}>{back.label}</BackLink>
        <h1 className="cs-title-1">{title}</h1>
        <p className="cs-muted app-text">{hint}</p>
      </div>
      <UrlFilter
        search={
          canSeeFleet
            ? { label: 'Fahrzeug oder Material suchen', placeholder: 'Name, Kennzeichen' }
            : { label: 'Material suchen', placeholder: 'Name, Geräte-ID' }
        }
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
                `${path}?fahrzeug=${one.id}`,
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
                `${path}?material=${one.id}`,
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
