import { notFound, redirect } from 'next/navigation';
import { lookup } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { codeIn } from '../../../../server/stock/codes.ts';
import { stockPath } from '../../../../server/stock/paths.ts';

/** Adresse im QR-Code. So führt auch die normale Kamera des Handys zum richtigen Teil. */
export default async function LabelPage({ params }: { params: Promise<{ code: string }> }) {
  const user = await requirePermission('stock:read');
  const code = codeIn((await params).code);
  const found = code && (await lookup.find(user, code));
  if (!found) notFound();
  redirect(stockPath(found));
}
