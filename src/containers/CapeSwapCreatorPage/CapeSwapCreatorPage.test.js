import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser } from '../../util/testData';
import { creatorNumbersOf } from '../../util/capeswapDeals';

import GrowthQueues from '../CapeSwapReviewPage/GrowthQueues';
import { CapeSwapCreatorPage } from './CapeSwapCreatorPage';

const { screen, waitFor, fireEvent } = testingLibrary;

const CREATOR = '6b126070-7743-46ae-ae02-e562907cb120';

const stateWith = privateData => {
  const user = createCurrentUser('me');
  user.attributes.profile.privateData = privateData;
  return {
    auth: { isAuthenticated: true },
    user: { currentUser: user },
    capeswapFeatures22: { switches: { creatorCodes: true } },
  };
};

describe('CapeSwap Creator codes: the creator’s page', () => {
  it('reads only whole numbers that are not below zero', () => {
    const user = createCurrentUser('me');
    user.attributes.profile.privateData = {
      capeswapCreator: { codes: ['CAPEFAN', 7], uses: 2, pending: -1, creditCents: '900' },
    };
    expect(creatorNumbersOf(user)).toEqual({
      codes: ['CAPEFAN'],
      uses: 2,
      pending: 0,
      creditCents: 0,
    });
    expect(creatorNumbersOf(null)).toEqual({ codes: [], uses: 0, pending: 0, creditCents: 0 });
  });

  it('shows the code, the orders and the store credit earned', async () => {
    render(<CapeSwapCreatorPage />, {
      initialState: stateWith({
        capeswapCreator: { codes: ['CAPEFAN'], uses: 3, pending: 1, creditCents: 1500 },
      }),
    });
    await waitFor(() => expect(screen.getByText('CAPEFAN')).toBeInTheDocument());
    expect(screen.getByText('HeroDrop.creator.intro')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('$15')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'HeroDrop.creator.copyLabel' })).toBeInTheDocument();
  });

  it('tells a member without a code that they have none', async () => {
    render(<CapeSwapCreatorPage />, { initialState: stateWith({}) });
    await waitFor(() => expect(screen.getByText('HeroDrop.creator.none')).toBeInTheDocument());
    expect(screen.queryByText('HeroDrop.creator.numbersTitle')).toBeNull();
  });
});

describe('CapeSwap admin page: referral and creator code numbers', () => {
  const answer = body => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, ...body }),
  });
  const growth = {
    invitesOn: true,
    creatorCodesOn: true,
    invites: { claimed: 4, rewarded: 1 },
    creatorCodes: [
      {
        code: 'CAPEFAN',
        creatorId: CREATOR,
        name: 'Cape Fan',
        creditCents: 500,
        uses: 2,
        earnedCents: 1000,
        pending: 1,
      },
    ],
    settings: { offCents: 500, minOrderCents: 5000, creditCents: 500, maxCreditCents: 5000 },
  };
  let calls;
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
  });
  const fetchWith = answers => {
    calls = [];
    window.fetch = (url, options = {}) => {
      calls.push({ url, body: options.body ? JSON.parse(options.body) : null });
      const key = Object.keys(answers).find(path => url.endsWith(path));
      return Promise.resolve(answers[key]);
    };
  };

  it('shows the invite numbers and each creator code', async () => {
    fetchWith({ '/admin/growth': answer(growth) });
    render(<GrowthQueues />);
    await waitFor(() => expect(screen.getByText('CAPEFAN')).toBeInTheDocument());
    expect(screen.getByText('HeroDrop.invite.admin.numbers')).toBeInTheDocument();
    expect(screen.getByText('Cape Fan')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.creator.admin.row')).toBeInTheDocument();
  });

  it('shows nothing to someone who is no admin, or while both features are off', async () => {
    fetchWith({ '/admin/growth': { ok: false, status: 403, json: async () => ({ ok: false }) } });
    const first = render(<GrowthQueues />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(first.container).toBeEmptyDOMElement();
    first.unmount();
    fetchWith({ '/admin/growth': answer({ invitesOn: false, creatorCodesOn: false }) });
    const second = render(<GrowthQueues />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(second.container).toBeEmptyDOMElement();
  });

  it('makes a code with the credit in cents, and says why one is refused', async () => {
    fetchWith({
      '/admin/growth': answer(growth),
      '/admin/creator-codes': {
        ok: false,
        status: 400,
        json: async () => ({ ok: false, error: 'bad-request', reason: 'taken' }),
      },
    });
    render(<GrowthQueues />);
    await waitFor(() => expect(screen.getByText('CAPEFAN')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('HeroDrop.creator.admin.codeLabel'), {
      target: { value: 'capefan' },
    });
    fireEvent.change(screen.getByLabelText('HeroDrop.creator.admin.creatorLabel'), {
      target: { value: `https://capeswap.com/u/${CREATOR}` },
    });
    fireEvent.change(screen.getByLabelText('HeroDrop.creator.admin.creditLabel'), {
      target: { value: '7.50' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'HeroDrop.creator.admin.add' }));
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.creator.admin.error.taken')).toBeInTheDocument()
    );
    expect(calls[1].body).toEqual({
      code: 'CAPEFAN',
      creator: `https://capeswap.com/u/${CREATOR}`,
      creditCents: 750,
    });
  });
});
