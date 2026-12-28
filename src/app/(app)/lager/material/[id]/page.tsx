import { ChevronRight, Pencil, Plus, Printer, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../../components/confirm.tsx';
import { can } from '../../../../../server/permissions.ts';
import { articles, audit, bookings, company, priceScale } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { euroInput, formatEuro } from '../../../../../server/stock/amounts.ts';
import { rentalPriceCents } from '../../../../../server/stock/pricing.ts';
import { deviceNumber } from '../../../../../server/stock/tags.ts';
import { dailyRentLabel } from '../../../../../server/taxation.ts';
import { today } from '../../../../../server/today.ts';
import { CoverageSection, DeadlineSection } from '../../../fristen/_teile/deadline-section.tsx';
import { RepairSection } from '../../../werkstatt/_teile/repair-section.tsx';
import { Bookings } from '../../_teile/bookings.tsx';
import { BackLink, Condition, Facts, History } from '../../_teile/details.tsx';
import { dayCount, FreeStrip } from '../../_teile/free.tsx';
import { foundMissing, removeArticle, removePhoto, setArticleActive } from '../../actions.ts';
import { ArticlePhotoForm, PriceForm, StockForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Material' };

export default async function ArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:read');
  const { id } = await params;
  const article = await articles.get(user, id);
  if (!article) notFound();

  const canManage = can(user.roles, 'stock:manage');
  const showPrices = can(user.roles, 'prices:manage');
  const day = today();
  const [history, scale, free, orderList, { taxation }] = await Promise.all([
    audit.history(
      tenantOf(user),
      'articles',
      id,
      showPrices ? [] : ['daily_price_cents', 'pricing'],
    ),
    priceScale.get(user),
    bookings.perDay(user, [id], day, dayCount),
    bookings.ofItem(user, 'article', id),
    company.get(tenantOf(user)),
  ]);
  const isQuantity = article.kind === 'quantity';
  const { dailyPriceCents, pricing } = article;
  const priceFor = (days: number) =>
    dailyPriceCents === null
      ? null
      : formatEuro(rentalPriceCents(dailyPriceCents, pricing, days, scale));
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager">Lager</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">{article.name}</h1>
            {article.description && <p className="cs-muted">{article.description}</p>}
          </div>
          {canManage && (
            <Link
              className="cs-button cs-button--secondary"
              href={`/lager/material/${id}/bearbeiten`}
            >
              <Pencil className="cs-icon" aria-hidden />
              Bearbeiten
            </Link>
          )}
        </div>
      </div>

      {!article.active && (
        <div className="cs-notice">
          <p className="cs-notice__text">Ausgelistet. Taucht in Listen und Suche nicht mehr auf.</p>
          {canManage && (
            <ActionButton action={setArticleActive.bind(null, id, true)}>
              Wieder aufnehmen
            </ActionButton>
          )}
        </div>
      )}

      {article.missing > 0 && (
        <div className="cs-notice cs-notice--warning">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text">
            <span className="cs-strong">{article.missing} Stück vermisst.</span> Sobald du weißt,
            welche Nummer fehlt, muster das Gerät aus. Bis dahin zählt CrewStage{' '}
            {article.missing === 1 ? 'eins' : article.missing} weniger als frei.
          </p>
          {canManage && (
            <ActionButton action={foundMissing.bind(null, id)}>
              {article.missing === 1 ? 'Ist wieder da' : 'Eins ist wieder da'}
            </ActionButton>
          )}
        </div>
      )}

      <div className="app-split">
        <div className="app-split__column">
          <div className="app-overview">
            <div className="app-photo">
              {article.photoFileId && (
                // eslint-disable-next-line @next/next/no-img-element -- hinter der Anmeldung, nicht optimierbar
                <img src={`/api/foto/${id}?v=${article.photoFileId}`} alt={article.name} />
              )}
              {canManage && (
                <div className="app-actions">
                  <ArticlePhotoForm id={id} hasPhoto={Boolean(article.photoFileId)} />
                  {article.photoFileId && (
                    <ActionButton variant="quiet" action={removePhoto.bind(null, id)}>
                      Foto entfernen
                    </ActionButton>
                  )}
                </div>
              )}
            </div>
            <Facts
              items={[
                [
                  'Bestand',
                  <span key="stock">
                    <span className="cs-figure">{article.stock.toLocaleString('de-DE')}</span>
                    {article.defective > 0 && (
                      <span className="app-warning app-nowrap">
                        {' '}
                        davon {article.defective} defekt
                      </span>
                    )}
                  </span>,
                ],
                ['Mindestbestand', article.minStock],
                ['Gewerk', article.category],
                ['Lagerort', article.location ?? 'Noch keiner'],
                [dailyRentLabel(taxation), dailyPriceCents !== null && formatEuro(dailyPriceCents)],
                ['Beim Verleih', article.countedOnly && 'Nur nach Stückzahl'],
                ['Notiz', article.note],
              ]}
            />
          </div>

          <section className="app-section">
            <h2 className="cs-title-2">Frei pro Tag</h2>
            <FreeStrip from={day} {...free.get(id)!} />
            <Bookings bookings={orderList} today={day} />
          </section>

          {isQuantity && (
            <RepairSection
              user={user}
              target={{ type: 'article', id }}
              today={day}
              canReport={article.active}
            />
          )}

          {article.active &&
            (isQuantity ? (
              <DeadlineSection user={user} target={{ type: 'article', id }} today={day} />
            ) : (
              article.stock > 0 && <CoverageSection user={user} articleId={id} today={day} />
            ))}

          {isQuantity ? (
            <>
              {canManage && (
                <section className="app-section">
                  <h2 className="cs-title-2">Bestand ändern</h2>
                  <StockForm id={id} />
                  <Link
                    className="cs-button cs-button--quiet"
                    href={`/lager/etiketten?material=${id}`}
                  >
                    <Printer className="cs-icon" aria-hidden />
                    Etikett für das Regal drucken
                  </Link>
                </section>
              )}
              {article.cases.length > 0 && (
                <section className="app-section">
                  <h2 className="cs-title-2">In Cases</h2>
                  <ul className="app-full">
                    {article.cases.map((one) => (
                      <li key={one.id}>
                        <Link className="cs-row app-row-link" href={`/lager/cases/${one.id}`}>
                          <span className="cs-row__text cs-strong">{one.name}</span>
                          <span className="cs-row__value">{one.quantity} Stück</span>
                          <ChevronRight className="cs-icon" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          ) : (
            <section className="app-section">
              <div className="cs-bar app-full">
                <h2 className="cs-title-2">Geräte</h2>
                {canManage && (
                  <div className="cs-bar__group">
                    {article.stock > 0 && (
                      <Link
                        className="cs-button cs-button--quiet"
                        href={`/lager/etiketten?geraete=${id}`}
                      >
                        <Printer className="cs-icon" aria-hidden />
                        Etiketten drucken
                      </Link>
                    )}
                    <Link
                      className="cs-button cs-button--secondary"
                      href={`/lager/material/${id}/geraete`}
                    >
                      <Plus className="cs-icon" aria-hidden />
                      Geräte anlegen
                    </Link>
                  </div>
                )}
              </div>
              {article.devices.length === 0 && <p className="cs-muted">Noch keine Geräte.</p>}
              <ul className="app-full app-row-grid">
                {article.devices.map((device) => (
                  <li key={device.id}>
                    <Link className="cs-row app-row-link" href={`/lager/geraete/${device.id}`}>
                      <div className="cs-row__text">
                        <div className="cs-strong">{deviceNumber(device)}</div>
                        <div className="cs-small cs-muted app-changes">
                          {[device.serialNumber, device.case ?? device.location]
                            .filter(Boolean)
                            .join(', ') || 'Ohne Seriennummer'}
                        </div>
                      </div>
                      <Condition value={device.condition} />
                      <ChevronRight className="cs-icon" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="app-split__column">
          {showPrices && (
            <section className="app-section">
              <h2 className="cs-title-2">Mietpreis</h2>
              <PriceForm
                id={id}
                taxation={taxation}
                dailyPrice={euroInput(dailyPriceCents)}
                pricing={pricing}
              />
              {dailyPriceCents !== null && (
                <p className="cs-small cs-muted">
                  Macht je Stück {priceFor(1)} für 1 Tag, {priceFor(3)} für 3 Tage und {priceFor(7)}{' '}
                  für 7 Tage.
                </p>
              )}
            </section>
          )}

          <History entries={history} />

          {canManage && (
            <section className="app-section">
              <div className="app-actions">
                {article.active && (
                  <ConfirmButton
                    label="Auslisten"
                    question={`${article.name} auslisten?`}
                    confirm="Auslisten"
                    action={setArticleActive.bind(null, id, false)}
                  >
                    Das Material verschwindet aus Listen und Suche. Du findest es unter
                    „Ausgelistetes Material“ und kannst es dort wieder aufnehmen.
                  </ConfirmButton>
                )}
                {article.devices.length === 0 && article.cases.length === 0 && (
                  <ConfirmButton
                    label="Löschen"
                    question={`${article.name} löschen?`}
                    confirm="Löschen"
                    action={removeArticle.bind(null, id)}
                  >
                    Das lässt sich nicht rückgängig machen. Lösch nur, was versehentlich angelegt
                    wurde.
                  </ConfirmButton>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
