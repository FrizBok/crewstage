import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fileName } from '../../../../../server/documents/documents.ts';
import { greeting } from '../../../../../server/documents/facts.ts';
import { kindLabels } from '../../../../../server/documents/model.ts';
import { company, documents, mail } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { BackLink, Facts } from '../../../lager/_teile/details.tsx';
import { SendForm } from './form.tsx';

export const metadata: Metadata = { title: 'Beleg senden' };

export default async function SendPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('deliveries:manage');
  const { id } = await params;
  const document = await documents.get(user, id);
  if (!document || document.status === 'draft' || document.status === 'replaced') notFound();
  const [{ sender, own }, { name, email }] = await Promise.all([
    mail.company.settings(tenantOf(user)),
    company.get(tenantOf(user)),
  ]);
  const { customer, kind, title } = document;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/angebote/${id}`}>
          {kindLabels[kind]} {title}
        </BackLink>
        <h1 className="cs-title-1">Per E-Mail senden</h1>
      </div>
      <div className="app-columns">
        <section className="app-section">
          <h2 className="cs-title-2">Empfänger</h2>
          <SendForm id={id} to={customer?.email ?? ''} greeting={greeting(customer)} />
        </section>
        <section className="app-section">
          <h2 className="cs-title-2">Was rausgeht</h2>
          <Facts
            items={[
              ['Anhang', fileName(document)],
              [
                'Absender',
                sender === 'own' && own
                  ? `${own.fromName || name}, ${own.fromAddress}`
                  : `${name}, über CrewStage`,
              ],
              ['Antworten gehen an', email || 'noch keine Adresse in den Firmendaten'],
            ]}
          />
          <p className="cs-small cs-muted app-text">
            In der E-Mail stehen euer Logo, die Eckdaten vom Beleg und ein kurzer Text. Ob sie über
            CrewStage oder euer eigenes Postfach geht, legt der Chef in den Einstellungen unter
            „E-Mail“ fest.
          </p>
        </section>
      </div>
    </>
  );
}
