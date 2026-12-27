'use client';

import { useActionState } from 'react';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { setOrderStatus } from '../actions.ts';

export function ConfirmOrder({ id, isShort }: { id: string; isShort: boolean }) {
  const [state, action] = useActionState(setOrderStatus.bind(null, id, 'confirmed'), {});
  return (
    <form action={action}>
      <FormError state={state} />
      <SubmitButton>{isShort ? 'Trotzdem fest buchen' : 'Fest buchen'}</SubmitButton>
    </form>
  );
}
