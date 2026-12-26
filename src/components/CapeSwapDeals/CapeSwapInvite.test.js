import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser } from '../../util/testData';
import {
  clearStoredInvite,
  inviteInAddress,
  inviteLinkFor,
  readStoredInvite,
  storeInvite,
} from '../../util/capeswapInvite';

import InviteKeeper, { InviteSignupNote } from './InviteKeeper';
import InvitePanel from './InvitePanel';

const { screen, waitFor } = testingLibrary;

const INVITER = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const OTHER = '6b126070-7743-46ae-ae02-e562907cb120';

const stateWith = (currentUser, on = true) => ({
  auth: { isAuthenticated: !!currentUser },
  user: { currentUser },
  capeswapFeatures22: { switches: { sellerInvites: on } },
});

const userWith = (privateData, metadata = {}) => {
  const user = createCurrentUser('me');
  user.attributes.profile.privateData = privateData;
  user.attributes.profile.metadata = metadata;
  return user;
};

describe('CapeSwap Seller invite reward: the link', () => {
  afterEach(() => {
    clearStoredInvite();
    window.history.pushState({}, '', '/');
  });

  it('is the sign-up page with the seller’s ID', () => {
    expect(inviteLinkFor('https://capeswap.com/', INVITER)).toBe(
      `https://capeswap.com/signup?invite=${INVITER}`
    );
    expect(inviteInAddress(`?invite=${INVITER.toUpperCase()}`)).toBe(INVITER);
    expect(inviteInAddress('?invite=someone')).toBe(null);
    expect(inviteInAddress('')).toBe(null);
  });

  it('is remembered for a month, and only as a user ID', () => {
    storeInvite(INVITER, 1000);
    expect(readStoredInvite(1000 + 29 * 24 * 60 * 60 * 1000)).toBe(INVITER);
    expect(readStoredInvite(1000 + 31 * 24 * 60 * 60 * 1000)).toBe(null);
    window.localStorage.setItem('capeswap.invite', '{"by":"<script>","at":1}');
    expect(readStoredInvite(2)).toBe(null);
  });

  it('is remembered when a signed-out visitor opens it, with a note on the sign-up page', async () => {
    window.history.pushState({}, '', `/signup?invite=${INVITER}`);
    render(
      <>
        <InviteKeeper />
        <InviteSignupNote />
      </>,
      { initialState: stateWith(null) }
    );
    await waitFor(() => expect(readStoredInvite()).toBe(INVITER));
    expect(screen.getByText('HeroDrop.invite.signupNote')).toBeInTheDocument();
  });

  it('is ignored while the feature is off, and for a member who is signed in', async () => {
    window.history.pushState({}, '', `/signup?invite=${INVITER}`);
    const off = render(
      <>
        <InviteKeeper />
        <InviteSignupNote />
      </>,
      { initialState: stateWith(null, false) }
    );
    expect(readStoredInvite()).toBe(null);
    expect(screen.queryByText('HeroDrop.invite.signupNote')).toBeNull();
    off.unmount();
    render(<InviteKeeper />, {
      initialState: stateWith(userWith({ capeswapInvite: { by: OTHER } })),
    });
    expect(readStoredInvite()).toBe(null);
  });
});

describe('CapeSwap Seller invite reward: the seller’s panel', () => {
  it('shows the link, the progress of invited sellers and a running lower fee', () => {
    const capeswapInvited = {
      [OTHER]: { at: '2026-12-01T00:00:00.000Z', sales: 2 },
      [INVITER]: {
        at: '2026-11-01T00:00:00.000Z',
        sales: 3,
        rewardedAt: '2026-11-20T00:00:00.000Z',
      },
    };
    const user = userWith(
      { capeswapInvited },
      { capeswapFeeBreak: { until: '2099-01-19T00:00:00.000Z' } }
    );
    render(<InvitePanel />, { initialState: stateWith(user) });
    expect(screen.getByLabelText('HeroDrop.invite.linkLabel').value).toMatch(
      /\/signup\?invite=me$/
    );
    expect(screen.getByText('HeroDrop.invite.progress')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.invite.rewarded')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.invite.feeNow')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.invite.listEmpty')).toBeNull();
  });

  it('says so when nobody joined yet, and shows no fee line without a reward', () => {
    render(<InvitePanel />, { initialState: stateWith(userWith({})) });
    expect(screen.getByText('HeroDrop.invite.listEmpty')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.invite.feeNow')).toBeNull();
  });
});
