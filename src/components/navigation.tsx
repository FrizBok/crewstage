'use client';

import {
  ArrowLeftRight,
  Building2,
  CalendarDays,
  CircleUserRound,
  Mail,
  Settings,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const areas = {
  today: { href: '/', label: 'Heute', Icon: CalendarDays },
  settings: { href: '/einstellungen', label: 'Einstellungen', Icon: Settings },
  profile: { href: '/profil', label: 'Profil', Icon: CircleUserRound },
  // Nur für den Betreiber: hin zu seinem Bereich und zurück zur eigenen Firma.
  operator: { href: '/betreiber', label: 'Betreiber', Icon: ArrowLeftRight },
  ownCompany: { href: '/', label: 'Meine Firma', Icon: ArrowLeftRight },
  companies: { href: '/betreiber/firmen', label: 'Firmen', Icon: Building2 },
  systemMail: { href: '/betreiber/versand', label: 'Versand', Icon: Mail },
  operatorProfile: { href: '/betreiber/profil', label: 'Profil', Icon: CircleUserRound },
} as const;

export type Area = keyof typeof areas;

/** Zeigt nur, was es gibt und die Rolle sehen darf. Neue Module kommen in ihrer Phase dazu. */
export function Navigation({
  items,
  label,
  className,
}: {
  items: Area[];
  label: string;
  className: 'cs-nav' | 'cs-tabbar';
}) {
  const path = usePathname();
  return (
    <nav className={className} aria-label={label}>
      {items.map((item) => {
        const { href, label: text, Icon } = areas[item];
        const isCurrent = href === '/' ? path === '/' : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={isCurrent ? 'page' : undefined}>
            <Icon className="cs-icon" aria-hidden />
            {text}
          </Link>
        );
      })}
    </nav>
  );
}

const scrollIntoView = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

export function Tabs({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="cs-filter app-tabs" aria-label="Einstellungen">
      {items.map(({ href, label }) => {
        const isCurrent = path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? 'page' : undefined}
            // Am Handy passt die Leiste nicht ganz ins Bild.
            ref={isCurrent ? scrollIntoView : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
