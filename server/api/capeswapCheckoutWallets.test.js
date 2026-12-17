/**
 * CapeSwap Apple Pay and Google Pay: the seller's payment account, with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const configBuying = require('../../src/config/configCapeSwapBuying');
const {
  walletAccount,
  sellerAccountOf,
  resetWalletAccountsForTests,
} = require('./capeswapCheckoutWallets');

const ENV = { CHECKOUT_WALLETS: 'true' };
const LISTING = '6b20a88a-a71c-407f-9230-a978f5f05660';
const SELLER = '6b126070-7743-46ae-ae02-e562907cb120';
const ACCOUNT_REF = '6b1280a5-161c-4cac-b108-345a8d20d32b';
const ACCOUNT = 'acct_1TestSellerAccount';

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

// "listings/show" the way the Integration API answers it: plain text ids, and only what was
// asked for in "included"
const shownListing = ({
  listing = {},
  seller = {},
  account = ACCOUNT,
  noAccount = false,
} = {}) => ({
  data: {
    id: LISTING,
    type: 'listing',
    attributes: { state: 'published', deleted: false, title: 'LEGO set', ...listing },
    relationships: { author: { data: { id: SELLER, type: 'user' } } },
  },
  included: [
    ...(noAccount
      ? []
      : [{ id: ACCOUNT_REF, type: 'stripeAccount', attributes: { stripeAccountId: account } }]),
    {
      id: SELLER,
      type: 'user',
      attributes: {
        banned: false,
        deleted: false,
        stripeConnected: true,
        email: 'seller@example.com',
        ...seller,
      },
      relationships: noAccount
        ? {}
        : { stripeAccount: { data: { id: ACCOUNT_REF, type: 'stripeAccount' } } },
    },
  ],
});

const fakeClient = answer => ({
  get: jest.fn(async () => {
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  }),
});

const ask = (client, { body = { listingId: LISTING }, env = ENV, now } = {}) => {
  const res = fakeRes();
  return walletAccount({ body }, res, { env, client, ...(now ? { now } : {}) }).then(() => res);
};

let buyer = 0;
beforeEach(() => {
  resetWalletAccountsForTests();
  requireUser.mockReset();
  buyer += 1;
  requireUser.mockResolvedValue({ userId: `buyer-${buyer}` });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('the seller payment account for the wallet button', () => {
  it('does not exist while CHECKOUT_WALLETS is off', async () => {
    const client = fakeClient(shownListing());
    const res = await ask(client, { env: {} });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('is off for anything but the word "true"', async () => {
    const client = fakeClient(shownListing());
    const res = await ask(client, { env: { CHECKOUT_WALLETS: 'yes' } });
    expect(res.statusCode).toBe(404);
  });

  it('needs a listing id', async () => {
    const client = fakeClient(shownListing());
    const res = await ask(client, { body: { listingId: 'acct_123' } });
    expect(res.statusCode).toBe(400);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('needs a signed-in buyer', async () => {
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'login' });
      return null;
    });
    const client = fakeClient(shownListing());
    const res = await ask(client);
    expect(res.statusCode).toBe(401);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("answers the seller's Stripe account id and nothing else", async () => {
    const client = fakeClient(shownListing());
    const res = await ask(client);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, account: ACCOUNT });
    expect(client.get).toHaveBeenCalledWith('listings/show', {
      id: LISTING,
      include: 'author.stripeAccount',
    });
    // Nothing about the seller leaves the server: no email, no name, no ids
    expect(JSON.stringify(res.body)).not.toMatch(/example\.com|6b126070|LEGO/);
  });

  it('reads Sharetribe once and remembers the answer for a while', async () => {
    const client = fakeClient(shownListing());
    let time = 1000000;
    const now = () => time;
    await ask(client, { now });
    time += 60 * 1000;
    const second = await ask(client, { now });
    expect(second.body).toEqual({ ok: true, account: ACCOUNT });
    expect(client.get).toHaveBeenCalledTimes(1);
    time += configBuying.wallets.accountCacheMinutes * 60 * 1000;
    await ask(client, { now });
    expect(client.get).toHaveBeenCalledTimes(2);
  });

  it("answers nothing for the asker's own listing, also from memory", async () => {
    const client = fakeClient(shownListing());
    requireUser.mockResolvedValue({ userId: SELLER });
    const own = await ask(client);
    expect(own.body).toEqual({ ok: true, account: null });
    const again = await ask(client);
    expect(again.body).toEqual({ ok: true, account: null });
    // The next buyer still gets the account
    requireUser.mockResolvedValue({ userId: 'another-buyer' });
    const other = await ask(client);
    expect(other.body).toEqual({ ok: true, account: ACCOUNT });
  });

  it.each([
    ['a closed listing', { listing: { state: 'closed' } }],
    ['a deleted listing', { listing: { deleted: true } }],
    ['a banned seller', { seller: { banned: true } }],
    ['a deleted seller', { seller: { deleted: true } }],
    ['a seller who is not connected to Stripe', { seller: { stripeConnected: false } }],
    ['a seller without a payment account', { noAccount: true }],
    ['an account id that does not look like one', { account: 'not-an-account' }],
  ])('answers no account for %s', async (name, shape) => {
    const res = await ask(fakeClient(shownListing(shape)));
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, account: null });
  });

  it('answers no account when the Integration API keys are not set', async () => {
    const res = await ask(null);
    expect(res.body).toEqual({ ok: true, account: null });
  });

  it('answers no account when Sharetribe does not answer, and logs no ids', async () => {
    const failure = Object.assign(new Error('not found'), { status: 404 });
    const res = await ask(fakeClient(failure));
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, account: null });
    const logged = console.log.mock.calls.map(c => c.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(logged).toContain('wallet-account-failed');
    expect(logged).not.toContain(LISTING);
    expect(logged).not.toMatch(/buyer-\d/);
  });

  it('slows down one buyer who asks too often', async () => {
    const client = fakeClient(shownListing());
    const { perMinute } = configBuying.wallets.accountLookup;
    let last = null;
    for (let i = 0; i <= perMinute; i += 1) {
      last = await ask(client); // eslint-disable-line no-await-in-loop
    }
    expect(last.statusCode).toBe(429);
  });

  it('reads ids that come as { uuid } too', () => {
    const shown = shownListing();
    shown.data.relationships.author.data.id = { uuid: SELLER };
    shown.included[1].id = { uuid: SELLER };
    expect(sellerAccountOf(shown)).toEqual({ sellerId: SELLER, account: ACCOUNT });
  });
});
