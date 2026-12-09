import React from 'react';

import configFirsts from '../../config/configFirsts';
import { useIntl } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useFirst } from '../../util/capeswapFirsts';
import { protectorOf } from '../../util/capeswapFirstsCore';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';

import css from './CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

const PROTECTOR_RULES = {
  types: configFirsts.protectorTypes,
  maxCents: configFirsts.protectorMaxCents,
};

/**
 * CapeSwap Add a Protector (13): the protector a listing offers, { type, price: Money }, or
 * null when it offers none.
 *
 * @param {Object?} listing
 * @returns {{ type: string, price: Money }|null}
 */
export const protectorOfListing = listing => {
  const { publicData, price } = listing?.attributes || {};
  const protector = protectorOf(publicData, PROTECTOR_RULES);
  const currency = price?.currency || 'USD';
  return protector
    ? { type: protector.type, price: new Money(protector.priceCents, currency) }
    : null;
};

/**
 * React hook: the protector a listing offers while Add a Protector is on, or null.
 */
export const useProtectorOffer = listing => {
  const isOn = useFirst('protector');
  return isOn ? protectorOfListing(listing) : null;
};

/**
 * "+ $4.00 Pop protector, shipped with it." The price follows the currency picker (an
 * estimate, marked "approx."); the order is paid in US dollars.
 *
 * @param {Object} intl
 * @param {{ type: string, price: Money }} offer
 * @param {Function} formatEstimate from useEstimateFormatter
 * @returns {string}
 */
const choiceWords = (intl, offer, formatEstimate) => {
  const estimate = formatEstimate(offer.price);
  const price = estimate
    ? intl.formatMessage({ id: 'HeroDrop.currency.about' }, { price: estimate })
    : formatMoney(intl, offer.price);
  return intl.formatMessage(
    { id: 'HeroDrop.firsts.protector.addLabel' },
    { price, type: intl.formatMessage({ id: `HeroDrop.firsts.protector.type.${offer.type}` }) }
  );
};

/**
 * The buyer's checkbox at checkout (the listing page uses ProtectorField, the same words in
 * its order form).
 *
 * @component
 * @param {Object} props
 * @param {string} props.id
 * @param {{ type: string, price: Money }} props.offer from useProtectorOffer
 * @param {boolean} props.checked
 * @param {Function} props.onChange (checked) => void
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.busy] the new price is on its way
 * @returns {JSX.Element|null}
 */
const ProtectorChoice = props => {
  const { id, offer, checked, onChange, disabled = false, busy = false } = props;
  const intl = useIntl();
  const formatEstimate = useEstimateFormatter(intl);
  if (!offer) {
    return null;
  }
  return (
    <div className={css.checkoutCard} aria-busy={busy}>
      <label className={css.checkoutChoice} htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
        />
        <span>{choiceWords(intl, offer, formatEstimate)}</span>
      </label>
    </div>
  );
};

/**
 * The words of the checkbox, for the listing page's order form (a Final Form field there).
 */
export const useProtectorWords = offer => {
  const intl = useIntl();
  const formatEstimate = useEstimateFormatter(intl);
  return offer ? choiceWords(intl, offer, formatEstimate) : null;
};

export default ProtectorChoice;
