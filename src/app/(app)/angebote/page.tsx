import type { Metadata } from 'next';
import { requirePermission } from '../../../server/session.ts';
import { DocumentPage, type DocumentSearch } from './_teile/document-page.tsx';

export const metadata: Metadata = { title: 'Angebote' };

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<DocumentSearch>;
}) {
  const user = await requirePermission('quotes:manage');
  return <DocumentPage user={user} kind="quote" searchParams={searchParams} />;
}
