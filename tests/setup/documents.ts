import type {
  DocumentContent,
  DocumentKind,
  Group,
  Item,
} from '../../src/server/documents/model.ts';
import { startTemplate, startTexts } from '../../src/server/documents/model.ts';

let count = 0;

export const item = (more: Partial<Item> = {}): Item => ({
  id: `item-${(count += 1)}`,
  source: null,
  name: 'Position',
  description: '',
  quantity: 1,
  unit: 'piece',
  priceCents: 100_00,
  days: null,
  factor: 1,
  usesScale: false,
  discount: 0,
  isOptional: false,
  ...more,
});

export const group = (name: string, ...items: Item[]): Group => ({
  id: `group-${(count += 1)}`,
  name,
  items,
});

export const contentOf = (
  groups: Group[],
  more: Partial<DocumentContent> = {},
  kind: DocumentKind = 'quote',
): DocumentContent => ({
  groups,
  discount: 0,
  texts: startTexts(startTemplate.texts, kind),
  orderDays: 1,
  ...more,
});
