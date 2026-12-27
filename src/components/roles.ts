import type { Role } from '../server/permissions.ts';
import type { UserStatus } from '../server/users.ts';

export const roleLabels: Record<Role, string> = {
  chef: 'Chef',
  buero: 'Büro',
  lager: 'Lager',
  techniker: 'Techniker',
};

export const roleOptions = (Object.keys(roleLabels) as Role[]).map((value) => ({
  value,
  label: roleLabels[value],
}));

const list = new Intl.ListFormat('de-DE');

/** „Lager und Techniker“, immer in derselben Reihenfolge. */
export function roleNames(roles: readonly Role[]): string {
  return list.format(roleOptions.filter(({ value }) => roles.includes(value)).map((r) => r.label));
}

export const statusLabels: Record<UserStatus, string> = {
  active: 'Aktiv',
  invited: 'Eingeladen',
  blocked: 'Gesperrt',
};
