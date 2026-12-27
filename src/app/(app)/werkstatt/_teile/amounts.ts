import { formatEuro } from '../../../../server/stock/amounts.ts';

/** „1:30 Std.“ */
export const formatMinutes = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} Std.`;

/** „80,00 €, 1:30 Std.“, leer, solange nichts eingetragen ist. */
export const effortOf = ({
  costCents,
  minutes,
}: {
  costCents: number | null;
  minutes: number | null;
}) =>
  [costCents && formatEuro(costCents), minutes && formatMinutes(minutes)]
    .filter(Boolean)
    .join(', ');
