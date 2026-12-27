import type { Target } from '../../../../server/deadlines/deadlines.ts';
import type { DeadlineTarget } from '../../../../server/deadlines/kinds.ts';
import type { DeadlineGroup } from '../../../../server/deadlines/rows.ts';

/** Die Seite dessen, woran eine Frist hängt. */
export const targetHref = ({ type, id }: { type: DeadlineTarget; id: string }) =>
  ({ vehicle: '/fuhrpark', device: '/lager/geraete', article: '/lager/material' })[type] + `/${id}`;

/** Mehrere gleiche Geräte führen zu ihrem Material. */
export const groupHref = ({ items, type, targetId, articleId }: DeadlineGroup) =>
  items.length > 1
    ? targetHref({ type: 'article', id: articleId! })
    : targetHref({ type, id: targetId });

/** So steht das Ziel in der Adresse von „Frist anlegen“. */
export const targetParams = { vehicle: 'fahrzeug', device: 'geraet', article: 'material' } as const;

export function targetFrom(query: Record<string, string | string[] | undefined>): Target | null {
  for (const [type, param] of Object.entries(targetParams)) {
    const id = query[param];
    if (typeof id === 'string') return { type: type as DeadlineTarget, id };
  }
  return null;
}
