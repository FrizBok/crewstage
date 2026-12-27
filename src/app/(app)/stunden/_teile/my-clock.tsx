import { formatShortDay, formatTime } from '../../../../server/dates.ts';
import { hours } from '../../../../server/runtime.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { Clock } from './clock.tsx';
import { purposeOptions } from './purposes.ts';

/** Die Uhr des angemeldeten Nutzers, auf „Heute“ und unter „Stunden“. */
export async function MyClock({
  user,
  today,
  showsLink = false,
}: {
  user: Actor;
  today: string;
  showsLink?: boolean;
}) {
  const running = await hours.running(user);
  const purposes = running ? [] : purposeOptions(await hours.purposes(user, today));
  const since =
    running &&
    [running.day !== today && formatShortDay(running.day, today), formatTime(running.start)]
      .filter(Boolean)
      .join(', ');
  return <Clock running={running} since={since ?? ''} purposes={purposes} showsLink={showsLink} />;
}
