import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import configFeatures22 from '../../config/configFeatures22';
import configMoney from '../../config/configMoney';
import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22, safetyFetch } from '../../util/capeswapFeatures22';
import { INVITE_KEY } from '../../util/capeswapDealsCore';
import {
  clearStoredInvite,
  inviteInAddress,
  readStoredInvite,
  storeInvite,
} from '../../util/capeswapInvite';
import { ownNoteOf } from '../../util/capeswapOwnNotes';

import css from './CapeSwapDeals.module.css';

/**
 * CapeSwap Seller invite reward (22 features, 29): remembers an invite link a signed-out
 * visitor opened, and after they sign up asks the server once to save who invited them.
 * It draws nothing. It sits once in the app, next to the routes.
 *
 * @component
 * @returns {null}
 */
const InviteKeeper = () => {
  const isOn = useFeature22('sellerInvites');
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);
  const userId = currentUser?.id?.uuid;
  const hasInviter = !!ownNoteOf(currentUser, INVITE_KEY);

  // A member who is already signed in can't be invited any more
  useEffect(() => {
    const by = isOn && !isAuthenticated ? inviteInAddress(window.location.search) : null;
    if (by) {
      storeInvite(by);
    }
  }, [isOn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const by = isOn && userId ? readStoredInvite() : null;
    if (!by) {
      return;
    }
    if (hasInviter || by === userId) {
      clearStoredInvite();
      return;
    }
    safetyFetch('/api/capeswap/invites/claim', { by }).then(result => {
      // Saved, or refused for good (an older account, a link to nobody): forget the link.
      // Anything else (the server could not be reached) is tried again on a later visit.
      if (result?.ok || result?.error === 'bad-request') {
        clearStoredInvite();
      }
    });
  }, [isOn, userId, hasInviter]);

  return null;
};

/**
 * The line above the sign-up form for a visitor who came through a seller's invite link.
 * It shows after the page has loaded in the browser, where the link is remembered.
 *
 * @component
 * @returns {JSX.Element|null}
 */
export const InviteSignupNote = () => {
  const isOn = useFeature22('sellerInvites');
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    setInvited(isOn && !!(inviteInAddress(window.location.search) || readStoredInvite()));
  }, [isOn]);

  return invited ? (
    <p className={css.signupNote}>
      <FormattedMessage
        id="HeroDrop.invite.signupNote"
        values={{
          sales: configFeatures22.inviteSalesNeeded,
          percent: configFeatures22.inviteFeePercent,
          usualPercent: configMoney.sellerFeePercent,
          days: configFeatures22.inviteRewardDays,
        }}
      />
    </p>
  ) : null;
};

export default InviteKeeper;
