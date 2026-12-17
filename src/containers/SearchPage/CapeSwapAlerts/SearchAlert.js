import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../../util/reactIntl';
import { parse } from '../../../util/urlHelpers';
import { formatMoney } from '../../../util/currency';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { hasItemNumberField, normalizeItemNumber } from '../../../util/capeswapExactItemCore';
import { searchLabelOf, searchQueryOf, useAlertsOn } from '../../../util/capeswapAlerts';

import { TellMe } from '../../../components/CapeSwapAlerts';
import alertsCss from '../../../components/CapeSwapAlerts/CapeSwapAlerts.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap alerts (Build 7, switch ALERTS): "Tell me when one is listed" on a search or
 * category page. It saves what the page looks for: the words, the category, the price range,
 * the filters, and the item number while "Only this exact item" is on. The plain "Shop all"
 * page has nothing to look for, so it has no button.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.location the page's address
 * @param {Object} props.config the marketplace configuration
 * @param {Object} props.urlQueryParams the page's checked filters
 * @param {Array<Object>?} props.categoryPath the picked category, from getCategoryPath()
 * @param {'row'|'noResults'?} props.place where it sits
 * @returns {JSX.Element|null}
 */
const SearchAlert = props => {
  const { location, config, urlQueryParams, categoryPath = [], place = 'row' } = props;
  const intl = useIntl();
  const on = useAlertsOn();
  if (!on) {
    return null;
  }
  const exact = hasItemNumberField(config?.listing?.listingFields)
    ? normalizeItemNumber(parse(location?.search || '').exact)
    : '';
  const query = searchQueryOf(urlQueryParams, exact);
  if (!query) {
    return null;
  }
  const currency = config?.currency || 'USD';
  const label = searchLabelOf({
    query,
    categoryPath,
    intl,
    formatPrice: amount => formatMoney(intl, new Money(Math.round(amount * 100), currency)),
  });
  return (
    <TellMe
      kind="search"
      query={query}
      label={label}
      className={classNames(place === 'noResults' ? alertsCss.onNoResults : alertsCss.onSearch)}
    />
  );
};

export default SearchAlert;
