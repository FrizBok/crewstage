import { redirect } from 'next/navigation';
import type { Area } from '../../components/navigation.tsx';
import { tabsFor } from '../../components/tabs.ts';
import type { Session } from '../../server/auth.ts';
import { can } from '../../server/permissions.ts';

/** Welche Bereiche jemand im Menü sieht, am PC und am Handy. */
export function areasFor({ user, operator }: Session) {
  if (!user) redirect('/betreiber');
  const main: Area[] = ['today'];
  if (can(user.roles, 'orders:read')) main.push('orders');
  if (can(user.roles, 'stock:read')) main.push('stock');
  const personal: Area[] = ['profile'];
  if (can(user.roles, 'users:read')) personal.unshift('settings');
  if (operator) personal.unshift('operator');
  // Am PC steht „Scannen“ im Lager selbst, dort hat kaum jemand eine Kamera zur Hand.
  const onPhone: Area[] = can(user.roles, 'stock:read') ? [...main, 'scan'] : main;
  return { main, personal, tabs: tabsFor(onPhone, personal) };
}
