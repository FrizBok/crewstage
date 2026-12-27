export const themes = ['system', 'light', 'dark'] as const;
export type Theme = (typeof themes)[number];

/** Gilt je Gerät, damit Handy und PC verschieden sein können und schon die Anmeldung passt. */
export const themeCookie = 'theme';

export const themeOf = (value: string | undefined): Theme =>
  themes.find((theme) => theme === value) ?? 'system';
