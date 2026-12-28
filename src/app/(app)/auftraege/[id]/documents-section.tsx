import { Plus } from 'lucide-react';
import Link from 'next/link';
import { ActionButton } from '../../../../components/confirm.tsx';
import type { DocumentSummary } from '../../../../server/documents/documents.ts';
import { type DocumentKind, kindLabels } from '../../../../server/documents/model.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { DocumentStatusText } from '../../angebote/_teile/status.tsx';
import { createDocument } from '../../angebote/actions.ts';

/** Belege am Auftrag und Knöpfe für neue. kinds: was die Rolle anlegen darf. */
export function DocumentsSection({
  orderId,
  documents,
  kinds,
}: {
  orderId: string;
  documents: DocumentSummary[];
  kinds: DocumentKind[];
}) {
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Belege</h2>
      {documents.length > 0 ? (
        <ul className="app-full">
          {documents.map((one) => (
            <li key={one.id}>
              <Link className="cs-row app-row-link" href={`/angebote/${one.id}`}>
                <span className="cs-row__text">
                  <span className="cs-strong doc-block">{kindLabels[one.kind]}</span>
                  <span className="cs-small cs-muted">
                    {[one.title, one.totalCents !== null && formatEuro(one.totalCents)]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                <DocumentStatusText {...one} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cs-muted">Noch keine.</p>
      )}
      {kinds.length > 0 && (
        <div className="app-actions">
          {kinds.map((kind) => (
            <ActionButton key={kind} action={createDocument.bind(null, orderId, kind)}>
              <Plus className="cs-icon" aria-hidden />
              {kindLabels[kind]}
            </ActionButton>
          ))}
        </div>
      )}
    </section>
  );
}
