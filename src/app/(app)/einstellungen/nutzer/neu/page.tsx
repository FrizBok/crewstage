import type { Metadata } from 'next';
import { requirePermission } from '../../../../../server/session.ts';
import { InviteForm } from './form.tsx';

export const metadata: Metadata = { title: 'Person einladen' };

export default async function InvitePage() {
  await requirePermission('users:manage');
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Person einladen</h2>
      <InviteForm />
    </section>
  );
}
