import { ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { fonts, looks } from '../../../../server/documents/model.ts';
import { templates } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { DocumentsHeader } from '../_teile/header.tsx';

export const metadata: Metadata = { title: 'Vorlagen' };

export default async function TemplatesPage() {
  const user = await requirePermission('templates:manage');
  const list = await templates.list(user);
  return (
    <>
      <DocumentsHeader user={user}>
        <Link className="cs-button cs-button--primary" href="/angebote/vorlagen/neu">
          <Plus className="cs-icon" aria-hidden />
          Vorlage anlegen
        </Link>
      </DocumentsHeader>
      <p className="cs-muted app-text">
        Eine Vorlage bestimmt, wie Angebot, Auftragsbestätigung und Lieferschein aussehen: Logo,
        Farben, Schrift, Texte und was darauf steht. Neue Belege beginnen mit dem Standard.
      </p>
      <ul className="app-row-grid">
        {list.map(({ id, name, isDefault, layout }) => (
          <li key={id}>
            <Link className="cs-row app-row-link" href={`/angebote/vorlagen/${id}`}>
              <span className="doc-swatch" style={{ background: layout.accent }} aria-hidden />
              <span className="cs-row__text">
                <span className="cs-strong">{name}</span>
                <span className="cs-small cs-muted doc-block">
                  {[isDefault && 'Standard', looks[layout.look], fonts[layout.font]]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              <ChevronRight className="cs-icon" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="app-actions">
        <Link className="cs-button cs-button--quiet app-back" href="/einstellungen/belege">
          Firmenangaben und Nummern für Belege
        </Link>
      </div>
    </>
  );
}
