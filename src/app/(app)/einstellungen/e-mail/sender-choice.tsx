'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { SubmitButton } from '../../../../components/form.tsx';
import { SmtpForm } from '../../../../components/smtp-form.tsx';
import type { Sender } from '../../../../server/mail.ts';
import type { SmtpAccess } from '../../../../server/smtp.ts';
import { saveOwnMailbox, sendViaCrewStage } from './actions.ts';

export function SenderChoice({
  sender,
  own,
  company,
}: {
  sender: Sender;
  own: SmtpAccess | null;
  company: { name: string; email: string };
}) {
  // „Eigenes Postfach“ gilt erst, wenn es gespeichert ist; bis dahin zeigt die Wahl nur das Formular.
  const [shown, setShown] = useState(sender);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <div className="cs-filter" role="group" aria-label="Absender">
        <button
          type="button"
          aria-pressed={shown === 'crewstage'}
          onClick={() => (sender === 'own' ? dialog.current?.showModal() : setShown('crewstage'))}
        >
          Über CrewStage
        </button>
        <button type="button" aria-pressed={shown === 'own'} onClick={() => setShown('own')}>
          Eigenes Postfach
        </button>
      </div>
      {shown === 'crewstage' ? (
        <p className="app-text">
          Kunden sehen „{company.name}“ als Absender und die Adresse von CrewStage.{' '}
          {company.email ? (
            <>Antworten gehen an {company.email}.</>
          ) : (
            <>
              Damit Antworten bei euch ankommen, trag unter{' '}
              <Link href="/einstellungen/firma">Firma</Link> eure E-Mail ein.
            </>
          )}
        </p>
      ) : (
        <>
          {!own && (
            <p className="app-text">
              Trag euer Postfach ein. Die Angaben stehen in der Hilfe eures Mailanbieters unter SMTP
              oder Postausgang. Bis zum Speichern verschickt weiter CrewStage.
            </p>
          )}
          <SmtpForm
            access={own}
            save={saveOwnMailbox}
            fromNameHint="Steht im Postfach der Empfänger, zum Beispiel der Name eurer Firma."
          />
        </>
      )}
      <dialog ref={dialog} className="cs-dialog" aria-labelledby="sender-title">
        <h2 className="cs-title-2" id="sender-title">
          Wieder über CrewStage verschicken?
        </h2>
        <p>CrewStage vergisst dann den Zugang zu eurem Postfach samt Passwort.</p>
        <div className="cs-dialog__actions">
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => dialog.current?.close()}
          >
            Abbrechen
          </button>
          <form action={sendViaCrewStage}>
            <SubmitButton>Über CrewStage verschicken</SubmitButton>
          </form>
        </div>
      </dialog>
    </>
  );
}
