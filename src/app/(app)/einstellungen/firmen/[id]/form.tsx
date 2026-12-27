'use client';

import { useActionState } from 'react';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { LinkPanel } from '../../../../../components/link-panel.tsx';
import { renewInvitation } from '../actions.ts';

export function RenewForm({ id }: { id: string }) {
  const [state, action] = useActionState(renewInvitation.bind(null, id), {});
  return (
    <form action={action} className="app-section">
      <FormError state={state} />
      {state.link && <LinkPanel link={state.link} />}
      <div className="app-actions">
        <SubmitButton variant="secondary">Neuen Link erstellen</SubmitButton>
      </div>
    </form>
  );
}
