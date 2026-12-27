'use client';

import { ArrowDown, ArrowUp, ChevronDown, Trash2 } from 'lucide-react';
import {
  type Item,
  limits,
  type ServiceUnit,
  serviceUnits,
  units,
} from '../../../../server/documents/model.ts';
import { itemCents, unitCents } from '../../../../server/documents/totals.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { type PriceScale, rentalFactor } from '../../../../server/stock/pricing.ts';
import { Check, TextInput } from '../../../../components/controls.tsx';
import { NumberInput } from './number-input.tsx';

const german = (value: number) => value.toLocaleString('de-DE');

/** Eine Position: am PC Menge und Preis direkt in der Zeile, alles andere und am Handy alles aufgeklappt. */
export function ItemRow({
  item,
  hasPrices,
  scale,
  isOpen,
  groups,
  groupId,
  isFirst,
  isLast,
  onToggle,
  onChange,
  onMove,
  onMoveTo,
  onRemove,
}: {
  item: Item;
  hasPrices: boolean;
  scale: PriceScale;
  isOpen: boolean;
  groups: { id: string; name: string }[];
  groupId: string;
  isFirst: boolean;
  isLast: boolean;
  onToggle: () => void;
  onChange: (next: Partial<Item>) => void;
  onMove: (by: 1 | -1) => void;
  onMoveTo: (groupId: string) => void;
  onRemove: () => void;
}) {
  const { name, quantity, priceCents, days, factor, discount } = item;
  const perWhat = days !== null ? 'je Tag' : item.unit === 'hour' ? 'je Stunde' : 'je Einheit';
  const quantityInput = (hideLabel: boolean) => (
    <NumberInput
      label={hideLabel ? `Menge, ${name}` : 'Menge'}
      hideLabel={hideLabel}
      value={quantity}
      max={100_000}
      onChange={(next) => onChange({ quantity: next ?? 0 })}
    />
  );
  const priceInput = (hideLabel: boolean) => (
    <NumberInput
      label={hideLabel ? `Preis, ${name}` : `Preis ${perWhat} in Euro`}
      hideLabel={hideLabel}
      value={priceCents}
      format="euro"
      max={1_000_000}
      placeholder="fehlt"
      onChange={(next) => onChange({ priceCents: next })}
    />
  );
  const discountInput = (hideLabel: boolean) => (
    <NumberInput
      label={hideLabel ? `Rabatt, ${name}` : 'Rabatt in Prozent'}
      hideLabel={hideLabel}
      value={discount}
      max={100}
      onChange={(next) => onChange({ discount: next ?? 0 })}
    />
  );
  return (
    <li className="doc-item" data-open={isOpen}>
      <div className="doc-item__row">
        <button type="button" className="doc-item__name" aria-expanded={isOpen} onClick={onToggle}>
          <ChevronDown className="cs-icon" aria-hidden />
          <span>
            <span className="cs-strong">{name || 'Ohne Bezeichnung'}</span>
            <span className="cs-small cs-muted">
              <span className="doc-narrow">
                {german(quantity)} {units[item.unit].short}
                {hasPrices &&
                  (priceCents === null ? ', Preis fehlt' : ` × ${formatEuro(unitCents(item))}`)}
                {discount > 0 && `, ${german(discount)} % Rabatt`}
              </span>
              {hasPrices && (
                <span className="doc-wide">
                  {days === null
                    ? units[item.unit].choice
                    : `${days === 1 ? '1 Tag' : `${days} Tage`}, Faktor ${german(factor)}`}
                </span>
              )}
              {item.isOptional && ', optional'}
            </span>
          </span>
        </button>
        <div className="doc-item__cell doc-wide">{quantityInput(true)}</div>
        {hasPrices && (
          <>
            <div className="doc-item__cell doc-item__cell--price doc-wide">{priceInput(true)}</div>
            <div className="doc-item__cell doc-wide">{discountInput(true)}</div>
            <span className="doc-item__sum">
              {priceCents === null ? (
                <span className="app-warning">fehlt</span>
              ) : item.isOptional ? (
                `(${formatEuro(itemCents(item))})`
              ) : (
                formatEuro(itemCents(item))
              )}
            </span>
          </>
        )}
      </div>
      {isOpen && (
        <div className="doc-item__more">
          <TextInput
            label="Bezeichnung"
            value={name}
            maxLength={limits.name}
            onChange={(next) => onChange({ name: next })}
          />
          <div className="doc-pairs doc-narrow-grid">
            {quantityInput(false)}
            {hasPrices && priceInput(false)}
            {hasPrices && discountInput(false)}
          </div>
          <label className="cs-field">
            <span className="cs-field__label">Beschreibung</span>
            <textarea
              className="cs-input app-textarea"
              rows={2}
              maxLength={limits.description}
              value={item.description}
              onChange={(event) => onChange({ description: event.target.value })}
            />
          </label>
          {hasPrices && (
            <div className="doc-pairs">
              <NumberInput
                label="Miettage"
                value={days}
                max={366}
                isWhole
                placeholder="keine"
                onChange={(next) =>
                  onChange({
                    days: next || null,
                    factor: next
                      ? rentalFactor(item.usesScale ? 'scale' : 'daily', next, scale)
                      : 1,
                  })
                }
              />
              <NumberInput
                label="Faktor"
                value={factor}
                max={1000}
                hint={days !== null && (item.usesScale ? 'Aus der Mietstaffel' : 'Jeder Tag voll')}
                onChange={(next) => onChange({ factor: next ?? 1 })}
              />
              <Select
                label="Einheit"
                value={item.unit}
                options={serviceUnits.map((value) => ({ value, label: units[value].choice }))}
                onChange={(next) => onChange({ unit: next as ServiceUnit })}
              />
            </div>
          )}
          {hasPrices && (
            <Check
              label="Optional: steht dabei, zählt aber nicht zur Summe"
              isOn={item.isOptional}
              onChange={(next) => onChange({ isOptional: next })}
            />
          )}
          <div className="doc-item__actions">
            {groups.length > 1 && (
              <Select
                label="Gruppe"
                value={groupId}
                options={groups.map((one) => ({ value: one.id, label: one.name || 'Ohne Namen' }))}
                onChange={onMoveTo}
              />
            )}
            <IconButton label={`${name} nach oben`} disabled={isFirst} onClick={() => onMove(-1)}>
              <ArrowUp className="cs-icon" aria-hidden />
            </IconButton>
            <IconButton label={`${name} nach unten`} disabled={isLast} onClick={() => onMove(1)}>
              <ArrowDown className="cs-icon" aria-hidden />
            </IconButton>
            <button type="button" className="cs-button cs-button--quiet" onClick={onRemove}>
              <Trash2 className="cs-icon" aria-hidden />
              Entfernen
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="cs-button cs-button--icon cs-button--quiet"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="cs-field">
      <span className="cs-field__label">{label}</span>
      <span className="cs-select">
        <select
          className="cs-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((one) => (
            <option key={one.value} value={one.value}>
              {one.label}
            </option>
          ))}
        </select>
        <ChevronDown className="cs-icon" aria-hidden />
      </span>
    </label>
  );
}
