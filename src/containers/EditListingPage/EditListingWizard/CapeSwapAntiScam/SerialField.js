import React from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { antiScamOf } from '../../../../ducks/capeswapSealed.duck';
import { cleanSerial } from '../../../../util/capeswapAntiScamCore';
import settings from '../../../../config/configAntiScam';

import { FieldTextInput } from '../../../../components';

// The look of the price step's other field groups (Add a Protector, Offers)
import css from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

const FIELD = 'capeswapSerialOrBarcode';
const KEY = settings.lockedNumbers.serialKey;

/**
 * The price step's starting value.
 *
 * @param {Object?} publicData
 * @returns {Object}
 */
export const serialInitialValues = publicData => ({
  [FIELD]: typeof publicData?.[KEY] === 'string' ? publicData[KEY] : '',
});

/**
 * What the price step saves: the cleaned number, or null (which takes it away).
 *
 * @param {Object} values the form's values
 * @returns {Object} public data
 */
export const serialUpdate = values => ({
  [KEY]: cleanSerial(values?.[FIELD]) || null,
});

/**
 * CapeSwap anti-scam layer 2: an optional serial number or barcode, shown on the listing and
 * saved on the order at checkout, so a return can be compared with it. The grading company and
 * certificate number are asked above (Professionally graded?); the edition number in the
 * listing's details. Shows only while ANTI_SCAM_LOCKED_NUMBERS is on.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @returns {JSX.Element|null}
 */
const SerialField = props => {
  const { formId } = props;
  const intl = useIntl();
  const { lockedNumbers } = useSelector(antiScamOf);
  if (!lockedNumbers) {
    return null;
  }
  const hintId = `${formId}.${FIELD}Hint`;
  return (
    <fieldset className={css.group}>
      <legend className={css.groupTitle}>
        <FormattedMessage id="CapeSwapAntiScam.serial.title" />
      </legend>
      <p id={hintId} className={css.hint}>
        <FormattedMessage id="CapeSwapAntiScam.serial.hint" />
      </p>
      <FieldTextInput
        id={`${formId}.serialOrBarcode`}
        name={FIELD}
        type="text"
        autoComplete="off"
        spellCheck={false}
        maxLength={settings.lockedNumbers.serialMax}
        label={intl.formatMessage({ id: 'CapeSwapAntiScam.serial.label' })}
        placeholder={intl.formatMessage({ id: 'CapeSwapAntiScam.serial.placeholder' })}
        validate={value =>
          !`${value || ''}`.trim() || cleanSerial(value)
            ? undefined
            : intl.formatMessage({ id: 'CapeSwapAntiScam.serial.invalid' })
        }
        aria-describedby={hintId}
      />
    </fieldset>
  );
};

export default SerialField;
