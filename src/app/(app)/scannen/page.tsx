import type { Metadata } from 'next';
import { requirePermission } from '../../../server/session.ts';
import { ScanForm } from './form.tsx';

export const metadata: Metadata = { title: 'Scannen' };

export default async function ScanPage() {
  await requirePermission('stock:read');
  return (
    <>
      <h1 className="cs-title-1">Scannen</h1>
      <ScanForm />
    </>
  );
}
