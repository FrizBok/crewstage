import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { SubmitButton } from '../../../components/form.tsx';
import { roleLabels } from '../../../components/roles.ts';
import { ThemeSwitch } from '../../../components/theme-switch.tsx';
import { themeCookie, themeOf } from '../../../components/theme.ts';
import { requireUser } from '../../../server/session.ts';
import { logout } from '../../(anmeldung)/actions.ts';
import { PasswordForm } from './form.tsx';

export const metadata: Metadata = { title: 'Profil' };

export default async function ProfilePage() {
  const user = await requireUser();
  const theme = themeOf((await cookies()).get(themeCookie)?.value);
  return (
    <>
      <div className="cs-bar">
        <div>
          <h1 className="cs-title-1">{user.name}</h1>
          <p className="cs-muted">
            {roleLabels[user.role]}, {user.email}
          </p>
        </div>
        <form action={logout}>
          <SubmitButton variant="secondary">Abmelden</SubmitButton>
        </form>
      </div>
      <section className="app-section">
        <h2 className="cs-title-2">Darstellung</h2>
        <ThemeSwitch initial={theme} />
        <p className="cs-small cs-muted">Gilt für dieses Gerät.</p>
      </section>
      <section className="app-section">
        <h2 className="cs-title-2">Passwort ändern</h2>
        <PasswordForm email={user.email} />
      </section>
    </>
  );
}
