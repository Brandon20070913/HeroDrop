import React, { useState } from 'react';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage } from '../../util/reactIntl';
import { countryName, useBuyerCountry } from '../../util/capeswapShipsTo';
import { isInternational, isUsOnly } from '../../util/capeswapShipsToCore';

import CountryPicker from './CountryPicker';
import css from './CapeSwapShipsTo.module.css';

/**
 * CapeSwap Ships to my country (12) above a list of listings, for a visitor outside the
 * United States: "Showing items that ship to Canada." and a way to change the country. While
 * CapeSwap ships within the United States only, the line says so instead.
 * Visitors in the United States see nothing: every listing ships to them.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const ShipsToSearchLine = props => {
  const { className } = props;
  const config = useConfiguration();
  const buyerCountry = useBuyerCountry();
  const [changing, setChanging] = useState(false);
  const country = buyerCountry?.country || null;
  // Once someone opened the picker it stays, also after they picked the United States
  if (!changing && !isInternational(country)) {
    return null;
  }
  const classes = className ? `${css.searchLine} ${className}` : css.searchLine;
  return (
    <div className={classes} role="status">
      <span>
        <FormattedMessage
          id={
            !isInternational(country)
              ? 'HeroDrop.shipsTo.search.lineHome'
              : isUsOnly()
              ? 'HeroDrop.shipsTo.search.usOnly'
              : 'HeroDrop.shipsTo.search.line'
          }
          values={{ country: countryName(country, config.localization?.locale) }}
        />
      </span>
      {changing ? (
        <CountryPicker id="capeswap-ships-to-search-country" country={country} />
      ) : (
        <button type="button" className={css.quietLink} onClick={() => setChanging(true)}>
          <FormattedMessage id="HeroDrop.shipsTo.search.change" />
        </button>
      )}
    </div>
  );
};

export default ShipsToSearchLine;
