import type { Metadata } from 'next';
import { company, numbers } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { LegalForm, NumbersForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Belege' };

export default async function DocumentSettingsPage() {
  const chef = await requirePermission('company:update');
  const [own, ranges] = await Promise.all([company.get(tenantOf(chef)), numbers.get(chef)]);
  const { owners, registerEntry, taxNumber, vatId, website, bankName, iban, bic } = own;
  return (
    <div className="app-columns">
      <section className="app-section">
        <h2 className="cs-title-2">Fußzeile der Belege</h2>
        <p className="cs-muted app-text">
          Name, Anschrift, Telefon und E-Mail kommen aus „Firma“. Was hier leer bleibt, steht nicht
          auf dem Beleg.
        </p>
        <LegalForm
          company={{ owners, registerEntry, taxNumber, vatId, website, bankName, iban, bic }}
        />
      </section>
      <section className="app-section">
        <h2 className="cs-title-2">Nummern</h2>
        <p className="cs-muted app-text">
          {'{nr}'} ist die laufende Nummer, {'{jahr}'} das Jahr. Mit Jahr beginnt die Zählung jedes
          Jahr wieder bei 1.
        </p>
        <NumbersForm ranges={ranges} />
      </section>
    </div>
  );
}
