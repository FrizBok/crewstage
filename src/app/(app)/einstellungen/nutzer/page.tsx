import { ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { roleNames, statusLabels } from '../../../../components/roles.ts';
import { can } from '../../../../server/permissions.ts';
import { team } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import type { TeamMember } from '../../../../server/users.ts';

export const metadata: Metadata = { title: 'Nutzer' };

export default async function UsersPage() {
  const user = await requirePermission('users:read');
  const members = await team.list(user);
  const canManage = can(user.roles, 'users:manage');
  return (
    <section>
      <div className="cs-bar">
        <h2 className="cs-title-2">Nutzer</h2>
        {canManage && (
          <Link className="cs-button cs-button--primary" href="/einstellungen/nutzer/neu">
            <Plus className="cs-icon" aria-hidden />
            Person einladen
          </Link>
        )}
      </div>
      <ul>
        {members.map((member) => (
          <li key={member.id}>
            <Row member={member} href={canManage ? `/einstellungen/nutzer/${member.id}` : null} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({ member, href }: { member: TeamMember; href: string | null }): ReactNode {
  const content = (
    <>
      <div className="cs-row__text app-row__columns">
        <div className="cs-strong">{member.name}</div>
        <div className="cs-small cs-muted app-changes">{member.email}</div>
      </div>
      <div className="app-row__meta app-row__meta--columns">
        <span>{roleNames(member.roles)}</span>
        <span className="cs-small cs-muted">{statusLabels[member.status]}</span>
      </div>
      {href && <ChevronRight className="cs-icon" aria-hidden />}
    </>
  );
  return href ? (
    <Link className="cs-row app-row-link" href={href}>
      {content}
    </Link>
  ) : (
    <div className="cs-row">{content}</div>
  );
}
