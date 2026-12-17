import React from 'react';
import { useField } from 'react-final-form';

import appSettings from '../../../../config/settings';
import { useIntl } from '../../../../util/reactIntl';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { autoAmountsOf, offersAllowed } from '../../../../util/capeswapOffersCore';
import { useOffersOn } from '../../../../util/capeswapOffers';

import { FieldCheckbox, FieldCurrencyInput } from '../../../../components';

// The look of the price step's other field groups (Add a Protector)
import css from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

const settings = require('../../../../config/configCapeSwapBuying');
const rules = () => settings.offers || {};

const centsOf = money =>
  money instanceof Money && Number.isInteger(money.amount) && money.amount > 0
    ? money.amount
    : null;

/**
 * The price step's starting values for offers: "Allow offers" (on unless the seller turned it
 * off) and the two hidden amounts.
 *
 * @param {Object} listing the seller's own listing (its private data holds the amounts)
 * @param {string} currency
 * @returns {Object}
 */
export const offerInitialValues = (listing, currency) => {
  const { publicData, privateData } = listing?.attributes || {};
  const auto = autoAmountsOf(privateData, null);
  return {
    capeswapOffersAllowed: offersAllowed(publicData),
    capeswapOfferAccept: auto.acceptInCents ? new Money(auto.acceptInCents, currency) : null,
    capeswapOfferDecline: auto.declineInCents ? new Money(auto.declineInCents, currency) : null,
  };
};

/**
 * What the price step saves for offers. The switch goes in the listing's public data (only
 * when it is off; null takes the note away again). The two amounts go in its private data,
 * which only the seller and CapeSwap's server can read: buyers never see them.
 *
 * @param {Object} values the form's values
 * @returns {{ publicData: Object, privateData: Object }}
 */
export const offerUpdate = values => {
  const allowed = values?.capeswapOffersAllowed !== false;
  const acceptInCents = allowed ? centsOf(values?.capeswapOfferAccept) : null;
  const declineInCents = allowed ? centsOf(values?.capeswapOfferDecline) : null;
  return {
    publicData: { [rules().offKey || 'capeswapOffersOff']: allowed ? null : true },
    privateData: {
      [rules().autoKey || 'capeswapOfferAuto']:
        acceptInCents || declineInCents ? { acceptInCents, declineInCents } : null,
    },
  };
};

/**
 * CapeSwap offers (Build 6, OFFERS): the price step's "Offers". A switch "Allow offers" (on
 * for every listing unless the seller turns it off), and two optional amounts only the seller
 * sees: accept at once at or above one, decline at once below the other. Shows only while
 * offers are on, and only for a price in US dollars.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {string} props.currency the marketplace currency (US dollars)
 * @returns {JSX.Element|null}
 */
export const OfferFields = props => {
  const { formId, currency } = props;
  const intl = useIntl();
  const isOn = useOffersOn();
  const { input: allowedInput } = useField('capeswapOffersAllowed', {
    type: 'checkbox',
    subscription: { value: true },
  });
  if (!isOn || currency !== 'USD') {
    return null;
  }
  const allowed = allowedInput.checked !== false;
  const belowPrice = (value, allValues) => {
    const amount = centsOf(value);
    const price = centsOf(allValues?.price);
    return amount == null || price == null || amount < price
      ? undefined
      : intl.formatMessage({ id: 'HeroDrop.offers.sell.belowPrice' });
  };
  const declineCheck = (value, allValues) => {
    const first = belowPrice(value, allValues);
    if (first) {
      return first;
    }
    const amount = centsOf(value);
    const accept = centsOf(allValues?.capeswapOfferAccept);
    return amount == null || accept == null || amount <= accept
      ? undefined
      : intl.formatMessage({ id: 'HeroDrop.offers.sell.declineAboveAccept' });
  };
  const hintId = `${formId}.capeswapOffersHint`;
  return (
    <fieldset className={css.group}>
      <legend className={css.groupTitle}>
        {intl.formatMessage({ id: 'HeroDrop.offers.sell.title' })}
      </legend>
      <p id={hintId} className={css.hint}>
        {intl.formatMessage({ id: 'HeroDrop.offers.sell.hint' })}
      </p>
      <FieldCheckbox
        id={`${formId}.capeswapOffersAllowed`}
        name="capeswapOffersAllowed"
        className={css.input}
        label={intl.formatMessage({ id: 'HeroDrop.offers.sell.allow' })}
        aria-describedby={hintId}
      />
      {allowed ? (
        <>
          <div className={css.twoInputs}>
            <FieldCurrencyInput
              id={`${formId}.capeswapOfferAccept`}
              name="capeswapOfferAccept"
              className={css.input}
              label={intl.formatMessage({ id: 'HeroDrop.offers.sell.acceptLabel' })}
              placeholder={intl.formatMessage({ id: 'HeroDrop.offers.sell.amountPlaceholder' })}
              currencyConfig={appSettings.getCurrencyFormatting(currency)}
              validate={belowPrice}
            />
            <FieldCurrencyInput
              id={`${formId}.capeswapOfferDecline`}
              name="capeswapOfferDecline"
              className={css.input}
              label={intl.formatMessage({ id: 'HeroDrop.offers.sell.declineLabel' })}
              placeholder={intl.formatMessage({ id: 'HeroDrop.offers.sell.amountPlaceholder' })}
              currencyConfig={appSettings.getCurrencyFormatting(currency)}
              validate={declineCheck}
            />
          </div>
          <p className={css.hint}>{intl.formatMessage({ id: 'HeroDrop.offers.sell.hidden' })}</p>
        </>
      ) : null}
    </fieldset>
  );
};

export default OfferFields;
