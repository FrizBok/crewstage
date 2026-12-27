import type { RepairTarget } from '../../../../server/workshop/blocking.ts';
import { targetParams } from '../../fristen/_teile/links.ts';

/** Melden für ein bestimmtes Teil. auftrag: wobei es kaputtging. frist: welche Prüfung ansteht oder nicht bestanden ist. */
export const reportHref = (
  { type, id }: RepairTarget,
  more: { auftrag?: string; frist?: string; ergebnis?: 'durchgefallen'; von?: 'ruecknahme' } = {},
) => `/werkstatt/neu?${new URLSearchParams({ [targetParams[type]]: id, ...more })}`;

export const repairPhotoHref = (repair: { id: string; photoFileId: string | null }) =>
  `/api/datei/werkstattfoto/${repair.id}?v=${repair.photoFileId}`;
