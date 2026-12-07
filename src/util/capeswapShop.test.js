import { needsShopSetup, shopOf, plainBio, saveShop, skipShopSetup } from './capeswapShop';

jest.mock('../ducks/user.duck', () => ({
  fetchCurrentUser: () => () => Promise.resolve(),
}));

const user = profile => ({ id: { uuid: 'u1' }, attributes: { profile } });
const intl = {
  formatMessage: ({ id }, values) =>
    id === 'HeroDrop.shopSetup.plainBio'
      ? `I sell ${values.sells} on CapeSwap. Orders ship within ${values.days} business days.`
      : id,
};

describe('Shop set up in 1 minute', () => {
  it('shows the banner only to a signed-in user who neither set up nor skipped', () => {
    expect(needsShopSetup(null)).toBe(false);
    expect(needsShopSetup(user({ publicData: {}, privateData: {} }))).toBe(true);
    expect(
      needsShopSetup(
        user({ publicData: {}, privateData: { capeswapShopSetup: { skippedAt: 'x' } } })
      )
    ).toBe(false);
    expect(
      needsShopSetup(user({ publicData: { capeswapShop: { shipDays: 2, returns: false } } }))
    ).toBe(false);
  });

  it('reads only answers that make sense', () => {
    expect(shopOf(user({ publicData: { capeswapShop: { shipDays: 2, returns: false } } }))).toEqual(
      {
        shipDays: 2,
        returns: false,
      }
    );
    expect(shopOf(user({ publicData: { capeswapShop: { shipDays: 9, returns: 'yes' } } }))).toEqual(
      {
        shipDays: null,
        returns: null,
      }
    );
    expect(shopOf(user({ publicData: {} }))).toBe(null);
  });

  it('writes a plain bio when the AI is not available, at most 160 characters', () => {
    const bio = plainBio({ sells: ['Star Wars', 'LEGO sets'], shipDays: 2 }, intl);
    expect(bio).toBe(
      'I sell Star Wars and LEGO sets on CapeSwap. Orders ship within 2 business days.'
    );
    expect(
      plainBio({ sells: Array(40).fill('Marvel'), shipDays: 1 }, intl).length
    ).toBeLessThanOrEqual(160);
  });

  it('saves the bio, what buyers see and the private answers, and nothing about payouts', async () => {
    const calls = [];
    const sdk = { currentUser: { updateProfile: body => calls.push(body) && Promise.resolve({}) } };
    const dispatch = action =>
      typeof action === 'function' ? action(dispatch, () => ({}), sdk) : action;
    await saveShop({
      bio: 'I sell Star Wars figures.',
      shipDays: 2,
      returns: false,
      universes: ['star-wars'],
      categories: ['action-figures'],
    })(dispatch, () => ({}), sdk);
    expect(calls[0]).toMatchObject({
      bio: 'I sell Star Wars figures.',
      publicData: { capeswapShop: { shipDays: 2, returns: false } },
      privateData: {
        capeswapShopSetup: { universes: ['star-wars'], categories: ['action-figures'] },
      },
    });
    expect(Object.keys(calls[0]).sort()).toEqual(['bio', 'privateData', 'publicData']);

    await skipShopSetup()(dispatch, () => ({}), sdk);
    expect(calls[1]).toEqual({
      privateData: { capeswapShopSetup: { skippedAt: expect.any(String) } },
    });
  });
});
