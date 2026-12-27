import type { Target } from '../../../../server/deadlines/deadlines.ts';
import type { DeadlineTarget } from '../../../../server/deadlines/kinds.ts';
import type { DeadlineGroup, DeadlineRow } from '../../../../server/deadlines/rows.ts';
import { can } from '../../../../server/permissions.ts';
import type { Actor } from '../../../../server/stock/shared.ts';

/** Die Seite dessen, woran eine Frist hängt. */
export const targetHref = ({ type, id }: { type: DeadlineTarget; id: string }) =>
  ({
    vehicle: '/fuhrpark',
    device: '/lager/geraete',
    article: '/lager/material',
    person: '/personal',
  })[type] + `/${id}`;

/** Fristen einer Person ändert nur, wer Personal verwaltet. */
export const canManageDeadline = ({ roles }: Pick<Actor, 'roles'>, type: DeadlineTarget) =>
  can(roles, 'deadlines:manage') && (type !== 'person' || can(roles, 'staff:manage'));

/** Mehrere gleiche Geräte führen zu ihrem Material. */
export const groupHref = ({ items, type, targetId, articleId }: DeadlineGroup) =>
  items.length > 1
    ? targetHref({ type: 'article', id: articleId! })
    : targetHref({ type, id: targetId });

/** Von wo aus jemand etwas abhakt: aus der Fristenliste, vom Material oder vom Teil selbst. */
export type CheckOrigin = 'liste' | 'material' | null;

export const originHref = (
  from: CheckOrigin,
  { type, targetId, articleId }: Pick<DeadlineRow, 'type' | 'targetId' | 'articleId'>,
) =>
  from === 'liste'
    ? '/fristen'
    : from === 'material' && articleId
      ? targetHref({ type: 'article', id: articleId })
      : targetHref({ type, id: targetId });

/** So steht das Ziel in der Adresse von „Frist anlegen“. */
export const targetParams = {
  vehicle: 'fahrzeug',
  device: 'geraet',
  article: 'material',
  person: 'person',
} as const;

export function targetFrom(query: Record<string, string | string[] | undefined>): Target | null {
  for (const [type, param] of Object.entries(targetParams)) {
    const id = query[param];
    if (typeof id === 'string') return { type: type as DeadlineTarget, id };
  }
  return null;
}
