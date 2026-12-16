import { rememberedShipping, rememberShipping, boxFitting } from './capeswapShipping';

const userWith = capeswapShipping => ({
  attributes: { profile: { privateData: { capeswapShipping } } },
});

describe("the seller's last box in the Shipping price helper", () => {
  it('remembers a preset box, or their own box size with all three sides', () => {
    expect(rememberedShipping(userWith({ box: 'flatLego', weightPounds: 3 }))).toEqual({
      box: 'flatLego',
      weightPounds: 3,
    });
    expect(
      rememberedShipping(
        userWith({ box: 'custom', weightPounds: 2, lengthIn: 20, widthIn: 16, heightIn: 6 })
      )
    ).toEqual({ box: 'custom', weightPounds: 2, lengthIn: 20, widthIn: 16, heightIn: 6 });
    expect(rememberedShipping(userWith({ box: 'custom', weightPounds: 2, lengthIn: 20 }))).toBe(
      null
    );
    expect(rememberedShipping(userWith({ box: 'nope', weightPounds: 2 }))).toBe(null);
  });

  it('saves their own box size with the box, and only the weight for a preset', async () => {
    const updateProfile = jest.fn(() => Promise.resolve({}));
    const sdk = { currentUser: { updateProfile } };
    const dispatch = jest.fn(() => Promise.resolve());
    await rememberShipping({
      box: 'custom',
      weightPounds: 2,
      lengthIn: 20,
      widthIn: 16,
      heightIn: 6,
    })(dispatch, () => ({}), sdk);
    await rememberShipping({ box: 'small', weightPounds: 1, lengthIn: 1 })(
      dispatch,
      () => ({}),
      sdk
    );
    expect(updateProfile.mock.calls.map(c => c[0].privateData.capeswapShipping)).toEqual([
      { box: 'custom', weightPounds: 2, lengthIn: 20, widthIn: 16, heightIn: 6 },
      { box: 'small', weightPounds: 1 },
    ]);
    expect(boxFitting([13, 9, 3])).toBe('flatFigure');
  });
});
