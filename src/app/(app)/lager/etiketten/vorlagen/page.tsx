import type { Metadata } from 'next';
import { baseUrl } from '../../../../../server/base-url.ts';
import { can } from '../../../../../server/permissions.ts';
import { company, labelTemplates } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { BackLink } from '../../_teile/details.tsx';
import { LabelEditor } from './editor.tsx';

export const metadata: Metadata = { title: 'Etiketten-Vorlagen' };

export default async function LabelTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ vorlage?: string | string[] }>;
}) {
  const user = await requirePermission('stock:manage');
  const { vorlage } = await searchParams;
  const [setup, { name, phone, logoFileId, shortCode }] = await Promise.all([
    labelTemplates.get(user),
    company.get(tenantOf(user)),
  ]);
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager/etiketten">Etiketten</BackLink>
        <h1 className="cs-title-1">Etiketten-Vorlagen</h1>
      </div>
      <LabelEditor
        setup={setup}
        firstId={typeof vorlage === 'string' ? vorlage : null}
        sender={{ name, phone, logoUrl: logoFileId && `/api/logo/${logoFileId}` }}
        shortCode={shortCode || 'ABC'}
        address={baseUrl()}
        canEditCompany={can(user.roles, 'company:update')}
      />
    </>
  );
}
