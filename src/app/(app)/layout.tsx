import type { ReactNode } from 'react';
import type { Area } from '../../components/navigation.tsx';
import { Shell } from '../../components/shell.tsx';
import { can } from '../../server/permissions.ts';
import { requireSession, requireUser } from '../../server/session.ts';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const { operator } = await requireSession();
  const personal: Area[] = ['profile'];
  if (can(user.role, 'users:read')) personal.unshift('settings');
  if (operator) personal.unshift('operator');
  return (
    <Shell main={['today']} personal={personal}>
      {children}
    </Shell>
  );
}
