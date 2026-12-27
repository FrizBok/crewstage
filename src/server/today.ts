import { timeZone } from './audit.ts';

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone });

/** Der heutige Tag in deutscher Zeit als JJJJ-MM-TT, wie ihn Datumsfelder brauchen. */
export const today = () => isoDay.format(new Date());
