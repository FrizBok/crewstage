import type { ReactNode } from 'react';
import { Tabs } from '../../../components/navigation.tsx';
import { can } from '../../../server/permissions.ts';
import { requirePermission } from '../../../server/session.ts';
import { operatorAreas, settingsAreas } from './areas.ts';

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const user = await requirePermission('users:read');
  const items = settingsAreas
    .filter((area) => can(user.role, area.permission))
    .map(({ href, label }) => ({ href, label }));
  if (user.isOperator) items.push(...operatorAreas);
  return (
    <>
      <h1 className="cs-title-1">Einstellungen</h1>
      {items.length > 1 && <Tabs items={items} />}
      {children}
    </>
  );
}
