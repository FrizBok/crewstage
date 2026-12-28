import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { kindLabels } from '../../../../server/documents/model.ts';
import { documents } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { DraftView } from './draft-view.tsx';
import { FinishedView } from './finished-view.tsx';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const user = await requirePermission('deliveries:manage');
  const document = await documents.get(user, (await params).id);
  return { title: document ? `${kindLabels[document.kind]} ${document.title}` : 'Beleg' };
}

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('deliveries:manage');
  const { id } = await params;
  const document = await documents.get(user, id);
  if (!document) notFound();
  if (document.status !== 'draft') return <FinishedView user={user} document={document} />;
  const editing = await documents.editing(user, id);
  if (!editing) notFound();
  return <DraftView document={document} editing={editing} />;
}
