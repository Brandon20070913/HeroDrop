import React, { useState } from 'react';
import { useDispatch } from 'react-redux';

import { useConfiguration } from '../../../context/configurationContext';
import { FormattedMessage } from '../../../util/reactIntl';
import { LISTING_STATE_CLOSED, LISTING_STATE_PUBLISHED } from '../../../util/types';
import { showListing } from '../ListingPage.duck';

import css from '../ListingPage.module.css';

/**
 * CapeSwap Sold somewhere else (fix #32), in the seller's bar on their own listing: closes the
 * listing in one tap. Right after, "Undo" opens it again.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @returns {JSX.Element|null}
 */
const SoldElsewhere = props => {
  const { listing } = props;
  const dispatch = useDispatch();
  const config = useConfiguration();
  const [justClosed, setJustClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const state = listing?.attributes?.state;

  const run = action => {
    setBusy(true);
    setFailed(false);
    return dispatch((d, getState, sdk) =>
      Promise.resolve().then(() => sdk.ownListings[action]({ id: listing.id }))
    )
      .then(() => dispatch(showListing(listing.id, config, false)))
      .then(() => {
        setJustClosed(action === 'close');
        setBusy(false);
      })
      .catch(() => {
        setBusy(false);
        setFailed(true);
      });
  };

  const failedNote = failed ? (
    <span className={css.soldElsewhereNote} role="status">
      <FormattedMessage id="HeroDrop.soldElsewhere.failed" />
    </span>
  ) : null;

  if (state === LISTING_STATE_PUBLISHED) {
    return (
      <span className={css.soldElsewhere}>
        <button
          type="button"
          className={css.soldElsewhereButton}
          onClick={() => run('close')}
          disabled={busy}
        >
          <FormattedMessage id="HeroDrop.soldElsewhere.button" />
        </button>
        {failedNote}
      </span>
    );
  }
  if (state === LISTING_STATE_CLOSED && justClosed) {
    return (
      <span className={css.soldElsewhere}>
        <span className={css.soldElsewhereNote} role="status">
          <FormattedMessage id="HeroDrop.soldElsewhere.closed" />
        </span>
        <button
          type="button"
          className={css.soldElsewhereButton}
          onClick={() => run('open')}
          disabled={busy}
        >
          <FormattedMessage id="HeroDrop.soldElsewhere.undo" />
        </button>
        {failedNote}
      </span>
    );
  }
  return null;
};

export default SoldElsewhere;
