import Link from 'next/link';
import type { CrewMember } from '../../../../server/orders/crew.ts';
import type { Shortage } from '../../../../server/orders/demand.ts';
import { Overbooked } from './status.tsx';

/** Wer eingeplant ist und wofür. */
export function CrewList({
  crew,
  shortages,
  canOpen,
}: {
  crew: CrewMember[];
  shortages: Shortage[];
  /** Die Seite der Person sehen nur Chef und Büro. */
  canOpen: boolean;
}) {
  return (
    <ul className="app-pack app-full">
      {crew.map((one) => {
        const short = shortages.some((item) => item.type === 'person' && item.id === one.id);
        return (
          <li className="cs-row" key={one.id}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">
                {canOpen ? (
                  <Link className="app-plain-link" href={`/personal/${one.id}`}>
                    {one.name}
                  </Link>
                ) : (
                  one.name
                )}
              </div>
              {short && <Overbooked>Nicht frei</Overbooked>}
            </div>
            {one.job && <span className="cs-row__value app-changes">{one.job}</span>}
          </li>
        );
      })}
    </ul>
  );
}
