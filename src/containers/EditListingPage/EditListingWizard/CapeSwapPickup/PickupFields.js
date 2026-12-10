import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import configFeatures22 from '../../../../config/configFeatures22';
import { AREA_MIN, ADDRESS_MIN } from '../../../../util/capeswapPickupCore';
import { FieldCheckbox, FieldTextInput } from '../../../../components';

import css from './PickupFields.module.css';

const longEnough = (min, message) => value =>
  typeof value === 'string' && value.trim().length >= min ? undefined : message;

/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the seller's pickup choice in
 * the delivery step of the listing form. Two plain boxes: the area anyone may see, and the
 * address only a buyer who paid is shown.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {boolean} props.pickupEnabled is "Local pickup" ticked?
 * @returns {JSX.Element}
 */
const PickupFields = ({ formId, pickupEnabled }) => {
  const intl = useIntl();
  const text = id => intl.formatMessage({ id });
  return (
    <div className={css.root}>
      <FieldCheckbox
        id={`${formId}.pickup`}
        className={css.checkbox}
        name="deliveryOptions"
        label={text('HeroDrop.pickup.form.label')}
        value="pickup"
      />
      <div className={classNames(css.fields, { [css.disabled]: !pickupEnabled })}>
        <FieldTextInput
          className={css.input}
          type="text"
          name="pickupArea"
          id={`${formId}.pickupArea`}
          label={text('HeroDrop.pickup.form.areaLabel')}
          placeholder={text('HeroDrop.pickup.form.areaPlaceholder')}
          maxLength={configFeatures22.pickupAreaMax}
          disabled={!pickupEnabled}
          validate={
            pickupEnabled ? longEnough(AREA_MIN, text('HeroDrop.pickup.form.areaRequired')) : null
          }
          // A new key registers the box again when its check changes
          key={pickupEnabled ? 'areaValidation' : 'noAreaValidation'}
        />
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.pickup.form.areaHint" />
        </p>
        <FieldTextInput
          className={css.input}
          type="text"
          name="pickupAddress"
          id={`${formId}.pickupAddress`}
          label={text('HeroDrop.pickup.form.addressLabel')}
          placeholder={text('HeroDrop.pickup.form.addressPlaceholder')}
          maxLength={configFeatures22.pickupAddressMax}
          autoComplete="off"
          disabled={!pickupEnabled}
          validate={
            pickupEnabled
              ? longEnough(ADDRESS_MIN, text('HeroDrop.pickup.form.addressRequired'))
              : null
          }
          key={pickupEnabled ? 'addressValidation' : 'noAddressValidation'}
        />
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.pickup.form.addressHint" />
        </p>
        <p className={css.safety}>
          <FormattedMessage id="HeroDrop.pickup.form.howItWorks" />
        </p>
      </div>
    </div>
  );
};

export default PickupFields;
