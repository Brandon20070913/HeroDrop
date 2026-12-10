import React from 'react';
import { useDispatch } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import getCountryCodes from '../../translations/countryCodes';
import { FormattedMessage } from '../../util/reactIntl';
import { chooseBuyerCountry } from '../../util/capeswapShipsTo';

import css from './CapeSwapShipsTo.module.css';

/**
 * CapeSwap Ships to my country (12): "Shipping to" and a list of countries. Picking one is
 * saved in this browser and, for a signed-in member, in their account.
 *
 * @component
 * @param {Object} props
 * @param {string} props.id the select's id (two pickers can be on one page)
 * @param {string?} props.country the country picked now
 * @param {Function?} props.onPicked called after a pick
 * @returns {JSX.Element}
 */
const CountryPicker = props => {
  const { id, country, onPicked } = props;
  const dispatch = useDispatch();
  const config = useConfiguration();
  const countries = getCountryCodes(config.localization?.locale);

  const onChange = e => {
    const code = e.target.value;
    if (code) {
      dispatch(chooseBuyerCountry(code, 'picked'));
      if (onPicked) {
        onPicked(code);
      }
    }
  };

  return (
    <span className={css.picker}>
      <label className={css.pickerLabel} htmlFor={id}>
        <FormattedMessage id="HeroDrop.shipsTo.picker.label" />
      </label>
      <select id={id} className={css.pickerSelect} value={country || ''} onChange={onChange}>
        {country ? null : <option value="" />}
        {countries.map(c => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
    </span>
  );
};

export default CountryPicker;
