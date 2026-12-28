import { type Place, places } from '../../../../../server/stock/label-model.ts';

const areas: Record<Place, { x: number; y: number; width: number; height: number }> = {
  head: { x: 1, y: 1, width: 26, height: 4 },
  main: { x: 1, y: 6.5, width: 15, height: 6 },
  side: { x: 17.5, y: 6.5, width: 9.5, height: 6 },
  foot: { x: 1, y: 14, width: 26, height: 4 },
};

/** Kleines Etikett, auf dem ein Bereich hervorgehoben ist. */
export function PlacePlan({ place }: { place: Place }) {
  return (
    <svg className="label-plan" viewBox="0 0 28 19" aria-hidden>
      {places.map((one) => (
        <rect key={one} data-on={one === place || undefined} rx={1} {...areas[one]} />
      ))}
    </svg>
  );
}
