import { Copy, Download, FileText, Send, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { ActionButton } from '../../../../components/confirm.tsx';
import { Paper } from '../../../../components/paper.tsx';
import { documentStatusLabels } from '../../../../server/audit-texts.ts';
import { timeZone } from '../../../../server/audit.ts';
import { formatDay } from '../../../../server/dates.ts';
import type { DocumentDetails } from '../../../../server/documents/documents.ts';
import { kindLabels } from '../../../../server/documents/model.ts';
import { audit, documents } from '../../../../server/runtime.ts';
import { tenantOf } from '../../../../server/session.ts';
import type { CurrentUser } from '../../../../server/auth.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { vatPercent } from '../../../../server/taxation.ts';
import { today } from '../../../../server/today.ts';
import { BackLink, Facts, History } from '../../lager/_teile/details.tsx';
import { DocumentStatusText } from '../_teile/status.tsx';
import { acceptQuote, createVersion, reopenQuote } from '../actions.ts';
import { DeclineButton } from './decline-button.tsx';

const moment = new Intl.DateTimeFormat('de-DE', {
  timeZone,
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Ein fertiger Beleg: links das Papier, rechts was man damit tun kann. */
export async function FinishedView({
  user,
  document,
}: {
  user: CurrentUser;
  document: DocumentDetails;
}) {
  const { id, kind, title, status, order, customer, totals, versions, confirmation, quote } =
    document;
  const [pages, history] = await Promise.all([
    documents.pages(user, id),
    audit.history(tenantOf(user), 'documents', id, ['content', 'revision', 'pages_file_id']),
  ]);
  // Was am Inhalt geändert wurde, steht nicht im Verlauf, nur wann etwas mit dem Beleg geschah.
  const steps = history.filter(
    (one) => one.action !== 'update' || Object.keys(one.newValues).length > 0,
  );
  const day = today();
  const label = kindLabels[kind];
  const isSent = document.sentAt !== null;
  const isOpenQuote = kind === 'quote' && status === 'issued';
  const isCurrent = status !== 'replaced';
  const newest = versions[0]!;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${order.id}`}>{order.name}</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">
              {label} {title}
            </h1>
            <DocumentStatusText status={status} isSent={isSent} isExpired={document.isExpired} />
          </div>
          <div className="cs-bar__group">
            <a
              className="cs-button cs-button--secondary"
              href={`/api/belege/${id}/pdf?laden=1`}
              download
            >
              <Download className="cs-icon" aria-hidden />
              PDF
            </a>
            {isCurrent && (
              <Link
                className={`cs-button cs-button--${isSent || status === 'accepted' ? 'secondary' : 'primary'}`}
                href={`/angebote/${id}/senden`}
              >
                <Send className="cs-icon" aria-hidden />
                {isSent ? 'Noch einmal senden' : 'Per E-Mail senden'}
              </Link>
            )}
          </div>
        </div>
      </div>
      {newest.id !== id && (
        <div className="cs-notice">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text">
            {newest.status === 'draft'
              ? `Version ${newest.version} ist in Arbeit. Bis sie fertig ist, gilt diese hier.`
              : 'Es gibt eine neuere Version.'}
          </p>
          <Link className="cs-button cs-button--secondary" href={`/angebote/${newest.id}`}>
            Version {newest.version} öffnen
          </Link>
        </div>
      )}
      <div className="app-split doc-finished">
        <div className="app-split__column doc-finished__paper">
          {pages && <Paper pages={pages} label={`${label} ${title}`} />}
        </div>
        <div className="app-split__column doc-finished__side">
          {isOpenQuote && (
            <section className="app-section">
              <h2 className="cs-title-2">Was sagt der Kunde?</h2>
              {document.isExpired && (
                <p className="cs-muted">Die Frist ist vorbei. Annehmen geht trotzdem.</p>
              )}
              <div className="app-actions">
                <ActionButton variant="primary" action={acceptQuote.bind(null, id)}>
                  Angenommen
                </ActionButton>
                <DeclineButton id={id} canCancelOrder={order.status === 'tentative'} />
              </div>
              <p className="cs-small cs-muted">
                Bei „Angenommen“ wird der Auftrag fest gebucht, und die Auftragsbestätigung liegt
                als Entwurf bereit.
              </p>
            </section>
          )}
          {confirmation && status === 'accepted' && (
            <section className="app-section">
              <h2 className="cs-title-2">Auftragsbestätigung</h2>
              <Link
                className={`cs-button cs-button--${confirmation.status === 'draft' ? 'primary' : 'secondary'}`}
                href={`/angebote/${confirmation.id}`}
              >
                <FileText className="cs-icon" aria-hidden />
                {confirmation.status === 'draft'
                  ? 'Entwurf öffnen'
                  : `${confirmation.title} öffnen`}
              </Link>
            </section>
          )}
          <section className="app-section">
            <h2 className="cs-title-2">Angaben</h2>
            <Facts
              items={[
                [
                  'Auftrag',
                  <Link key="order" className="app-link" href={`/auftraege/${order.id}`}>
                    {order.name}
                  </Link>,
                ],
                ['Kunde', customer?.name],
                ['Fertiggestellt', document.issuedOn && formatDay(document.issuedOn, day)],
                ['Gültig bis', document.validUntil && formatDay(document.validUntil, day)],
                ['Gesamtbetrag', totals && formatEuro(totals.totalCents)],
                [
                  'Umsatzsteuer',
                  totals &&
                    (document.taxation === 'standard'
                      ? `${vatPercent.standard} %, ${formatEuro(totals.vatCents)}`
                      : 'Keine, Kleinunternehmer'),
                ],
                [
                  'Gesendet',
                  document.sentAt && `${moment.format(document.sentAt)} Uhr\nan ${document.sentTo}`,
                ],
                [
                  status === 'declined' ? 'Abgelehnt' : 'Angenommen',
                  document.decidedOn && formatDay(document.decidedOn, day),
                ],
                [
                  'Zum Angebot',
                  quote && (
                    <Link key="quote" className="app-link" href={`/angebote/${quote.id}`}>
                      {quote.title}
                    </Link>
                  ),
                ],
              ]}
            />
            <div className="app-actions">
              {isCurrent && status !== 'accepted' && newest.id === id && (
                <ActionButton action={createVersion.bind(null, id)}>
                  <Copy className="cs-icon" aria-hidden />
                  Neue Version
                </ActionButton>
              )}
              {(status === 'accepted' || status === 'declined') && (
                <ActionButton variant="quiet" action={reopenQuote.bind(null, id)}>
                  {status === 'accepted' ? 'Annahme zurücknehmen' : 'Ablehnung zurücknehmen'}
                </ActionButton>
              )}
            </div>
          </section>
          {versions.length > 1 && (
            <section className="app-section">
              <h2 className="cs-title-2">Versionen</h2>
              <ul className="app-full">
                {versions.map((one) => (
                  <li key={one.id}>
                    <Link
                      className="cs-row app-row-link"
                      href={`/angebote/${one.id}`}
                      aria-current={one.id === id ? 'page' : undefined}
                    >
                      <span className="cs-row__text cs-strong">Version {one.version}</span>
                      <span className="cs-muted">{documentStatusLabels[one.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <History entries={steps} />
        </div>
      </div>
    </>
  );
}
