import type { ReactNode } from 'react';
import { Logo } from '../../components/logo.tsx';

export default function EntryLayout({ children }: { children: ReactNode }) {
  return (
    <main className="app-entry">
      <div className="app-entry__inner">
        <Logo />
        {children}
      </div>
    </main>
  );
}
