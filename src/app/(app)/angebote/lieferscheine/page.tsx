import type { Metadata } from 'next';
import { requirePermission } from '../../../../server/session.ts';
import { DocumentPage, type DocumentSearch } from '../_teile/document-page.tsx';

export const metadata: Metadata = { title: 'Lieferscheine' };

export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<DocumentSearch>;
}) {
  const user = await requirePermission('deliveries:manage');
  return <DocumentPage user={user} kind="delivery" searchParams={searchParams} />;
}
