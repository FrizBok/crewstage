import type { Area } from './navigation.tsx';

const maxTabs = 5;

/** Die Leiste am Handy hat höchstens fünf Punkte. Was nicht passt, liegt unter „Mehr“. */
export const tabsFor = (main: Area[], personal: Area[]): Area[] =>
  main.length + personal.length > maxTabs ? [...main, 'more'] : [...main, ...personal];
