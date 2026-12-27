import type { ReactNode } from 'react';
import { Logo } from './logo.tsx';
import { type Area, Navigation } from './navigation.tsx';

/** Seitengerüst: am PC Menü links, am Handy Leiste unten. */
export function Shell({
  main,
  personal,
  tabs = [...main, ...personal],
  label,
  children,
}: {
  main: Area[];
  personal: Area[];
  /** Leiste am Handy, falls sie vom Menü am PC abweicht. */
  tabs?: Area[];
  /** Steht unter dem Logo, wenn man sich nicht in einer Firma befindet. */
  label?: string;
  children: ReactNode;
}) {
  const brand = (
    <div>
      <Logo />
      {label && <p className="app-brand__label cs-small cs-muted">{label}</p>}
    </div>
  );
  return (
    <div className="cs-shell app-shell">
      <aside className="cs-shell__side">
        {brand}
        <Navigation className="cs-nav" label="Hauptmenü" items={main} />
        <Navigation className="cs-nav" label="Persönliches" items={personal} />
      </aside>
      <main className="cs-shell__main">
        <div className="app-topbar">{brand}</div>
        <div className="app-main">{children}</div>
      </main>
      <Navigation className="cs-tabbar" label="Hauptmenü" items={tabs} />
    </div>
  );
}
