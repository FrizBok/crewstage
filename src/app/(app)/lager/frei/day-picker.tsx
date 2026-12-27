'use client';

import { CalendarDays } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';

export function DayPicker({ day, min }: { day: string; min: string }) {
  const router = useRouter();
  const path = usePathname();
  return (
    <span className="cs-datetime app-day-picker">
      <input
        className="cs-input"
        type="date"
        aria-label="Ab welchem Tag"
        defaultValue={day}
        min={min}
        onChange={({ target }) => {
          // Beim Tippen ist das Datum zwischendurch unvollständig oder liegt in der Vergangenheit.
          if (!target.value || !target.validity.valid) return;
          const next = new URLSearchParams(location.search);
          next.set('ab', target.value);
          router.replace(`${path}?${next}`, { scroll: false });
        }}
      />
      <CalendarDays className="cs-icon" aria-hidden />
    </span>
  );
}
