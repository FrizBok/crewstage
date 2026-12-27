import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentSession } from '../../../server/session.ts';
import { LoginForm } from './form.tsx';

export const metadata: Metadata = { title: 'Anmelden' };

export default async function LoginPage() {
  if (await currentSession()) redirect('/');
  return (
    <>
      <h1 className="cs-title-1">Anmelden</h1>
      <LoginForm />
    </>
  );
}
