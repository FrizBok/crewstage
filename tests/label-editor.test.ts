import { describe, expect, it } from 'vitest';
import {
  changesOf,
  editorReducer,
  type EditorState,
  isChanged,
  move,
  relocate,
  startState,
} from '../src/app/(app)/lager/etiketten/vorlagen/setup-state.ts';
import { wrap } from '../src/app/(app)/lager/etiketten/picture.ts';
import {
  type LabelTemplate,
  splitLength,
  startTemplates,
  templateFor,
} from '../src/server/stock/label-model.ts';

const [device] = startTemplates as [LabelTemplate];
const stored = (n: number) => `00000000-0000-7000-8000-00000000000${n}`;
const saved = startState({
  templates: [
    { ...device, id: stored(1) },
    { ...device, id: stored(2), name: 'Zweite', isDefault: false },
  ],
  sizes: [],
});
const rename = (state: EditorState, name: string, control?: string) =>
  editorReducer(state, {
    type: 'change',
    control,
    setup: {
      ...state.setup,
      templates: state.setup.templates.map((one, i) => (i === 0 ? { ...one, name } : one)),
    },
  });
const nameOf = (state: EditorState) => state.setup.templates[0]!.name;
const names = (blocks: LabelTemplate['blocks']) => blocks.map((block) => block.type);

describe('Stand des Editors', () => {
  it('nimmt zurück und stellt wieder her', () => {
    const changed = rename(rename(saved, 'A'), 'B');
    const undone = editorReducer(changed, { type: 'undo' });
    expect(nameOf(undone)).toBe('A');
    expect(nameOf(editorReducer(undone, { type: 'redo' }))).toBe('B');
    expect(rename(undone, 'C').future).toEqual([]);
    expect(isChanged(editorReducer(undone, { type: 'undo' }))).toBe(false);
  });

  it('nimmt viele kleine Schritte an einem Regler auf einmal zurück', () => {
    const typed = rename(rename(rename(saved, 'A', 'name'), 'AB', 'name'), 'ABC', 'name');
    expect(nameOf(editorReducer(typed, { type: 'undo' }))).toBe(nameOf(saved));
    const twice = rename(rename(saved, 'A', 'name'), 'B', 'anderer');
    expect(nameOf(editorReducer(twice, { type: 'undo' }))).toBe('A');
  });

  it('speichert nur, was sich geändert hat, und Mitgeliefertes beim ersten Mal ganz', () => {
    expect(changesOf(rename(saved, 'A')).templates.map((one) => one.name)).toEqual(['A']);
    const without = { ...saved, setup: { templates: saved.setup.templates.slice(1), sizes: [] } };
    expect(changesOf(without)).toMatchObject({ templates: [], removedTemplates: [stored(1)] });
    const fresh = startState({ templates: startTemplates, sizes: [] });
    expect(changesOf(rename(fresh, 'A')).templates).toHaveLength(startTemplates.length);
  });

  it('legt nach dem Speichern nichts doppelt an, auch nicht über „Rückgängig“', () => {
    const fresh = rename(startState({ templates: [device], sizes: [] }), 'A');
    const done = editorReducer(fresh, {
      type: 'saved',
      sent: fresh.setup,
      ids: { [device.id]: stored(3) },
    });
    expect(isChanged(done)).toBe(false);
    const undone = editorReducer(done, { type: 'undo' });
    expect(changesOf(undone)).toMatchObject({
      templates: [{ id: stored(3), name: device.name }],
      removedTemplates: [],
    });
  });

  it('behält, was während des Speicherns dazukam', () => {
    const sent = rename(saved, 'A');
    const later = rename(sent, 'B');
    const done = editorReducer(later, { type: 'saved', sent: sent.setup, ids: {} });
    expect([nameOf(done), isChanged(done)]).toEqual(['B', true]);
  });
});

describe('Bausteine verschieben', () => {
  const { blocks } = device;
  const idOf = (type: string) => blocks.find((block) => block.type === type)!.id;

  it('tauscht mit dem Nachbarn im selben Bereich', () => {
    expect(names(move(blocks, idOf('company'), -1)).slice(0, 3)).toEqual([
      'company',
      'logo',
      'group',
    ]);
  });

  it('wandert am Ende eines Bereichs in den nächsten', () => {
    const down = move(blocks, idOf('group'), 1);
    const main = down.filter((block) => block.place === 'main');
    expect(names(main).slice(0, 2)).toEqual(['group', 'title']);
    expect(move(blocks, idOf('logo'), -1)).toBe(blocks);
  });

  it('legt einen Baustein ans Ende des gewählten Bereichs', () => {
    const moved = relocate(blocks, idOf('code'), 'main');
    expect(names(moved.filter((block) => block.place === 'main')).at(-1)).toBe('code');
    expect(relocate(blocks, idOf('code'), 'side')).toBe(blocks);
  });
});

describe('Passende Vorlage', () => {
  const chosen = (templates: LabelTemplate[], isCable: boolean, id?: string) =>
    templateFor(templates, isCable, id).id;

  it('ist für Geräte und Kabel je eine andere', () => {
    expect([chosen(startTemplates, false), chosen(startTemplates, true)]).toEqual([
      'geraet',
      'kabel',
    ]);
    expect(chosen(startTemplates, true, 'case')).toBe('case');
    expect(chosen(startTemplates, true, 'gelöscht')).toBe('kabel');
  });

  it('ist ohne eigene Vorlage für Kabel der Standard', () => {
    const without = startTemplates.filter((one) => one.id !== 'kabel');
    expect(chosen(without, true)).toBe('geraet');
  });
});

describe('Umbruch', () => {
  const lines = (text: string, max: number) => wrap(text, max, (one) => one.length);

  it('trennt eine ID am Bindestrich und füllt dabei jede Zeile', () => {
    expect(lines('ABC-K-00012', 11)).toEqual(['ABC-K-00012']);
    expect(lines('ABC-K-00012', 8)).toEqual(['ABC-K-', '00012']);
    expect(lines('Das CEE-Kabel 10 m', 9)).toEqual(['Das', 'CEE-Kabel', '10 m']);
    expect(wrap('HDMI-Kabel 10 m', 7, (one) => one.length, false)).toEqual(['HDMI-Kabel', '10 m']);
    expect(lines('Das CEE-Kabel 10 m', 7)).toEqual(['Das', 'CEE-', 'Kabel', '10 m']);
  });
});

describe('Länge im Namen', () => {
  it.each([
    ['HDMI-Kabel 5 m', 'HDMI-Kabel', '5 m'],
    ['CEE-Kabel 32 A, 25 m', 'CEE-Kabel 32 A', '25 m'],
    ['CAT6A 60m', 'CAT6A', '60 m'],
    ['XLR 1,5 m ', 'XLR', '1,5 m'],
    ['Patchkabel - 50 cm', 'Patchkabel', '50 cm'],
  ])('trennt „%s“', (name, kind, length) => {
    expect(splitLength(name)).toEqual({ kind, length });
  });

  it.each([
    'Shure SM58',
    'Gaffa 50 mm',
    '25 m',
    'Beamer 4K M',
    'Kabeltrommel 25 m IP44',
    'Robe LED100m',
  ])('lässt „%s“ ganz', (name) => expect(splitLength(name)).toEqual({ kind: name, length: '' }));
});
