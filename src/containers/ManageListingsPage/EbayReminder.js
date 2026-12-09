import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage } from '../../util/reactIntl';
import { LISTING_STATE_PUBLISHED } from '../../util/types';
import { setCurrentUser } from '../../ducks/user.duck';
import { EBAY_REMINDER_KEY, isEbayReminderDue, isFromEbay } from '../../util/capeswapSoldElsewhere';

import css from './EbayReminder.module.css';

// The seller's user with the reminder's new state, for the store
const withReminder = (user, value) => ({
  ...user,
  attributes: {
    ...user.attributes,
    profile: {
      ...user.attributes?.profile,
      privateData: { ...user.attributes?.profile?.privateData, [EBAY_REMINDER_KEY]: value },
    },
  },
});

/**
 * CapeSwap "Also on eBay?" (fix #32): on "Your listings", when some open listings came in with
 * the eBay import. "Got it" hides it for a week; "Don't remind me again" turns it off.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.listings the seller's own listings on this page
 * @param {Object?} props.currentUser
 * @returns {JSX.Element|null}
 */
const EbayReminder = props => {
  const { listings = [], currentUser } = props;
  const dispatch = useDispatch();
  const [mounted, setMounted] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const reminder = currentUser?.attributes?.profile?.privateData?.[EBAY_REMINDER_KEY];
  const hasEbayListings = listings.some(
    l => l?.attributes?.state === LISTING_STATE_PUBLISHED && isFromEbay(l)
  );
  if (!mounted || hidden || !currentUser?.id || !hasEbayListings || !isEbayReminderDue(reminder)) {
    return null;
  }

  const save = value => {
    setHidden(true);
    dispatch((d, getState, sdk) =>
      Promise.resolve().then(() =>
        sdk.currentUser.updateProfile({ privateData: { [EBAY_REMINDER_KEY]: value } })
      )
    )
      .then(() => {
        dispatch((d, getState) => {
          const storeUser = getState().user?.currentUser;
          if (storeUser?.id) {
            d(setCurrentUser(withReminder(storeUser, value)));
          }
        });
      })
      .catch(() => null);
  };

  return (
    <section className={css.root} aria-labelledby="ebay-reminder-title">
      <h2 id="ebay-reminder-title" className={css.title}>
        <FormattedMessage id="HeroDrop.ebayReminder.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.ebayReminder.text" />
      </p>
      <div className={css.actions}>
        <button
          type="button"
          className={css.primary}
          onClick={() => save({ seenAt: new Date().toISOString() })}
        >
          <FormattedMessage id="HeroDrop.ebayReminder.gotIt" />
        </button>
        <button type="button" className={css.quiet} onClick={() => save({ off: true })}>
          <FormattedMessage id="HeroDrop.ebayReminder.off" />
        </button>
      </div>
    </section>
  );
};

export default EbayReminder;
