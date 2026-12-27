import type { Area } from './navigation.tsx';

const maxTabs = 5;

/** Die Leiste am Handy hat höchstens fünf Punkte. Was nicht passt, liegt unter „Mehr“. */
export function tabsFor(areas: Area[]): { tabs: Area[]; rest: Area[] } {
  if (areas.length <= maxTabs) return { tabs: areas, rest: [] };
  return { tabs: [...areas.slice(0, maxTabs - 1), 'more'], rest: areas.slice(maxTabs - 1) };
}
