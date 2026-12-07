import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useHistory } from 'react-router-dom';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { createResourceLocatorString } from '../../util/routes';
import { createSlug, LISTING_PAGE_PARAM_TYPE_DRAFT } from '../../util/urlHelpers';
import { sellAnotherOne, SELL_ANOTHER_PARAM } from '../../util/capeswapSellAnother';
import { PillButton } from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './SellAnotherButton.module.css';

/**
 * CapeSwap feature 12, Sell another one: copies the seller's own listing into a new draft and
 * opens it in the editor, at the details step (condition), then photos.
 *
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {string?} props.className
 * @param {boolean?} props.pill show as a pill button (listing page) and not a link (cards)
 */
const SellAnotherButton = ({ listing, className, pill = false }) => {
  const dispatch = useDispatch();
  const history = useHistory();
  const routes = useRouteConfiguration();
  const [state, setState] = useState('idle');

  const copy = () => {
    setState('working');
    dispatch(sellAnotherOne(listing))
      .then(draft => {
        const params = {
          id: draft.id.uuid,
          slug: createSlug(draft.attributes?.title || ''),
          type: LISTING_PAGE_PARAM_TYPE_DRAFT,
          tab: 'details',
        };
        history.push(
          createResourceLocatorString('EditListingPage', routes, params, {
            [SELL_ANOTHER_PARAM]: '1',
          })
        );
      })
      .catch(() => setState('error'));
  };

  const label = (
    <FormattedMessage
      id={state === 'working' ? 'HeroDrop.sellAnother.working' : 'HeroDrop.sellAnother.button'}
    />
  );

  return (
    <span className={css.root}>
      {pill ? (
        <PillButton
          type="button"
          variant="secondary"
          className={className}
          onClick={copy}
          disabled={state === 'working'}
        >
          {label}
        </PillButton>
      ) : (
        <button
          type="button"
          className={classNames(css.link, className)}
          onClick={copy}
          disabled={state === 'working'}
        >
          {label}
        </button>
      )}
      {state === 'error' ? (
        <span className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.sellAnother.failed" />
        </span>
      ) : null}
    </span>
  );
};

export default SellAnotherButton;
