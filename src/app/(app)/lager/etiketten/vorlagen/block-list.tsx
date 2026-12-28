'use client';

import {
  Barcode,
  Building2,
  ChevronDown,
  ChevronUp,
  Hash,
  Image as ImageIcon,
  type LucideIcon,
  Minus,
  PenLine,
  Phone,
  Plus,
  QrCode,
  Ruler,
  SeparatorVertical,
  Tag,
  TextAlignStart,
  Trash2,
  Type,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  type Block,
  type BlockType,
  blockTypes,
  kindOf,
  labelFonts,
  type LabelFont,
  placeNames,
  places,
  textLimits,
} from '../../../../../server/stock/label-model.ts';
import { type LabelData, textOf } from '../picture.ts';
import { Amount, Check, Choice, TextInput } from '../../../../../components/controls.tsx';
import { PlacePlan } from './place-plan.tsx';
import { inOrder } from './setup-state.ts';

const icons: Record<BlockType, LucideIcon> = {
  logo: ImageIcon,
  company: Building2,
  group: Tag,
  title: Type,
  length: Ruler,
  description: TextAlignStart,
  tag: Hash,
  serial: Barcode,
  phone: Phone,
  code: QrCode,
  text: PenLine,
  line: Minus,
  divider: SeparatorVertical,
};

const placeHints = {
  head: 'Nebeneinander über die ganze Breite.',
  main: 'Untereinander, die Hauptfläche.',
  side: 'Untereinander, rechts daneben.',
  foot: 'Nebeneinander über die ganze Breite.',
};

const fonts = Object.entries(labelFonts).map(
  ([font, { name, family }]) =>
    [
      font as LabelFont,
      <span key={font} style={{ fontFamily: `'${family}'` }}>
        {name}
      </span>,
    ] as const,
);

export interface BlockActions {
  open: (id: string | null) => void;
  add: (type: BlockType) => void;
  remove: (id: string) => void;
  move: (id: string, by: 1 | -1) => void;
  /** control: Regler, dessen Schritte „Rückgängig“ zusammenfasst. */
  change: (id: string, change: Partial<Block>, control?: string) => void;
}

