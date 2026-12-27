import {
  type Block,
  type LabelSetup,
  type LabelSize,
  type LabelTemplate,
  type Place,
  places,
} from '../../../../../server/stock/label-model.ts';
import type { NewIds, SetupChanges } from '../../../../../server/stock/label-templates.ts';

/* Der Stand des Editors: was gerade gilt, was gespeichert ist und was sich zurücknehmen lässt. */

export interface EditorState {
  setup: LabelSetup;
  saved: LabelSetup;
  past: LabelSetup[];
  future: LabelSetup[];
  /** Woran zuletzt gedreht wurde. Mehrere Schritte am selben Regler nimmt „Rückgängig“ auf einmal zurück. */
  control: string | null;
}

export type EditorAction =
  | { type: 'change'; setup: LabelSetup; control?: string }
  | { type: 'undo' | 'redo' }
  | { type: 'saved'; sent: LabelSetup; ids: NewIds };

const maxSteps = 100;

export const startState = (setup: LabelSetup): EditorState => ({
  setup,
  saved: setup,
  past: [],
  future: [],
  control: null,
});

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { setup, past, future } = state;
  switch (action.type) {
    case 'change': {
      const control = action.control ?? null;
      const isSameControl = control !== null && control === state.control;
      return {
        ...state,
        setup: action.setup,
        past: isSameControl ? past : [...past.slice(-maxSteps + 1), setup],
        future: [],
        control,
      };
    }
    case 'undo': {
      const previous = past.at(-1);
      if (!previous) return state;
      return {
        ...state,
        setup: previous,
        past: past.slice(0, -1),
        future: [setup, ...future],
        control: null,
      };
    }
    case 'redo': {
      const [next, ...rest] = future;
      if (!next) return state;
      return { ...state, setup: next, past: [...past, setup], future: rest, control: null };
    }
    case 'saved': {
      // Neues heißt ab jetzt überall so wie in der Datenbank, sonst entstünde es beim nächsten Mal doppelt.
      const renamed = (one: LabelSetup) => withIds(one, action.ids);
      return {
        setup: renamed(setup),
        saved: renamed(action.sent),
        past: past.map(renamed),
        future: future.map(renamed),
        control: null,
      };
    }
  }
}

function withIds({ templates, sizes }: LabelSetup, ids: NewIds): LabelSetup {
  const rename = <T extends { id: string }>(one: T): T =>
    ids[one.id] ? { ...one, id: ids[one.id]! } : one;
  return { templates: templates.map(rename), sizes: sizes.map(rename) };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const isChanged = ({ setup, saved }: EditorState) => setup !== saved && !same(setup, saved);

/** Kennungen aus der Datenbank, im Unterschied zu mitgelieferten und neuen Vorlagen. */
const isStored = (id: string) => id.length === 36;

export function changesOf({ setup, saved }: EditorState) {
  const compare = <T extends LabelTemplate | LabelSize>(now: T[], before: T[]) => ({
    changed: now.filter(
      (one) =>
        !isStored(one.id) ||
        !same(
          one,
          before.find((other) => other.id === one.id),
        ),
    ),
    removed: before
      .map((one) => one.id)
      .filter((id) => isStored(id) && !now.some((one) => one.id === id)),
  });
  const templates = compare(setup.templates, saved.templates);
  const sizes = compare(setup.sizes, saved.sizes);
  return {
    templates: templates.changed,
    removedTemplates: templates.removed,
    sizes: sizes.changed,
    removedSizes: sizes.removed,
  } satisfies SetupChanges;
}

/** Die Bausteine in der Reihenfolge, in der sie auf dem Etikett stehen. */
export const inOrder = (blocks: Block[]) =>
  places.flatMap((place) => blocks.filter((block) => block.place === place));

/** In einen anderen Bereich, dort an den Anfang oder ans Ende. */
export function relocate(blocks: Block[], id: string, place: Place, isFirst = false): Block[] {
  const block = blocks.find((one) => one.id === id);
  if (!block || block.place === place) return blocks;
  const others = blocks.filter((one) => one !== block);
  const moved = { ...block, place };
  return isFirst ? [moved, ...others] : [...others, moved];
}

/** Ein Schritt nach vorn oder hinten, am Ende eines Bereichs in den nächsten. */
export function move(blocks: Block[], id: string, by: 1 | -1): Block[] {
  const block = blocks.find((one) => one.id === id);
  if (!block) return blocks;
  const neighbours = blocks.filter((one) => one.place === block.place);
  const neighbour = neighbours[neighbours.indexOf(block) + by];
  if (neighbour) {
    return blocks.map((one) => (one === block ? neighbour : one === neighbour ? block : one));
  }
  const place = places[places.indexOf(block.place) + by];
  return place ? relocate(blocks, id, place, by > 0) : blocks;
}
