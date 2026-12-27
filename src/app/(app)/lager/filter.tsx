'use client';

import { Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';

/** Suche und Gewerk stehen in der Adresse. So führt „Zurück“ wieder zur selben Liste. */
export function StockFilter({ categories }: { categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (name: string, value: string) => {
    const next = new URLSearchParams(location.search);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete('anzahl');
    startTransition(() => router.replace(`/lager?${next}`, { scroll: false }));
  };
  const current = params.get('gewerk') ?? '';
  return (
    <search className="app-filter" aria-busy={isPending}>
      <div className="cs-search">
        <Search className="cs-icon" aria-hidden />
        <input
          className="cs-input"
          type="search"
          aria-label="Material suchen"
          placeholder="Bezeichnung, Seriennummer, Lagerort"
          defaultValue={params.get('suche') ?? ''}
          onChange={(event) => {
            const { value } = event.target;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => show('suche', value.trim()), 250);
          }}
        />
      </div>
      <div className="cs-filter" role="group" aria-label="Nach Gewerk filtern">
        {[{ id: '', name: 'Alles' }, ...categories].map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === current}
            onClick={() => show('gewerk', id)}
          >
            {name}
          </button>
        ))}
      </div>
    </search>
  );
}
