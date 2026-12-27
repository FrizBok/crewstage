import type { Metadata } from 'next';
import { locations } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink, locationOptions } from '../../_teile/details.tsx';
import { CaseForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Case anlegen' };

export default async function NewCasePage() {
  const user = await requirePermission('stock:manage');
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager/cases">Cases</BackLink>
        <h1 className="cs-title-1">Case anlegen</h1>
      </div>
      <CaseForm locations={locationOptions(await locations.list(user))} />
    </>
  );
}
