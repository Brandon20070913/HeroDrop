import React from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { PillButton } from '../../../components/CapeSwapOneTap/CapeSwapOneTap';
import { isSoldChosen, withSold } from './soldParam';
import { soldAddressOf, useSoldOffered } from './soldView';

import css from './SoldToggle.module.css';

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the "Sold" switch above the search results, on
 * search and category pages (a category page is the search page with a category picked).
 * Pressed, the results show what sold on CapeSwap in place of the items for sale. Pressed
 * again, the items for sale are back. The other values in the address stay; the page number
 * goes, because the other list starts at its first page.
 *
 * Shown only while the build is on, and not while the visitor has Family Mode on (soldView.js
 * says why).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.location
 * @param {Object} props.history
 * @param {Array} props.routeConfiguration
 * @returns {JSX.Element|null}
 */
const SoldToggle = props => {
  const { location, history, routeConfiguration } = props;
  const offered = useSoldOffered();
  if (!offered) {
    return null;
  }
  const chosen = isSoldChosen(location.search);
  const toggle = () =>
    history.push(soldAddressOf(routeConfiguration, location, withSold(location.search, !chosen)));

  return (
    <div className={css.root}>
      <PillButton
        variant="quiet"
        small
        selected={chosen}
        aria-pressed={chosen}
        onClick={toggle}
        className={css.toggle}
      >
        <span className={css.box} aria-hidden="true">
          {chosen ? '✓' : ''}
        </span>
        <FormattedMessage id="HeroDrop.priceCheck.sold.toggle" />
      </PillButton>
    </div>
  );
};

export default SoldToggle;
