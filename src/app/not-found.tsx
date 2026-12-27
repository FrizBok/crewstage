import Link from 'next/link';
import { LogoOutline } from '../components/logo.tsx';

export default function NotFound() {
  return (
    <div className="cs-empty">
      <LogoOutline />
      <h1 className="cs-title-2">Diese Seite gibt es nicht</h1>
      <p className="cs-muted">Vielleicht fehlt dir auch das Recht dafür. Frag dann deinen Chef.</p>
      <Link className="cs-button cs-button--primary" href="/">
        Zu Heute
      </Link>
    </div>
  );
}
