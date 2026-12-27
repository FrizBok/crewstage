import Link from 'next/link';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import type { DocumentDetails, DocumentEditing } from '../../../../server/documents/documents.ts';
import { kindLabels } from '../../../../server/documents/model.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { DocumentStatusText } from '../_teile/status.tsx';
import { removeDraft } from '../actions.ts';
import { DocumentEditor } from './editor.tsx';

export function DraftView({
  document,
  editing,
}: {
  document: DocumentDetails;
  editing: DocumentEditing;
}) {
  const { id, kind, title, order, customer, version } = document;
  const label = kindLabels[kind];
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${order.id}`}>{order.name}</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">
              {label} {title}
            </h1>
            <DocumentStatusText status="draft" isSent={false} isExpired={false} />
          </div>
          <div className="cs-bar__group">
            <ConfirmButton
              label="Entwurf löschen"
              question={`${label} ${title} löschen?`}
              confirm="Löschen"
              action={removeDraft.bind(null, id)}
            >
              Der Entwurf ist dann weg, das lässt sich nicht rückgängig machen.
              {version > 1 && ' Die Version davor bleibt.'}
            </ConfirmButton>
          </div>
        </div>
        <p className="cs-muted">
          {customer ? (
            <>
              Für {customer.name}
              {customer.contact && `, ${customer.contact}`}
            </>
          ) : (
            <>
              Der Auftrag hat noch keinen Kunden.{' '}
              <Link className="app-link" href={`/auftraege/${order.id}/bearbeiten`}>
                Kunde eintragen
              </Link>
            </>
          )}
        </p>
      </div>
      <DocumentEditor
        // Nach dem Abgleich oder einem anderen Beleg beginnt der Editor neu.
        key={id}
        document={{
          id,
          kind,
          title,
          revision: document.revision,
          taxation: document.taxation,
          differsFromCompany: document.differsFromCompany,
          content: document.content,
          templateId: document.templateId,
          userId: document.userId,
          validUntil: document.validUntil,
        }}
        templates={document.templates}
        blockers={document.blockers}
        notes={document.notes}
        shortages={document.shortages}
        editing={editing}
      />
    </>
  );
}
