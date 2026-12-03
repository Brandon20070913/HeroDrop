import React from 'react';
import { FormattedMessage } from '../../../util/reactIntl';
import { NamedLink } from '../../../components';

import css from './NoSearchResultsMaybe.module.css';

/**
 * The message shown when a search finds nothing.
 * HeroDrop: the template's message on a gray tile, with "clear all filters" as a red pill.
 */
const NoSearchResultsMaybe = props => {
  const { listingsAreLoaded, totalItems, location, resetAll, showCreateListingsLink } = props;
  const hasNoResult = listingsAreLoaded && totalItems === 0;
  const hasSearchParams = location.search?.length > 0;

  const createListingLinkMaybe = showCreateListingsLink ? (
    <NamedLink className={css.createListingLink} name="NewListingPage">
      <FormattedMessage id="SearchPage.createListing" />
    </NamedLink>
  ) : null;

  return hasNoResult ? (
    <div className={css.noSearchResults}>
      <p className={css.message}>
        <FormattedMessage id="SearchPage.noResults" />
      </p>
      {hasSearchParams || createListingLinkMaybe ? (
        <div className={css.actions}>
          {hasSearchParams ? (
            <button type="button" className={css.resetAllFiltersButton} onClick={e => resetAll(e)}>
              <FormattedMessage id={'SearchPage.resetAllFilters'} />
            </button>
          ) : null}
          {createListingLinkMaybe}
        </div>
      ) : null}
    </div>
  ) : null;
};

export default NoSearchResultsMaybe;
