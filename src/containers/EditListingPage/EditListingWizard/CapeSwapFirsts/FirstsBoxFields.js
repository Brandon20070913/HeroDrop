import React from 'react';

import { useIntl } from '../../../../util/reactIntl';
import { useFirst } from '../../../../util/capeswapFirsts';

import { FieldTextInput } from '../../../../components';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Delivery Heads-Up (9): the delivery step's optional "Shipping box size and weight",
 * shown while shipping is offered. Saved in the listing's public data as numbers:
 * boxWeightLb (pounds), boxLengthIn, boxWidthIn, boxHeightIn (inches). All four or none.
 */

// Form field name -> public data key, and the largest number each takes
export const BOX_FIELDS = [
  { name: 'firstsBoxWeightLb', key: 'boxWeightLb', label: 'weightLabel', max: 150 },
  { name: 'firstsBoxLengthIn', key: 'boxLengthIn', label: 'lengthLabel', max: 108 },
  { name: 'firstsBoxWidthIn', key: 'boxWidthIn', label: 'widthLabel', max: 108 },
  { name: 'firstsBoxHeightIn', key: 'boxHeightIn', label: 'heightLabel', max: 108 },
];

const isBlank = value => value == null || `${value}`.trim() === '';

// "12.5" -> 12.5, rounded to one decimal; anything else -> null
const numberOf = value => {
  if (isBlank(value)) {
    return null;
  }
  const n = Number(`${value}`.trim().replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
};

/**
 * The check of one box field: a number from 0.1 to its largest, and all four or none.
 */
export const boxFieldCheck = (intl, field) => (value, allValues) => {
  const anyFilled = BOX_FIELDS.some(f => !isBlank(allValues?.[f.name]));
  if (isBlank(value)) {
    return anyFilled ? intl.formatMessage({ id: 'HeroDrop.firsts.boxSize.needAll' }) : undefined;
  }
  const n = numberOf(value);
  return n != null && n >= 0.1 && n <= field.max
    ? undefined
    : intl.formatMessage({ id: 'HeroDrop.firsts.boxSize.numberInvalid' }, { max: field.max });
};

/**
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {boolean} props.shippingEnabled
 * @returns {JSX.Element|null}
 */
export const FirstsBoxFields = props => {
  const { formId, shippingEnabled } = props;
  const intl = useIntl();
  const isOn = useFirst('deliveryHeadsUp');
  if (!isOn || !shippingEnabled) {
    return null;
  }
  const hintId = `${formId}.firstsBoxHint`;
  return (
    <fieldset className={css.group}>
      <legend className={css.groupTitle}>
        {intl.formatMessage({ id: 'HeroDrop.firsts.boxSize.formTitle' })}
      </legend>
      <p id={hintId} className={css.hint}>
        {intl.formatMessage({ id: 'HeroDrop.firsts.boxSize.hint' })}
      </p>
      <div className={css.fourInputs}>
        {BOX_FIELDS.map(field => (
          <FieldTextInput
            key={field.name}
            id={`${formId}.${field.name}`}
            name={field.name}
            className={css.input}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            label={intl.formatMessage({ id: `HeroDrop.firsts.boxSize.${field.label}` })}
            validate={boxFieldCheck(intl, field)}
            aria-describedby={hintId}
          />
        ))}
      </div>
    </fieldset>
  );
};

/**
 * The delivery step's starting values for the box.
 */
export const firstsBoxInitialValues = publicData =>
  BOX_FIELDS.reduce((all, f) => {
    const n = publicData?.[f.key];
    return { ...all, [f.name]: typeof n === 'number' && Number.isFinite(n) ? `${n}` : '' };
  }, {});

// The helper's names for the box sides
const HELPER_SIDES = { boxLengthIn: 'lengthIn', boxWidthIn: 'widthIn', boxHeightIn: 'heightIn' };

/**
 * Shipping price helper "Use this price": its box size and weight for the box fields, only
 * when all four are still blank (what the seller typed is kept).
 *
 * @param {Object} values the form values now
 * @param {Object?} parcel { lengthIn, widthIn, heightIn, weightLb } numbers
 * @returns {Object|null} the four form values, or null when nothing should change
 */
export const helperBoxValues = (values, parcel) => {
  const from = f => (f.key === 'boxWeightLb' ? parcel?.weightLb : parcel?.[HELPER_SIDES[f.key]]);
  const allBlank = BOX_FIELDS.every(f => isBlank(values?.[f.name]));
  const fits = BOX_FIELDS.every(f => {
    const n = numberOf(from(f));
    return n != null && n >= 0.1 && n <= f.max;
  });
  return allBlank && fits
    ? BOX_FIELDS.reduce((all, f) => ({ ...all, [f.name]: `${numberOf(from(f))}` }), {})
    : null;
};

/**
 * The listing's public data for the Shipping price helper's box ("Use this price"), saved with
 * the Delivery step: CapeSwap labels start from it when the listing has no box of its own.
 *
 * @param {Object?} parcel { lengthIn, widthIn, heightIn, weightLb } numbers, or null
 * @param {boolean} shippingEnabled
 * @returns {Object} { capeswapHelperBox } or {}
 */
export const helperBoxUpdate = (parcel, shippingEnabled) => {
  const whole =
    !!parcel &&
    BOX_FIELDS.every(f => {
      const n = numberOf(f.key === 'boxWeightLb' ? parcel.weightLb : parcel[HELPER_SIDES[f.key]]);
      return n != null && n >= 0.1 && n <= f.max;
    });
  return shippingEnabled && whole
    ? {
        capeswapHelperBox: {
          lengthIn: numberOf(parcel.lengthIn),
          widthIn: numberOf(parcel.widthIn),
          heightIn: numberOf(parcel.heightIn),
          weightLb: numberOf(parcel.weightLb),
        },
      }
    : {};
};

/**
 * The box form values only (to keep them when the form starts again).
 */
export const pickBoxValues = values =>
  BOX_FIELDS.reduce((all, f) => ({ ...all, [f.name]: values?.[f.name] ?? '' }), {});

/**
 * What the delivery step saves: the four numbers, or null for each when they were left empty.
 * Nothing while the feature is off or shipping isn't offered (what was saved stays).
 *
 * @param {Object} values the form values
 * @param {boolean} isOn
 * @param {boolean} shippingEnabled
 * @returns {Object} public data keys
 */
export const firstsBoxUpdate = (values, isOn, shippingEnabled) => {
  if (!isOn || !shippingEnabled) {
    return {};
  }
  const numbers = BOX_FIELDS.map(f => numberOf(values?.[f.name]));
  const complete = numbers.every(n => n != null && n > 0);
  return BOX_FIELDS.reduce((all, f, i) => ({ ...all, [f.key]: complete ? numbers[i] : null }), {});
};
