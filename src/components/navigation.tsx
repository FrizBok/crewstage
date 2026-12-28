'use client';

import {
  ArchiveRestore,
  ArrowLeftRight,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  Ellipsis,
  FileText,
  Mail,
  Package,
  ScanLine,
  Settings,
  Timer,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** short: am Handy, wenn der ganze Name nicht in die Leiste passt. */
const areas = {
  today: { href: '/', label: 'Heute', Icon: CalendarDays },
  orders: { href: '/auftraege', label: 'Aufträge', Icon: ClipboardList },
  stock: { href: '/lager', label: 'Lager', Icon: Package },
  quotes: { href: '/angebote', label: 'Angebote', Icon: FileText },
  fleet: { href: '/fuhrpark', label: 'Fuhrpark', Icon: Truck },
  workshop: { href: '/werkstatt', label: 'Werkstatt', Icon: Wrench },
  deadlines: { href: '/fristen', label: 'Fristen', Icon: CalendarClock },
  staff: { href: '/personal', label: 'Personal', Icon: Users },
  hours: { href: '/stunden', label: 'Stunden', Icon: Timer },
  scan: { href: '/scannen', label: 'Scannen', Icon: ScanLine },
  /** Am Handy, wenn nicht alles in die Leiste passt. */
  more: { href: '/mehr', label: 'Mehr', Icon: Ellipsis },
  settings: { href: '/einstellungen', label: 'Einstellungen', Icon: Settings },
  profile: { href: '/profil', label: 'Profil', Icon: CircleUserRound },
  // Nur für den Betreiber: hin zu seinem Bereich und zurück zur eigenen Firma.
  operator: { href: '/betreiber', label: 'Betreiber', Icon: ArrowLeftRight },
  ownCompany: { href: '/', label: 'Meine Firma', short: 'Wechseln', Icon: ArrowLeftRight },
  companies: { href: '/betreiber/firmen', label: 'Firmen', Icon: Building2 },
  systemMail: { href: '/betreiber/versand', label: 'Versand', Icon: Mail },
  backup: { href: '/betreiber/sicherung', label: 'Sicherung', Icon: ArchiveRestore },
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
  const isIn = (item: Area) =>
    areas[item].href === '/' ? path === '/' : path.startsWith(areas[item].href);
  // Was in der Leiste fehlt, liegt unter „Mehr“.
  const isElsewhere = !items.some(isIn);
  return (
    <nav className={className} aria-label={label}>
      {items.map((item) => {
        const { href, label: name, Icon, ...rest } = areas[item];
        const text = className === 'cs-tabbar' && 'short' in rest ? rest.short : name;
        const isCurrent = isIn(item) || (item === 'more' && isElsewhere);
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

/** Unterseiten eines Bereichs. exact: gilt nur für genau diese Adresse, nicht für alles darunter. */
export function Tabs({
  label: ariaLabel,
  items,
}: {
  label: string;
  items: { href: string; label: string; exact?: boolean }[];
}) {
  const path = usePathname();
  return (
    <nav className="cs-filter app-tabs" aria-label={ariaLabel}>
      {items.map(({ href, label, exact }) => {
        const isCurrent = exact ? path === href : path.startsWith(href);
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

/** Die Liste hinter „Mehr“. */
export function AreaList({ items }: { items: Area[] }) {
  return (
    <ul>
      {items.map((item) => {
        const { href, label, Icon } = areas[item];
        return (
          <li key={href}>
            <Link className="cs-row app-row-link" href={href}>
              <Icon className="cs-icon" aria-hidden />
              <span className="cs-row__text cs-strong">{label}</span>
              <ChevronRight className="cs-icon" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
