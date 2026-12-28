import type { Metadata } from 'next';
import { company } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { CompanyForm, LogoForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Firma' };

export default async function CompanyPage() {
  const chef = await requirePermission('company:update');
  const { logoFileId, ...own } = await company.get(tenantOf(chef));
  const { name, street, postalCode, city, email, phone, shortCode, tagPattern, taxation } = own;
  return (
    <div className="app-columns">
      <section className="app-section">
        <h2 className="cs-title-2">Firma</h2>
        <CompanyForm
          company={{
            name,
            street,
            postalCode,
            city,
            email,
            phone,
            shortCode,
            tagPattern,
            taxation,
          }}
        />
      </section>
      <section className="app-section">
        <h2 className="cs-title-2">Logo</h2>
        <LogoForm logoUrl={logoFileId && `/api/logo/${logoFileId}`} />
      </section>
    </div>
  );
}
