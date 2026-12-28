import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { themeCookie, themeOf } from '../components/theme.ts';
import './styles/tokens.css';
import './styles/components.css';
import './styles/app.css';
import './styles/label-fonts.css';
import './styles/label-editor.css';
import './styles/documents.css';

export const metadata: Metadata = {
  title: { default: 'CrewStage', template: '%s · CrewStage' },
  robots: { index: false },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0f1d' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = themeOf((await cookies()).get(themeCookie)?.value);
  return (
    <html lang="de" data-theme={theme === 'system' ? undefined : theme}>
      <body className="cs-app">{children}</body>
    </html>
  );
}
