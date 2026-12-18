import React from 'react';
import { Field } from 'react-final-form';

import configFeatures22 from '../../config/configFeatures22';
import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { SHIPS_TO_US_ONLY, shipsToOf } from '../../util/capeswapShipsToCore';

import css from './CapeSwapShipsTo.module.css';

export const SHIPS_TO_FIELD = 'capeswapShipsTo';
const OPTIONS = configFeatures22.shipsToOptions;

/**
 * CapeSwap Ships to my country (22 features, 12) in the delivery step of the listing form:
 * "Ships to" United States only, United States and Canada, or Worldwide. United States only
 * is picked until the seller says otherwise.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {boolean} props.shippingEnabled the seller offers shipping
 * @returns {JSX.Element|null}
 */
export const ShipsToField = props => {
  const { formId, shippingEnabled } = props;
  const isOn = useFeature22('shipsTo');
  if (!isOn || !shippingEnabled) {
    return null;
  }
  const hintId = `${formId}.shipsToHint`;
  return (
    <fieldset className={css.group} aria-describedby={hintId}>
      <legend className={css.groupTitle}>
        <FormattedMessage id="HeroDrop.shipsTo.form.legend" />
      </legend>
      {OPTIONS.length === 1 ? (
        // One choice (the US-only launch rule): a plain line, not a question
        <p id={hintId} className={css.hint}>
          <FormattedMessage id={`HeroDrop.shipsTo.glance.${OPTIONS[0]}`} />
        </p>
      ) : (
        <p id={hintId} className={css.hint}>
          <FormattedMessage id="HeroDrop.shipsTo.form.hint" />
        </p>
      )}
      {OPTIONS.length === 1
        ? null
        : OPTIONS.map(option => (
            <label key={option} className={css.choice}>
              <Field
                id={`${formId}.shipsTo.${option}`}
                name={SHIPS_TO_FIELD}
                component="input"
                type="radio"
                value={option}
              />
              <span>
                <FormattedMessage id={`HeroDrop.shipsTo.option.${option}`} />
              </span>
            </label>
          ))}
      {OPTIONS.length === 1 ? null : (
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.shipsTo.form.customsHint" />
        </p>
      )}
    </fieldset>
  );
};

/**
 * The delivery step's starting value: what the listing says, or United States only.
 */
export const shipsToInitialValues = publicData => ({ [SHIPS_TO_FIELD]: shipsToOf(publicData) });

/**
 * The form value only (to keep it when the form starts again).
 */
export const pickShipsToValue = values => ({
  [SHIPS_TO_FIELD]: OPTIONS.includes(values?.[SHIPS_TO_FIELD])
    ? values[SHIPS_TO_FIELD]
    : SHIPS_TO_US_ONLY,
});

/**
 * What the delivery step saves. The older yes or no answer ("Ships internationally") is kept
 * in step, so anything that still reads it stays right. Nothing while the feature is off or
 * shipping isn't offered (what was saved stays).
 *
 * @param {Object} values the form values
 * @param {boolean} isOn
 * @param {boolean} shippingEnabled
 * @returns {Object} public data keys
 */
export const shipsToUpdate = (values, isOn, shippingEnabled) => {
  if (!isOn || !shippingEnabled) {
    return {};
  }
  const shipsTo = pickShipsToValue(values)[SHIPS_TO_FIELD];
  return { shipsTo, shipsInternationally: shipsTo === SHIPS_TO_US_ONLY ? 'no' : 'yes' };
};

// The older yes or no field from Console. While "Ships to" is on, the three-way choice
// replaces it: the form and the listing page leave the older one out.
export const OLDER_SHIPS_FIELD = 'shipsInternationally';
export const withoutOlderShipsField = (listingFields, isOn) =>
  isOn ? (listingFields || []).filter(f => f?.key !== OLDER_SHIPS_FIELD) : listingFields;
