import { Plus } from 'lucide-react';
import Link from 'next/link';
import { LogoOutline } from '../../../../components/logo.tsx';
import { UrlFilter } from '../../../../components/url-filter.tsx';
import { documentPageSize, type DocumentView } from '../../../../server/documents/documents.ts';
import { type DocumentKind, kindLabels } from '../../../../server/documents/model.ts';
import { documents } from '../../../../server/runtime.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { today } from '../../../../server/today.ts';
import { DocumentTable } from './document-table.tsx';
import { DocumentsHeader } from './header.tsx';

export type DocumentSearch = Partial<Record<'suche' | 'zeigen' | 'anzahl', string | string[]>>;

const views: Record<string, DocumentView> = {
  angenommen: 'accepted',
  abgelehnt: 'declined',
  alle: 'all',
};
const plurals: Record<DocumentKind, string> = {
  quote: 'Angebote',
  confirmation: 'Auftragsbestätigungen',
  delivery: 'Lieferscheine',
};
const purposes: Record<DocumentKind, string> = {
  quote:
    'Ein Angebot entsteht aus einem Auftrag: Material und Preise stehen dann schon darin. Dazu kommen Personal und Transport aus der Preisliste.',
  confirmation:
    'Nimmt ein Kunde ein Angebot an, liegt die Auftragsbestätigung hier schon als Entwurf. Du kannst auch eine ohne Angebot anlegen.',
  delivery:
    'Der Lieferschein geht bei der Übergabe mit und wird unterschrieben. Ist schon geladen, steht genau das darauf, was mitgeht.',
};

/** Eine Liste je Art von Beleg. */
export async function DocumentPage({
  user,
  kind,
  searchParams,
}: {
  user: Actor;
  kind: DocumentKind;
  searchParams: Promise<DocumentSearch>;
}) {
  const params = await searchParams;
  const search = typeof params.suche === 'string' ? params.suche : '';
  const view = views[String(params.zeigen)] ?? 'open';
  const limit = Math.min(Math.max(Number(params.anzahl) || 0, documentPageSize), 2000);
  const { documents: rows, hasMore } = await documents.list(user, kind, { search, view, limit });
  const isUnfiltered = !search && view === 'open';
  const isEmpty =
    rows.length === 0 &&
    isUnfiltered &&
    (await documents.list(user, kind, { view: 'all', limit: 1 })).documents.length === 0;
  const add = (
    <Link className="cs-button cs-button--primary" href={`/angebote/neu?art=${kind}`}>
      <Plus className="cs-icon" aria-hidden />
      {kindLabels[kind]} anlegen
    </Link>
  );
  return (
    <>
      <DocumentsHeader user={user}>{!isEmpty && add}</DocumentsHeader>
      {isEmpty ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch keine {plurals[kind]}</h2>
          <p className="cs-muted">{purposes[kind]}</p>
          {add}
        </div>
      ) : (
        <>
          <UrlFilter
            search={{ label: `${plurals[kind]} suchen`, placeholder: 'Nummer, Auftrag oder Kunde' }}
            choice={{
              param: 'zeigen',
              label: `Welche ${plurals[kind]}`,
              options: [
                { value: '', label: kind === 'quote' ? 'Offen' : 'Aktuell' },
                ...(kind === 'quote'
                  ? [
                      { value: 'angenommen', label: 'Angenommen' },
                      { value: 'abgelehnt', label: 'Abgelehnt' },
                    ]
                  : []),
                { value: 'alle', label: 'Alle' },
              ],
            }}
          />
          {rows.length === 0 ? (
            <div className="cs-empty">
              <h2 className="cs-title-2">
                {search ? `Nichts mit „${search}“ gefunden` : 'Hier ist nichts'}
              </h2>
            </div>
          ) : (
            <DocumentTable documents={rows} today={today()} hasPrices={kind !== 'delivery'} />
          )}
          {hasMore && (
            <Link
              className="cs-button cs-button--secondary"
              scroll={false}
              href={{ query: { ...params, anzahl: limit + documentPageSize } }}
            >
              Weitere anzeigen
            </Link>
          )}
        </>
      )}
    </>
  );
}
