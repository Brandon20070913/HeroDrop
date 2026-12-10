const { cleanGift, withCheckedGift } = require('./checkoutGift');
const { cleanGiftMessage, giftOf } = require('../../../src/util/capeswapGiftCore');

const ON = {};
const OFF = { FEATURE_GIFT_ORDERS_ENABLED: 'false' };

describe('Send as a gift (22 features, 10): the gift choice on an order', () => {
  it('keeps a gift and its message on a shipped order', () => {
    expect(
      cleanGift(
        {
          deliveryMethod: 'shipping',
          gift: true,
          giftMessage: '  Happy birthday,\r\n\r\n\r\n\r\nSam.  ',
        },
        { env: ON }
      )
    ).toEqual({ deliveryMethod: 'shipping', gift: true, giftMessage: 'Happy birthday,\n\nSam.' });
  });

  it('keeps a gift with no message, and drops an empty one', () => {
    expect(cleanGift({ gift: true }, { env: ON })).toEqual({ gift: true });
    expect(cleanGift({ gift: true, giftMessage: '   ' }, { env: ON })).toEqual({ gift: true });
    expect(cleanGift({ gift: true, giftMessage: 42 }, { env: ON })).toEqual({ gift: true });
  });

  it('cuts a long message to 250 characters, counting an emoji as one', () => {
    const long = `${'a'.repeat(249)}🎁🎁🎁`;
    const kept = cleanGift({ gift: true, giftMessage: long }, { env: ON }).giftMessage;
    expect(Array.from(kept)).toHaveLength(250);
    expect(kept.endsWith('🎁')).toBe(true);
  });

  it('drops a message without the gift box ticked, and anything that is not exactly true', () => {
    expect(cleanGift({ shipAfter: '2026-12-21', giftMessage: 'hi' }, { env: ON })).toEqual({
      shipAfter: '2026-12-21',
    });
    expect(cleanGift({ gift: 'true', giftMessage: 'hi' }, { env: ON })).toEqual({});
    expect(cleanGift({ gift: false, giftMessage: 'hi' }, { env: ON })).toEqual({});
  });

  it('drops the gift on an order that is not shipped, and with the switch off', () => {
    expect(
      cleanGift({ deliveryMethod: 'pickup', gift: true, giftMessage: 'hi' }, { env: ON })
    ).toEqual({ deliveryMethod: 'pickup' });
    expect(
      cleanGift({ deliveryMethod: 'shipping', gift: true, giftMessage: 'hi' }, { env: OFF })
    ).toEqual({ deliveryMethod: 'shipping' });
  });

  it('drops a message that tries to move the deal off the site, and keeps the gift', () => {
    expect(
      cleanGift({ gift: true, giftMessage: 'Call me on 555 123 4567 or venmo me' }, { env: ON })
    ).toEqual({ gift: true });
    // With the off-site deal blocker switched off the message is only tidied
    expect(
      cleanGift(
        { gift: true, giftMessage: 'Call me on 555 123 4567' },
        { env: { FEATURE_DEAL_BLOCKER_ENABLED: 'false' } }
      )
    ).toEqual({ gift: true, giftMessage: 'Call me on 555 123 4567' });
  });

  it('removes control characters', () => {
    expect(cleanGift({ gift: true, giftMessage: 'Hi\u0000 there\u0007' }, { env: ON })).toEqual({
      gift: true,
      giftMessage: 'Hi there',
    });
  });

  it('leaves a request without a gift untouched', () => {
    const body = { transition: 'transition/request-payment', params: { protectedData: { a: 1 } } };
    expect(withCheckedGift(body, { env: ON })).toBe(body);
    expect(withCheckedGift({ params: {} }, { env: ON })).toEqual({ params: {} });
    expect(withCheckedGift(undefined, { env: ON })).toBeUndefined();
  });

  it('checks the gift inside a payment request and keeps everything else', () => {
    const body = {
      id: 'tx',
      transition: 'transition/request-payment',
      params: {
        listingId: 'l',
        protectedData: { deliveryMethod: 'shipping', gift: true, giftMessage: ' For you ' },
      },
    };
    expect(withCheckedGift(body, { env: ON })).toEqual({
      id: 'tx',
      transition: 'transition/request-payment',
      params: {
        listingId: 'l',
        protectedData: { deliveryMethod: 'shipping', gift: true, giftMessage: 'For you' },
      },
    });
  });
});

describe('Send as a gift: the shared rules', () => {
  it('reads what an order says', () => {
    expect(giftOf({ gift: true, giftMessage: 'Enjoy' })).toEqual({
      isGift: true,
      message: 'Enjoy',
    });
    expect(giftOf({ gift: true })).toEqual({ isGift: true, message: '' });
    expect(giftOf({ giftMessage: 'Enjoy' })).toEqual({ isGift: false, message: '' });
    expect(giftOf(null)).toEqual({ isGift: false, message: '' });
  });

  it('tidies a message', () => {
    expect(cleanGiftMessage('a  \t b \n c', 250)).toBe('a b\nc');
    expect(cleanGiftMessage(undefined, 250)).toBe('');
    expect(cleanGiftMessage('abc', 0)).toBe('');
  });
});
