'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { type Theme, themeCookie } from './theme.ts';

const options = [
  { value: 'system', label: 'Wie das Gerät', Icon: Monitor },
  { value: 'light', label: 'Hell', Icon: Sun },
  { value: 'dark', label: 'Dunkel', Icon: Moon },
] as const;

function apply(theme: Theme) {
  document.cookie = `${themeCookie}=${theme}; path=/; max-age=34560000; samesite=lax`;
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function ThemeSwitch({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState(initial);
  return (
    <div className="cs-filter" role="group" aria-label="Darstellung">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => {
            apply(value);
            setTheme(value);
          }}
        >
          <Icon className="cs-icon" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}
