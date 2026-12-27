'use client';

import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';

/** Suche und Auswahl stehen in der Adresse. So führt „Zurück“ wieder zur selben Liste. */
export function UrlFilter({
  search,
  choice,
}: {
  search: { label: string; placeholder: string };
  choice?: { param: string; label: string; options: { value: string; label: string }[] };
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (name: string, value: string) => {
    const next = new URLSearchParams(location.search);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete('anzahl');
    startTransition(() => router.replace(`${path}?${next}`, { scroll: false }));
  };
  return (
    <search className="app-filter" aria-busy={isPending}>
      <div className="cs-search">
        <Search className="cs-icon" aria-hidden />
        <input
          className="cs-input"
          type="search"
          aria-label={search.label}
          placeholder={search.placeholder}
          defaultValue={params.get('suche') ?? ''}
          onChange={(event) => {
            const { value } = event.target;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => show('suche', value.trim()), 250);
          }}
        />
      </div>
      {choice && (
        <div className="cs-filter" role="group" aria-label={choice.label}>
          {choice.options.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === (params.get(choice.param) ?? '')}
              onClick={() => show(choice.param, value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </search>
  );
}
