import React from 'react';

import configCapeSwapShipping from '../../../../config/configCapeSwapShipping';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoneyShort } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';

import css from './EditListingDeliveryForm.module.css';

const { Money } = sdkTypes;

/**
 * The presets from the config, checked: a known id and a dollar amount over 0.
 */
export const shippingPresets = (presets = configCapeSwapShipping.presets) =>
  (Array.isArray(presets) ? presets : [])
    .filter(p => p && typeof p.id === 'string' && Number.isFinite(p.usd) && p.usd > 0)
    .map(p => ({ id: p.id, cents: Math.round(p.usd * 100) }));

/**
 * CapeSwap shipping presets (fix #38 of the "50 fixes" job): "Comic or card $5", "Small figure
 * $8" and so on, above the shipping fee. A tap puts the amount in the fee box; the seller can
 * still change it. The amounts are in src/config/configCapeSwapShipping.js (presets).
 *
 * @component
 * @param {Object} props
 * @param {string} props.currency the marketplace currency (presets only in US dollars)
 * @param {Object?} props.value the shipping fee now (Money)
 * @param {boolean} props.disabled
 * @param {Function} props.onPick (Money) => void
 * @returns {JSX.Element|null}
 */
const ShippingPresets = props => {
  const { currency, value, disabled, onPick } = props;
  const intl = useIntl();
  const presets = shippingPresets();
  if (currency !== 'USD' || presets.length === 0) {
    return null;
  }
  const current = value instanceof Money && value.currency === 'USD' ? value.amount : null;
  return (
    <div className={css.presets} role="group" aria-labelledby="shipping-presets-title">
      <p id="shipping-presets-title" className={css.presetsTitle}>
        <FormattedMessage id="HeroDrop.shippingPresets.title" />
      </p>
      <div className={css.presetButtons}>
        {presets.map(p => (
          <button
            key={p.id}
            type="button"
            className={css.presetButton}
            aria-pressed={current === p.cents}
            disabled={disabled}
            onClick={() => onPick(new Money(p.cents, 'USD'))}
          >
            <FormattedMessage
              id="HeroDrop.shippingPresets.option"
              values={{
                name: intl.formatMessage({ id: `HeroDrop.shippingPresets.${p.id}` }),
                price: formatMoneyShort(intl, new Money(p.cents, 'USD')),
              }}
            />
          </button>
        ))}
      </div>
      <p className={css.presetsNote}>
        <FormattedMessage id="HeroDrop.shippingPresets.note" />
      </p>
    </div>
  );
};

export default ShippingPresets;
