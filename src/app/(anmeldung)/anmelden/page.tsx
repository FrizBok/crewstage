import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '../../../server/session.ts';
import { LoginForm } from './form.tsx';

export const metadata: Metadata = { title: 'Anmelden' };

export default async function LoginPage() {
  if (await currentUser()) redirect('/');
  return (
    <>
      <h1 className="cs-title-1">Anmelden</h1>
      <LoginForm />
    </>
  );
}
