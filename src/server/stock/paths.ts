import type { Found } from './lookup.ts';

const folders = { device: 'geraete', case: 'cases', article: 'material' };

/** Seite zu einem gefundenen Teil. */
export const stockPath = ({ type, id }: Found) => `/lager/${folders[type]}/${id}`;
