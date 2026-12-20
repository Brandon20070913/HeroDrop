import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatCents } from '../../util/capeswapOffers';

import { NamedLink } from '../../components';

import css from './CapeSwapOffers.module.css';

const BRANDS = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
};

/**
 * CapeSwap offers, Build 6B (OFFERS_AUTOPAY): the "Pay automatically if the seller accepts"
 * tick box, where a buyer names an amount (the offer sheet, and the next offer on the Offers
 * tab).
 *
 * The box is never ticked for the buyer. Beside it the buyer reads which card is charged, how
 * much, where the order ships, and what happens when the charge fails. A buyer without a
 * saved card or a saved address reads what to save first instead. The server checks all of it
 * again when the offer is sent and when the seller accepts.
 *
 * @component
 * @param {Object} props
 * @param {string} props.id the tick box's id
 * @param {Object|null} props.info from the server: { ready, needs, card: { brand, last4 },
 *   addressLines }. null: the build is off or the listing does not ship (nothing is shown).
 * @param {number|null} props.totalInCents the amount plus the listed shipping, once an amount
 *   is typed
 * @param {boolean} props.checked
 * @param {Function} props.onChange (checked: boolean) => void
 * @param {boolean?} props.disabled
 * @returns {JSX.Element|null}
 */
export const AutopayChoice = props => {
  const { id, info, totalInCents, checked, onChange, disabled = false } = props;
  const intl = useIntl();
  if (!info) {
    return null;
  }
  const paymentMethodsLink = (
    <NamedLink name="PaymentMethodsPage" className={css.link}>
      <FormattedMessage id="HeroDrop.offers.autopay.needCardLink" />
    </NamedLink>
  );
  // CapeSwap US address: a saved address with no state or no 5-digit ZIP code is fixed on the
  // Addresses page first
  const addressesLink = (
    <NamedLink name="CapeSwapAddressesPage" className={css.link}>
      <FormattedMessage id="HeroDrop.offers.autopay.addressesLink" />
    </NamedLink>
  );
  if (!info.ready) {
    const needs = Array.isArray(info.needs) ? info.needs : [];
    // Sealed item protection: a factory sealed item is paid at checkout
    const key = needs.includes('sealed')
      ? 'needSealed'
      : needs.includes('ships-to')
      ? 'needShipsTo'
      : needs.includes('address-fix')
      ? 'needAddressFix'
      : needs.includes('card') && needs.includes('address')
      ? 'needBoth'
      : needs.includes('card')
      ? 'needCard'
      : 'needAddress';
    return (
      <div className={css.autopay}>
        <p className={css.autopayTitle}>
          <FormattedMessage id="HeroDrop.offers.autopay.label" />
        </p>
        <p className={css.hint}>
          <FormattedMessage
            id={`HeroDrop.offers.autopay.${key}`}
            values={{ link: paymentMethodsLink, addressesLink }}
          />
        </p>
      </div>
    );
  }

  const detailsId = `${id}.details`;
  const brand = BRANDS[`${info.card?.brand || ''}`.toLowerCase()] || 'none';
  const address = (info.addressLines || []).filter(Boolean).join(', ');
  const values = {
    brand,
    last4: info.card?.last4 || '',
    address,
    total: Number.isInteger(totalInCents) ? formatCents(intl, totalInCents) : '',
  };
  return (
    <div className={css.autopay}>
      <label className={css.autopayLabel} htmlFor={id}>
        <input
          id={id}
          className={css.autopayBox}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
          aria-describedby={detailsId}
        />
        <span>
          <FormattedMessage id="HeroDrop.offers.autopay.label" />
        </span>
      </label>
      <div id={detailsId} className={css.autopayDetails}>
        <p className={css.hint}>
          <FormattedMessage
            id={
              values.total
                ? 'HeroDrop.offers.autopay.detailsTotal'
                : 'HeroDrop.offers.autopay.detailsNoTotal'
            }
            values={values}
          />
        </p>
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.offers.autopay.shipsTo" values={values} />
        </p>
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.offers.autopay.more" />
        </p>
      </div>
    </div>
  );
};

export default AutopayChoice;