export function BlockList({
  blocks,
  data,
  hasLogo,
  openId,
  canEditCompany,
  actions,
}: {
  blocks: Block[];
  data: LabelData;
  hasLogo: boolean;
  openId: string | null;
  canEditCompany: boolean;
  actions: BlockActions;
}) {
  const order = inOrder(blocks);
  const isMissing = ({ type }: Block) =>
    (type === 'logo' && !hasLogo) || (type === 'phone' && !data.phone);
  const contentOf = (block: Block): string => {
    if (isMissing(block)) return 'Fehlt noch in den Firmendaten';
    if (block.type === 'code' || block.type === 'logo') {
      return `${block.size.toLocaleString('de-DE')} mm`;
    }
    if (kindOf(block.type).shape === 'line') return '';
    return textOf(block, blocks, data) || (block.type === 'text' ? '' : 'Bei diesem Beispiel leer');
  };
  const available = blockTypes.filter(
    (type) => kindOf(type).isRepeatable || !blocks.some((block) => block.type === type),
  );
  return (
    <>
      <h2 className="cs-title-2">Bausteine</h2>
      {places.map((place) => {
        const here = blocks.filter((block) => block.place === place);
        return (
          <section className="label-place" key={place}>
            <h3>
              <PlacePlan place={place} />
              {placeNames[place]}
            </h3>
            {here.length === 0 && <p className="cs-small cs-muted">Leer. {placeHints[place]}</p>}
            <ul>
              {here.map((block) => {
                const { name } = kindOf(block.type);
                const Icon = icons[block.type];
                const isOpen = block.id === openId;
                return (
                  <li
                    className="label-block"
                    id={rowId(block.id)}
                    key={block.id}
                    data-open={isOpen}
                  >
                    <div className="label-block__row">
                      <button
                        type="button"
                        className="label-block__name"
                        aria-expanded={isOpen}
                        onClick={() => actions.open(isOpen ? null : block.id)}
                      >
                        <Icon className="cs-icon" aria-hidden />
                        <span>
                          <span className="cs-strong">{name}</span>
                          <span className="cs-small cs-muted">{contentOf(block)}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        id={moveId(block.id, -1)}
                        className="cs-button cs-button--icon cs-button--quiet"
                        aria-label={`${name} nach vorn`}
                        disabled={block === order[0] && place === places[0]}
                        onClick={() => actions.move(block.id, -1)}
                      >
                        <ChevronUp className="cs-icon" aria-hidden />
                      </button>
                      <button
                        type="button"
                        id={moveId(block.id, 1)}
                        className="cs-button cs-button--icon cs-button--quiet"
                        aria-label={`${name} nach hinten`}
                        disabled={block === order.at(-1) && place === places.at(-1)}
                        onClick={() => actions.move(block.id, 1)}
                      >
                        <ChevronDown className="cs-icon" aria-hidden />
                      </button>
                    </div>
                    {isOpen && (
                      <BlockSettings block={block} actions={actions}>
                        {isMissing(block) && (
                          <p className="cs-small cs-muted">
                            Erscheint, sobald {block.type === 'logo' ? 'ein Logo' : 'ein Telefon'}{' '}
                            in den{' '}
                            {canEditCompany ? (
                              <Link className="app-link" href="/einstellungen/firma">
                                Firmendaten
                              </Link>
                            ) : (
                              'Firmendaten'
                            )}{' '}
                            steht.
                          </p>
                        )}
                      </BlockSettings>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <section className="label-add">
        <h3 className="cs-strong">Baustein hinzufügen</h3>
        <ul>
          {available.map((type) => (
            <li key={type}>
              <button
                type="button"
                className="cs-button cs-button--secondary"
                onClick={() => actions.add(type)}
              >
                <Plus className="cs-icon" aria-hidden />
                {kindOf(type).name}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export const rowId = (id: string) => `baustein-${id}`;
export const moveId = (id: string, by: 1 | -1) => `${rowId(id)}-${by > 0 ? 'nach' : 'vor'}`;

function BlockSettings({
  block,
  actions,
  children,
}: {
  block: Block;
  actions: BlockActions;
  children: ReactNode;
}) {
  const { type } = block;
  const { shape, range, hasCaption, hasBadge } = kindOf(type);
  const set = (change: Partial<Block>, control?: string) =>
    actions.change(block.id, change, control);
  const isStacked = block.place === 'main' || block.place === 'side';
  return (
    <div className="label-settings">
      {children}
      {type === 'text' && (
        <TextInput
          label="Text"
          value={block.text}
          maxLength={textLimits.text}
          onChange={(text) => set({ text }, 'text')}
        />
      )}
      {shape !== 'line' && (
        <Amount
          label={shape === 'text' ? 'Schriftgröße' : type === 'code' ? 'Kantenlänge' : 'Höhe'}
          value={block.size}
          range={range}
          unit={shape === 'text' ? 'pt' : 'mm'}
          onChange={(size, isStep) => set({ size }, isStep ? undefined : 'size')}
        />
      )}
      {shape === 'text' && (
        <Choice
          label="Schrift"
          value={block.font}
          options={fonts}
          onChange={(font) => set({ font })}
        />
      )}
      <Choice
        label="Platz"
        isTall
        value={block.place}
        options={places.map((place) => [
          place,
          <span key={place}>
            <PlacePlan place={place} />
            {placeNames[place]}
          </span>,
        ])}
        onChange={(place) => set({ place })}
      />
      {shape !== 'line' && (
        <div className="label-pair">
          <Choice
            label="Ausrichtung"
            value={block.align}
            options={[
              ['left', 'Links'],
              ['center', 'Mitte'],
              ['right', 'Rechts'],
            ]}
            onChange={(align) => set({ align })}
          />
          {shape === 'text' && !hasBadge && (
            <Choice
              label="Zeilen, höchstens"
              value={block.lines}
              options={[
                [1, '1'],
                [2, '2'],
                [3, '3'],
              ]}
              onChange={(lines) => set({ lines })}
            />
          )}
        </div>
      )}
      {hasCaption && (
        <>
          <Choice
            label="Beschriftung"
            value={block.captionAt}
            options={[
              ['above', 'Darüber'],
              ['before', 'Davor'],
              ['none', 'Keine'],
            ]}
            onChange={(captionAt) => set({ captionAt })}
          />
          {block.captionAt !== 'none' && (
            <TextInput
              label="Text der Beschriftung"
              value={block.caption}
              maxLength={textLimits.caption}
              onChange={(caption) => set({ caption }, 'caption')}
            />
          )}
        </>
      )}
      <div>
        {shape === 'text' && (
          <Check label="Fett" isOn={block.bold} onChange={(bold) => set({ bold })} />
        )}
        {hasBadge && (
          <Check
            label="Als Schild mit Rahmen"
            isOn={block.badge}
            onChange={(badge) => set({ badge })}
          />
        )}
        {isStacked && (
          <Check
            label="Nach unten rücken, freier Platz kommt darüber"
            isOn={block.push}
            onChange={(push) => set({ push })}
          />
        )}
      </div>
      {shape === 'text' && (
        <p className="cs-small cs-muted">
          Passt ein Text nicht, wird er von selbst kleiner. Fehlt die Angabe bei einem Gerät,
          entfällt der Baustein.
        </p>
      )}
      {type === 'length' && (
        <p className="cs-small cs-muted">
          Kommt aus dem Ende der Bezeichnung, zum Beispiel „5 m“ aus „HDMI-Kabel 5 m“. Im
          Gerätenamen steht sie dann nicht noch einmal.
        </p>
      )}
      {type === 'divider' && (
        <p className="cs-small cs-muted">
          Trennt die linke von der rechten Spalte. Oben und unten steht er zwischen den Bausteinen.
        </p>
      )}
      {type === 'logo' && (
        <p className="cs-small cs-muted">
          Gedruckt wird schwarz-weiß. Neben anderen Bausteinen wird das Logo höchstens ein Drittel
          so breit wie das Etikett.
        </p>
      )}
      <div>
        <button
          type="button"
          className="cs-button cs-button--danger"
          onClick={() => actions.remove(block.id)}
        >
          <Trash2 className="cs-icon" aria-hidden />
          Entfernen
        </button>
      </div>
    </div>
  );
}
