'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { FormError, SubmitButton } from '../../../../../../components/form.tsx';
import { ArticleFields, type ArticleValues } from '../../../_teile/article-fields.tsx';
import type { Option } from '../../../_teile/location-field.tsx';
import { updateArticle } from '../../../actions.ts';

export function EditArticleForm({
  id,
  ...fields
}: {
  id: string;
  article: ArticleValues;
  isQuantity: boolean;
  categories: Option[];
  locations: Option[];
}) {
  const [state, action] = useActionState(updateArticle.bind(null, id), {});
  return (
    <form className="app-form app-form--wide" action={action} noValidate>
      <FormError state={state} />
      <ArticleFields {...fields} state={state} />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={`/lager/material/${id}`}>
          Abbrechen
        </Link>
      </div>
    </form>
  );
}
