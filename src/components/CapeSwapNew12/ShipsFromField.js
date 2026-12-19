import React from 'react';
import { Field } from 'react-final-form';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useNew12 } from '../../util/capeswapNew12';
import { REGION_FIELD, US_REGIONS } from '../../util/capeswapShipsFrom';

import css from './ShipsFromField.module.css';

/**
 * CapeSwap new 12 (4): "Ships from" in the delivery step of the listing form: a US state.
 * CapeSwap ships within the United States only (Dec 18, 2026), so there is no country to pick:
 * the country is always the United States. Only the state is shown to buyers.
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
  if (!isOn || !shippingEnabled) {
    return null;
  }
  const hintId = `${formId}.shipsFromHint`;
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
    </fieldset>
  );
};

export default ShipsFromField;
