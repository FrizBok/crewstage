import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { team } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { AccessSection, UserForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Nutzer bearbeiten' };

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const chef = await requirePermission('users:manage');
  const { id } = await params;
  const member = (await team.list(chef)).find((candidate) => candidate.id === id);
  if (!member) notFound();
  const isSelf = member.id === chef.id;
  return (
    <>
      <div className="app-head">
        <Link className="cs-button cs-button--quiet app-back" href="/einstellungen/nutzer">
          <ArrowLeft className="cs-icon" aria-hidden />
          Alle Nutzer
        </Link>
        <h2 className="cs-title-2">{member.name}</h2>
      </div>
      <div className="app-columns">
        <section className="app-section">
          <UserForm member={member} isSelf={isSelf} />
        </section>
        {!isSelf && <AccessSection member={member} />}
      </div>
    </>
  );
}
