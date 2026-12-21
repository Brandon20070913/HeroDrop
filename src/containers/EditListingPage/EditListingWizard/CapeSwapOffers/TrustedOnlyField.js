import React from 'react';
import { useField } from 'react-final-form';
import { useSelector } from 'react-redux';

import { useIntl } from '../../../../util/reactIntl';
import { sealedSettingsOf } from '../../../../ducks/capeswapSealed.duck';
import { priceAllowsTrustedOnly } from '../../../../util/capeswapSealedCore';
import settings from '../../../../config/configSealedProtection';

import { FieldCheckbox } from '../../../../components';

// The look of the price step's other field groups (Add a Protector, Offers)
import css from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

const FIELD = 'capeswapTrustedOnly';

/**
 * The price step's starting value: off unless the seller turned it on.
 *
 * @param {Object?} publicData
 * @returns {Object}
 */
export const trustedOnlyInitialValues = publicData => ({
  [FIELD]: publicData?.[settings.trusted.listingKey] === true,
});

/**
 * What the price step saves: true while on and the price is $500 or more ($150 or more while
 * anti-swap round 2 is on), else null (which takes it away). The server checks the price again
 * at checkout.
 *
 * @param {Object} values the form's values
 * @param {Object?} options { antiSwap }
 * @returns {Object} public data
 */
export const trustedOnlyUpdate = (values, options) => ({
  [settings.trusted.listingKey]:
    values?.[FIELD] === true && priceAllowsTrustedOnly(values?.price, options) ? true : null,
});

/**
 * CapeSwap sealed item protection, Fix 5: "Only sell to trusted buyers", for a listing of $500 or
 * more ($150 or more while anti-swap round 2 is on). Off by default. A trusted buyer has 3 completed purchases and no lost claims. Shows only
 * while the protection is on.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @returns {JSX.Element|null}
 */
const TrustedOnlyField = props => {
  const { formId } = props;
  const intl = useIntl();
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2: from $150 while ANTI_SWAP_PLUS is on (the $500 signature and insurance
  // rule for shipping doesn't change)
  const antiSwap = sealedSettings.antiSwap === true;
  const { input: priceInput } = useField('price', { subscription: { value: true } });
  const { input: onInput } = useField(FIELD, { type: 'checkbox', subscription: { value: true } });
  if (!sealedOn || !priceAllowsTrustedOnly(priceInput.value, { antiSwap })) {
    return null;
  }
  const hintId = `${formId}.${FIELD}Hint`;
  const values = { count: settings.trusted.minCompletedPurchases };
  const hintKey = antiSwap
    ? 'CapeSwapAntiSwap.trusted.sellHint'
    : 'CapeSwapSealed.trusted.sellHint';
  return (
    <fieldset className={css.group}>
      <legend className={css.groupTitle}>
        {intl.formatMessage({ id: 'CapeSwapSealed.trusted.sellTitle' })}
      </legend>
      <p id={hintId} className={css.hint}>
        {intl.formatMessage({ id: hintKey }, values)}
      </p>
      <FieldCheckbox
        id={`${formId}.${FIELD}`}
        name={FIELD}
        className={css.input}
        label={intl.formatMessage({ id: 'CapeSwapSealed.trusted.sellLabel' })}
        aria-describedby={hintId}
      />
      {onInput.checked ? (
        <p className={css.hint} role="status">
          {intl.formatMessage({ id: 'CapeSwapSealed.trusted.sellWarning' })}
        </p>
      ) : null}
    </fieldset>
  );
};

export default TrustedOnlyField;
