'use client';

import { useActionState, useRef } from 'react';
import { SelectField, TextField } from '../../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../../components/form.tsx';
import { LinkPanel } from '../../../../../components/link-panel.tsx';
import { roleOptions } from '../../../../../components/roles.ts';
import type { TeamMember } from '../../../../../server/users.ts';
import { createLink, setActive, updateUser } from '../actions.ts';

export function UserForm({ member, isSelf }: { member: TeamMember; isSelf: boolean }) {
  const [state, action] = useActionState(updateUser.bind(null, member.id), {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="name"
        label="Name"
        autoComplete="off"
        defaultValue={member.name}
        state={state}
      />
      <TextField
        name="email"
        label="E-Mail"
        type="email"
        autoComplete="off"
        defaultValue={member.email}
        disabled={member.isOperator}
        hint={member.isOperator ? 'Gilt auch für den Bereich des Betreibers.' : undefined}
        state={state}
      />
      <SelectField
        name="role"
        label="Rolle"
        defaultValue={member.role}
        options={roleOptions}
        disabled={isSelf}
        hint={isSelf ? 'Deine eigene Rolle kann nur ein anderer Chef ändern.' : undefined}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

const accessTexts = {
  active: 'Ist aktiv. Bei vergessenem Passwort hilft ein neuer Link.',
  invited: 'Hat die Einladung noch nicht angenommen. Ein neuer Link macht den alten ungültig.',
  operator: 'Betreibt CrewStage und setzt das eigene Passwort über „Passwort vergessen“ zurück.',
  blocked: 'Ist gesperrt und kann sich nicht anmelden.',
};

export function AccessSection({ member }: { member: TeamMember }) {
  const [linkState, linkAction] = useActionState(createLink.bind(null, member.id), {});
  const isBlocked = member.status === 'blocked';
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Zugang</h2>
      <p className="app-text">
        {accessTexts[member.isOperator && !isBlocked ? 'operator' : member.status]}
      </p>
      <FormError state={linkState} />
      {linkState.link && !isBlocked && <LinkPanel link={linkState.link} />}
      <div className="app-actions">
        {isBlocked ? (
          <ActiveForm member={member} active />
        ) : (
          <>
            {!member.isOperator && (
              <form action={linkAction}>
                <SubmitButton variant="secondary">Neuen Link erstellen</SubmitButton>
              </form>
            )}
            <BlockDialog member={member} />
          </>
        )}
      </div>
    </section>
  );
}

function ActiveForm({ member, active }: { member: TeamMember; active: boolean }) {
  const [state, action] = useActionState(setActive.bind(null, member.id, active), {});
  return (
    <form action={action}>
      <FormError state={state} />
      <SubmitButton variant={active ? 'secondary' : 'danger'}>
        {active ? 'Entsperren' : 'Sperren'}
      </SubmitButton>
    </form>
  );
}

function BlockDialog({ member }: { member: TeamMember }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="cs-button cs-button--quiet"
        onClick={() => dialog.current?.showModal()}
      >
        Zugang sperren
      </button>
      <dialog ref={dialog} className="cs-dialog" aria-labelledby="block-title">
        <h2 className="cs-title-2" id="block-title">
          {member.name} sperren?
        </h2>
        <p>
          Die Anmeldung endet sofort auf allen Geräten. Alles, was {member.name} eingetragen hat,
          bleibt erhalten, und du kannst den Zugang jederzeit wieder entsperren.
        </p>
        <div className="cs-dialog__actions">
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => dialog.current?.close()}
          >
            Abbrechen
          </button>
          <ActiveForm member={member} active={false} />
        </div>
      </dialog>
    </>
  );
}
