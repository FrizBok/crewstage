import type { Metadata } from 'next';
import { ResetForm } from './form.tsx';

export const metadata: Metadata = { title: 'Passwort vergessen' };

export default function ResetPage() {
  return (
    <>
      <h1 className="cs-title-1">Passwort vergessen</h1>
      <ResetForm />
    </>
  );
}
