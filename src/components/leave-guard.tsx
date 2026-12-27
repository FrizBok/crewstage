'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/** Fragt nach, bevor ungespeicherte Änderungen durch einen Klick auf einen Link verloren gehen. */
export function LeaveGuard({
  isActive,
  children,
}: {
  isActive: boolean;
  /** Nennt, was verloren geht. */
  children: ReactNode;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState('');
  useEffect(() => {
    if (!isActive) return;
    // Beim Schließen des Tabs oder Neuladen fragt der Browser selbst.
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a[href]');
      const opensElsewhere = event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0;
      if (!(link instanceof HTMLAnchorElement) || link.target || opensElsewhere) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(link.pathname + link.search);
      dialog.current?.showModal();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('click', onClick, true);
    };
  }, [isActive]);
  return (
    <dialog ref={dialog} className="cs-dialog" aria-labelledby="leave-question">
      <h2 className="cs-title-2" id="leave-question">
        Ohne Speichern verlassen?
      </h2>
      <p>{children}</p>
      <div className="cs-dialog__actions">
        <button
          type="button"
          className="cs-button cs-button--secondary"
          onClick={() => dialog.current?.close()}
        >
          Hier bleiben
        </button>
        <button
          type="button"
          className="cs-button cs-button--danger"
          onClick={() => router.push(target)}
        >
          Verlassen
        </button>
      </div>
    </dialog>
  );
}
