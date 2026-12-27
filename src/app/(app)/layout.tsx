import type { ReactNode } from 'react';
import { Logo } from '../../components/logo.tsx';
import { type Area, Navigation } from '../../components/navigation.tsx';
import { can } from '../../server/permissions.ts';
import { requireUser } from '../../server/session.ts';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const personal: Area[] = can(user.role, 'users:read') ? ['settings', 'profile'] : ['profile'];
  return (
    <div className="cs-shell app-shell">
      <aside className="cs-shell__side">
        <Logo />
        <Navigation className="cs-nav" label="Hauptmenü" items={['today']} />
        <Navigation className="cs-nav" label="Einstellungen und Profil" items={personal} />
      </aside>
      <main className="cs-shell__main">
        <div className="app-topbar">
          <Logo />
        </div>
        <div className="app-main">{children}</div>
      </main>
      <Navigation className="cs-tabbar" label="Hauptmenü" items={['today', ...personal]} />
    </div>
  );
}
