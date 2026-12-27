import type { Role } from '../server/permissions.ts';
import type { UserStatus } from '../server/users.ts';

export const roleLabels: Record<Role, string> = {
  chef: 'Chef',
  buero: 'Büro',
  lager: 'Lager',
  techniker: 'Techniker',
};

export const roleOptions = Object.entries(roleLabels).map(([value, label]) => ({ value, label }));

export const statusLabels: Record<UserStatus, string> = {
  active: 'Aktiv',
  invited: 'Eingeladen',
  blocked: 'Gesperrt',
};
