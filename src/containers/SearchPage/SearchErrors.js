import React, { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage } from '../../util/reactIntl';

import { H3, H5, SecondaryButtonInline } from '../../components';

import { loadData } from './SearchPage.duck';

import css from './SearchPage.module.css';

/**
 * Search listing API error and invalid dates filter messages shared by map and grid variants.
 *
 * When search failed, a "Try again" button runs the same search again without reloading the
 * page. The message and the button stay while it runs (the button says "Searching again…"), so
 * the keyboard focus stays on the button, and is still there if it fails again. When it works,
 * the results take their place.
 *
 * @param {Object} props
 * @param {boolean} [props.searchListingsError] - Truthy when search failed
 * @param {boolean} props.isValidDatesFilter - False when URL dates conflict with selected filter
 * @param {Object} [props.params] - The page's path params (listing type), for the search again
 * @param {Object} [props.location] - The page's location; its search is the search to run again
 * @returns {JSX.Element}
 */
const SearchErrors = ({ searchListingsError, isValidDatesFilter, params, location }) => {
  const dispatch = useDispatch();
  const config = useConfiguration();
  const [retrying, setRetrying] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const onTryAgain = () => {
    if (retrying) {
      return;
    }
    setRetrying(true);
    Promise.resolve()
      .then(() => dispatch(loadData(params, location?.search || '', config)))
      .catch(() => null)
      .finally(() => {
        if (mounted.current) {
          setRetrying(false);
        }
      });
  };

  return (
    <>
      {searchListingsError || retrying ? (
        <div className={css.searchErrorBox}>
          <H3 className={css.error}>
            <FormattedMessage id="SearchPage.searchError" />
          </H3>
          <SecondaryButtonInline
            type="button"
            className={css.searchErrorTryAgain}
            onClick={onTryAgain}
            aria-disabled={retrying ? 'true' : undefined}
          >
            <FormattedMessage
              id={retrying ? 'SearchPage.searchErrorTrying' : 'SearchPage.searchErrorTryAgain'}
            />
          </SecondaryButtonInline>
        </div>
      ) : null}
      {!isValidDatesFilter ? (
        <H5>
          <FormattedMessage id="SearchPage.invalidDatesFilter" />
        </H5>
      ) : null}
    </>
  );
};

export default SearchErrors;
