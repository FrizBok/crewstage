import { cookies } from 'next/headers';
import { SubmitButton } from '../../components/form.tsx';
import { ThemeSwitch } from '../../components/theme-switch.tsx';
import { themeCookie, themeOf } from '../../components/theme.ts';
import { logout } from '../(anmeldung)/actions.ts';
import { PasswordForm } from './form.tsx';

/** Das eigene Profil, in einer Firma und im Bereich des Betreibers gleich. */
export async function Profile({
  name,
  email,
  role,
}: {
  name: string;
  email: string;
  role: string;
}) {
  const theme = themeOf((await cookies()).get(themeCookie)?.value);
  return (
    <>
      <div className="cs-bar">
        <div>
          <h1 className="cs-title-1">{name}</h1>
          <p className="cs-muted">
            {role}, {email}
          </p>
        </div>
        <form action={logout}>
          <SubmitButton variant="secondary">Abmelden</SubmitButton>
        </form>
      </div>
      <div className="app-columns">
        <section className="app-section">
          <h2 className="cs-title-2">Darstellung</h2>
          <ThemeSwitch initial={theme} />
          <p className="cs-small cs-muted">Gilt für dieses Gerät.</p>
        </section>
        <section className="app-section">
          <h2 className="cs-title-2">Passwort ändern</h2>
          <PasswordForm email={email} />
        </section>
      </div>
    </>
  );
}
