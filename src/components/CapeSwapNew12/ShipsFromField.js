import React from 'react';
import { Field, useField } from 'react-final-form';

import { useConfiguration } from '../../context/configurationContext';
import getCountryCodes from '../../translations/countryCodes';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useNew12 } from '../../util/capeswapNew12';
import { COUNTRY_FIELD, REGION_FIELD, US, US_REGIONS } from '../../util/capeswapShipsFrom';

import css from './ShipsFromField.module.css';

/**
 * CapeSwap new 12 (4): "Ships from" in the delivery step of the listing form: a country and,
 * in the United States, a state. Only the state or country is shown to buyers.
 * Switch: NEW12_SHIPS_FROM_ENABLED. Off, or no shipping offered: nothing shows.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {boolean} props.shippingEnabled the seller offers shipping
 * @returns {JSX.Element|null}
 */
const ShipsFromField = props => {
  const { formId, shippingEnabled } = props;
  const isOn = useNew12('shipsFrom');
  const intl = useIntl();
  const config = useConfiguration();
  const country = useField(COUNTRY_FIELD, { subscription: { value: true } }).input.value || US;
  if (!isOn || !shippingEnabled) {
    return null;
  }
  const countries = getCountryCodes(config?.localization?.locale);
  const hintId = `${formId}.shipsFromHint`;
  const countryId = `${formId}.shipsFromCountry`;
  const regionId = `${formId}.shipsFromRegion`;
  return (
    <fieldset className={css.group} aria-describedby={hintId}>
      <legend className={css.groupTitle}>
        <FormattedMessage id="HeroDrop.new12.shipsFrom.legend" />
      </legend>
      <p id={hintId} className={css.hint}>
        <FormattedMessage id="HeroDrop.new12.shipsFrom.hint" />
      </p>
      <div className={css.row}>
        <label className={css.label} htmlFor={countryId}>
          <FormattedMessage id="HeroDrop.new12.shipsFrom.country" />
        </label>
        <Field id={countryId} name={COUNTRY_FIELD} component="select" className={css.select}>
          {countries.map(c => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </Field>
      </div>
      {country === US ? (
        <div className={css.row}>
          <label className={css.label} htmlFor={regionId}>
            <FormattedMessage id="HeroDrop.new12.shipsFrom.state" />
          </label>
          <Field id={regionId} name={REGION_FIELD} component="select" className={css.select}>
            <option value="">
              {intl.formatMessage({ id: 'HeroDrop.new12.shipsFrom.pickState' })}
            </option>
            {US_REGIONS.map(r => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </Field>
        </div>
      ) : null}
    </fieldset>
  );
};

export default ShipsFromField;
