'use client';

import { useActionState, useRef } from 'react';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { declineQuote } from '../actions.ts';

export function DeclineButton({ id, canCancelOrder }: { id: string; canCancelOrder: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState(declineQuote.bind(null, id), {});
  return (
    <>
      <button
        type="button"
        className="cs-button cs-button--secondary"
        onClick={() => dialog.current?.showModal()}
      >
        Abgelehnt
      </button>
      <dialog ref={dialog} className="cs-dialog" aria-labelledby="decline-question">
        <form action={action}>
          <h2 className="cs-title-2" id="decline-question">
            Angebot als abgelehnt eintragen?
          </h2>
          <FormError state={state} />
          {canCancelOrder ? (
            <label className="app-check">
              <input type="checkbox" name="cancelOrder" value="1" defaultChecked />
              <span>
                Auftrag gleich absagen
                <span className="cs-small cs-muted doc-block">
                  Vorgemerktes Material, Fahrzeuge und Personal sind dann wieder frei.
                </span>
              </span>
            </label>
          ) : (
            <p>Am Auftrag selbst ändert sich dadurch nichts.</p>
          )}
          <div className="cs-dialog__actions">
            <button
              type="button"
              className="cs-button cs-button--secondary"
              onClick={() => dialog.current?.close()}
            >
              Abbrechen
            </button>
            <SubmitButton>Abgelehnt eintragen</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
