import React, { useState } from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage } from '../../util/reactIntl';
import { countryName, useBuyerCountry } from '../../util/capeswapShipsTo';
import { isInternational, shipsToCountry, shipsToOf } from '../../util/capeswapShipsToCore';

import CountryPicker from './CountryPicker';
import css from './CapeSwapShipsTo.module.css';

/**
 * CapeSwap Ships to my country (12) by the Buy button, for a visitor outside the United
 * States:
 * - the listing ships to them: "Ships to Canada. Customs fees may apply."
 * - it doesn't: "This item doesn't ship to Canada."
 * Both come with a way to change the country. Visitors in the United States, and the seller,
 * see nothing here ("Good to know" says where it ships).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing with attributes.publicData and its author
 * @returns {JSX.Element|null}
 */
const ShipsToNote = props => {
  const { listing } = props;
  const config = useConfiguration();
  const buyerCountry = useBuyerCountry();
  const ownUserId = useSelector(state => state?.user?.currentUser?.id?.uuid || null);
  const [changing, setChanging] = useState(false);
  const country = buyerCountry?.country || null;
  const publicData = listing?.attributes?.publicData || {};
  const isOwn = !!ownUserId && listing?.author?.id?.uuid === ownUserId;

  if (isOwn || !publicData.shippingEnabled || (!changing && !isInternational(country))) {
    return null;
  }
  const ships = shipsToCountry(shipsToOf(publicData), country);
  const name = countryName(country, config.localization?.locale);
  return (
    <div className={ships ? css.note : `${css.note} ${css.noteStrong}`} role="status">
      <p className={css.noteText}>
        <FormattedMessage
          id={
            !ships
              ? 'HeroDrop.shipsTo.note.doesNot'
              : isInternational(country)
              ? 'HeroDrop.shipsTo.note.ships'
              : 'HeroDrop.shipsTo.note.shipsHome'
          }
          values={{ country: name }}
        />
      </p>
      {changing ? (
        <CountryPicker id="capeswap-ships-to-listing-country" country={country} />
      ) : (
        <button type="button" className={css.quietLink} onClick={() => setChanging(true)}>
          <FormattedMessage id="HeroDrop.shipsTo.search.change" />
        </button>
      )}
    </div>
  );
};

export default ShipsToNote;
