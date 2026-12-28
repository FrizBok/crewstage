'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import {
  type DocumentContent,
  type Group,
  type Item,
  limits,
  units,
} from '../../../../server/documents/model.ts';
import type { Service } from '../../../../server/documents/services.ts';
import { totalsOf } from '../../../../server/documents/totals.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import type { PriceScale } from '../../../../server/stock/pricing.ts';
import { type Taxation, vatPercent } from '../../../../server/taxation.ts';
import { IconButton, ItemRow } from './item-row.tsx';
import { NumberInput } from './number-input.tsx';

const newId = () => `neu-${Math.random().toString(36).slice(2, 12)}`;

/** Tauscht mit dem Nachbarn. */
function moved<T>(list: T[], index: number, by: 1 | -1): T[] {
  const next = [...list];
  [next[index], next[index + by]] = [next[index + by]!, next[index]!];
  return next;
}

export function Positions({
  content,
  hasPrices,
  services,
  scale,
  taxation,
  onChange,
}: {
  content: DocumentContent;
  hasPrices: boolean;
  services: Service[];
  scale: PriceScale;
  taxation: Taxation;
  onChange: (next: Partial<DocumentContent>) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const { groups, orderDays } = content;
  const totals = totalsOf(content, taxation);

  const setGroups = (next: Group[]) => onChange({ groups: next });
  const changeGroup = (id: string, next: Partial<Group>) =>
    setGroups(groups.map((one) => (one.id === id ? { ...one, ...next } : one)));
  const changeItem = (group: Group, id: string, next: Partial<Item>) =>
    changeGroup(group.id, {
      items: group.items.map((one) => (one.id === id ? { ...one, ...next } : one)),
    });

  function addItem(group: Group, service?: Service) {
    const isDaily = service?.unit === 'day';
    const item: Item = {
      id: newId(),
      source: service ? { type: 'service', id: service.id } : null,
      name: service?.name ?? 'Neue Position',
      description: service?.description ?? '',
      quantity: 1,
      unit: service?.unit ?? 'piece',
      priceCents: service?.priceCents ?? null,
      days: isDaily ? orderDays : null,
      factor: isDaily ? orderDays : 1,
      usesScale: false,
      discount: 0,
      isOptional: false,
    };
    flushSync(() => {
      changeGroup(group.id, { items: [...group.items, item] });
      // Aus der Preisliste fehlt nur noch die Menge, eine freie Position braucht alles.
      setOpenId(service ? null : item.id);
    });
  }

  function moveTo(from: Group, item: Item, targetId: string) {
    setGroups(
      groups.map((one) =>
        one.id === from.id
          ? { ...one, items: one.items.filter((other) => other !== item) }
          : one.id === targetId
            ? { ...one, items: [...one.items, item] }
            : one,
      ),
    );
  }

  return (
    <div className="doc-positions">
      {hasPrices && groups.length > 0 && (
        <div className="doc-columns cs-small cs-muted" aria-hidden>
          <span>Position</span>
          <span>Menge</span>
          <span>Preis in €</span>
          <span>Rabatt %</span>
          <span>Gesamt</span>
        </div>
      )}
      {groups.map((group, groupIndex) => (
        <section key={group.id} className="doc-group" aria-label={group.name || 'Gruppe'}>
          <div className="doc-group__head">
            <input
              className="cs-input doc-group__name"
              aria-label="Name der Gruppe"
              placeholder="Gruppe ohne Überschrift"
              maxLength={limits.name}
              autoComplete="off"
              value={group.name}
              onChange={(event) => changeGroup(group.id, { name: event.target.value })}
            />
            {groups.length > 1 && (
              <>
                <IconButton
                  label={`Gruppe ${group.name} nach oben`}
                  disabled={groupIndex === 0}
                  onClick={() => setGroups(moved(groups, groupIndex, -1))}
                >
                  <ArrowUp className="cs-icon" aria-hidden />
                </IconButton>
                <IconButton
                  label={`Gruppe ${group.name} nach unten`}
                  disabled={groupIndex === groups.length - 1}
                  onClick={() => setGroups(moved(groups, groupIndex, 1))}
                >
                  <ArrowDown className="cs-icon" aria-hidden />
                </IconButton>
              </>
            )}
            {group.items.length === 0 && (
              <IconButton
                label={`Gruppe ${group.name} entfernen`}
                onClick={() => setGroups(groups.filter((one) => one !== group))}
              >
                <Trash2 className="cs-icon" aria-hidden />
              </IconButton>
            )}
            {hasPrices && group.items.length > 0 && (
              <span className="doc-group__sum cs-strong">
                {formatEuro(totals.groups[groupIndex]!)}
              </span>
            )}
          </div>
          <ul>
            {group.items.map((item, i) => (
              <ItemRow
                key={item.id}
                item={item}
                hasPrices={hasPrices}
                scale={scale}
                isOpen={item.id === openId}
                groups={groups}
                groupId={group.id}
                isFirst={i === 0}
                isLast={i === group.items.length - 1}
                onToggle={() => setOpenId(item.id === openId ? null : item.id)}
                onChange={(next) => changeItem(group, item.id, next)}
                onMove={(by) => changeGroup(group.id, { items: moved(group.items, i, by) })}
                onMoveTo={(target) => moveTo(group, item, target)}
                onRemove={() =>
                  changeGroup(group.id, { items: group.items.filter((one) => one !== item) })
                }
              />
            ))}
          </ul>
          <div className="doc-add">
            {hasPrices && services.length > 0 && (
              <span className="cs-select">
                <select
                  className="cs-input"
                  aria-label={`Leistung in ${group.name || 'die Gruppe'} einfügen`}
                  value=""
                  onChange={(event) =>
                    addItem(
                      group,
                      services.find((one) => one.id === event.target.value),
                    )
                  }
                >
                  <option value="">Aus der Preisliste …</option>
                  {services.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}, {formatEuro(one.priceCents)}{' '}
                      {one.unit === 'flat' ? 'pauschal' : `je ${units[one.unit].choice}`}
                    </option>
                  ))}
                </select>
                <Plus className="cs-icon" aria-hidden />
              </span>
            )}
            <button
              type="button"
              className="cs-button cs-button--quiet"
              onClick={() => addItem(group)}
            >
              <Plus className="cs-icon" aria-hidden />
              Freie Position
            </button>
          </div>
        </section>
      ))}
      <div className="doc-end">
        <button
          type="button"
          className="cs-button cs-button--secondary"
          onClick={() => setGroups([...groups, { id: newId(), name: '', items: [] }])}
        >
          <Plus className="cs-icon" aria-hidden />
          Gruppe
        </button>
        {hasPrices && (
          <div className="doc-totals">
            <div className="doc-totals__discount">
              <NumberInput
                label="Rabatt auf alles in Prozent"
                value={content.discount}
                max={100}
                onChange={(next) => onChange({ discount: next ?? 0 })}
              />
            </div>
            <dl>
              {totals.discountCents > 0 && (
                <>
                  <Row label="Summe" cents={totals.sumCents} />
                  <Row label="Rabatt" cents={-totals.discountCents} />
                </>
              )}
              {taxation === 'standard' && (
                <>
                  <Row label="Summe netto" cents={totals.netCents} />
                  <Row label={`Umsatzsteuer ${vatPercent[taxation]} %`} cents={totals.vatCents} />
                </>
              )}
              <Row label="Gesamtbetrag" cents={totals.totalCents} isTotal />
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, cents, isTotal }: { label: string; cents: number; isTotal?: boolean }) {
  return (
    <div className={isTotal ? 'cs-strong' : undefined}>
      <dt>{label}</dt>
      <dd>{formatEuro(cents)}</dd>
    </div>
  );
}
