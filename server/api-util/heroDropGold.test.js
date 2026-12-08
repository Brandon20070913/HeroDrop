const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('./lineItems');
const { constructValidLineItems } = require('./lineItemHelpers');
const gold = require('./heroDropGold');
const { LINE_ITEM_GOLD_SAVINGS } = require('./capeswapMoney');
const core = require('../../src/util/heroDropGoldCore');
const moneySettings = require('../../src/config/configMoney');

const { Money } = types;

// The tests bring their own Gold settings, so they never depend on the real switch.
// The percent is the real one from configMoney.js.
const goldOn = {
  goldOn: true,
  goldDiscountPercent: moneySettings.goldDiscountPercent,
  memberMetadataKey: 'gold',
};
const goldOff = { ...goldOn, goldOn: false };

// The commission as CONSOLE-TODO.md asks for it: the seller fee only
const sellerCommission = { percentage: moneySettings.sellerFeePercent };
// Console's old buyer fee: the server leaves it out (buyer fee 0 in configMoney.js)
const buyerCommissionFromConsole = { percentage: 5, minimum_amount: 200 };

const listingFor = priceInCents => ({
  attributes: {
    price: new Money(priceInCents, 'USD'),
    publicData: { unitType: 'item', shippingPriceInSubunitsOneItem: 5000 },
  },
});
const orderData = { stockReservationQuantity: 1, deliveryMethod: 'shipping' };

const userWith = profile => ({
  id: { uuid: 'user-1' },
  type: 'currentUser',
  attributes: { email: 'buyer@example.com', profile: { displayName: 'Buyer', ...profile } },
});
const goldUser = userWith({ metadata: { gold: true } });
const regularUser = userWith({ metadata: {} });

const sdkFor = user => ({
  currentUser: { show: jest.fn().mockResolvedValue({ data: { data: user } }) },
});
const sdkThatFails = status => ({
  currentUser: { show: jest.fn().mockRejectedValue({ status }) },
});

/**
 * The price lines of an order, worked out the way the server's endpoints do it:
 * who is Gold comes from fetchIsGoldBuyer() and nothing else.
 */
const linesFor = async (priceInCents, user, settings = goldOn) => {
  const isGoldBuyer = await gold.fetchIsGoldBuyer(sdkFor(user), { goldSettings: settings });
  const lines = transactionLineItems(
    listingFor(priceInCents),
    orderData,
    sellerCommission,
    buyerCommissionFromConsole,
    { goldBuyer: isGoldBuyer === true }
  );
  return constructValidLineItems(lines);
};

const amountOf = (lines, code) => {
  const line = lines.find(item => item.code === code);
  return line ? line.lineTotal.amount : null;
};
const goldSavings = lines => amountOf(lines, LINE_ITEM_GOLD_SAVINGS);
const sellerFee = lines => amountOf(lines, 'line-item/provider-commission');
const buyerTotal = lines =>
  lines
    .filter(item => item.includeFor.includes('customer'))
    .reduce((sum, item) => sum + item.lineTotal.amount, 0);
const sellerTotal = lines =>
  lines
    .filter(item => item.includeFor.includes('provider'))
    .reduce((sum, item) => sum + item.lineTotal.amount, 0);

describe('CapeSwap Gold: 3% off the item price', () => {
  describe('a regular buyer', () => {
    it('pays the full price plus shipping, with no buyer fee line', async () => {
      const lines = await linesFor(500000, regularUser);
      expect(goldSavings(lines)).toBe(null);
      expect(lines.some(l => l.code === 'line-item/customer-commission')).toBe(false);
      expect(buyerTotal(lines)).toBe(500000 + 5000);
    });
  });

  describe('a Gold buyer', () => {
    it('saves $150 on a $5,000 item, on a line only the buyer sees', async () => {
      const lines = await linesFor(500000, goldUser);
      expect(goldSavings(lines)).toBe(-15000);
      expect(lines.find(l => l.code === LINE_ITEM_GOLD_SAVINGS).includeFor).toEqual(['customer']);
      expect(buyerTotal(lines)).toBe(500000 + 5000 - 15000);
    });

    it('never gets a discount on shipping', async () => {
      // 3% of $100 is $3; shipping ($50) is left alone
      const lines = await linesFor(10000, goldUser);
      expect(goldSavings(lines)).toBe(-300);
      expect(amountOf(lines, 'line-item/shipping-fee')).toBe(5000);
    });

    it('rounds to the nearest cent', async () => {
      // 3% of $9.99 is 29.97 cents, so 30 cents; 3% of $0.50 is 1.5 cents, so 2 cents
      expect(goldSavings(await linesFor(999, goldUser))).toBe(-30);
      expect(goldSavings(await linesFor(50, goldUser))).toBe(-2);
    });
  });

  describe("the seller's money never changes", () => {
    it('is the same fee and the same payout for a regular buyer and a Gold buyer', async () => {
      for (const price of [999, 2000, 6000, 100000, 500000]) {
        const regular = await linesFor(price, regularUser);
        const member = await linesFor(price, goldUser);
        expect(sellerFee(member)).toBe(sellerFee(regular));
        expect(sellerTotal(member)).toBe(sellerTotal(regular));
      }
    });
  });

  describe('who counts as Gold', () => {
    it('reads only the metadata the owner sets in Console', async () => {
      const is = user => gold.fetchIsGoldBuyer(sdkFor(user), { goldSettings: goldOn });
      await expect(is(userWith({ metadata: { gold: true } }))).resolves.toBe(true);
      // Console may save the word "true"
      await expect(is(userWith({ metadata: { gold: 'true' } }))).resolves.toBe(true);
      await expect(is(userWith({ metadata: { gold: ' True ' } }))).resolves.toBe(true);
      await expect(is(userWith({ metadata: { gold: false } }))).resolves.toBe(false);
      await expect(is(userWith({ metadata: { gold: 'yes' } }))).resolves.toBe(false);
      await expect(is(userWith({ metadata: { gold: 1 } }))).resolves.toBe(false);
      await expect(is(userWith({ metadata: { premium: true } }))).resolves.toBe(false);
      await expect(is(userWith({}))).resolves.toBe(false);
      await expect(is(null)).resolves.toBe(false);
    });

    it('ignores everything a user can edit about themselves', async () => {
      const liar = userWith({
        // A user can write these three from their own browser
        publicData: { gold: true, metadata: { gold: true } },
        protectedData: { gold: true },
        privateData: { gold: true },
        displayName: 'gold',
        bio: 'gold: true',
        metadata: {},
      });
      liar.attributes.gold = true;
      liar.attributes.metadata = { gold: true };
      liar.gold = true;
      await expect(gold.fetchIsGoldBuyer(sdkFor(liar), { goldSettings: goldOn })).resolves.toBe(
        false
      );
      expect(goldSavings(await linesFor(500000, liar))).toBe(null);
    });

    it('treats a visitor who is not signed in as a regular buyer', async () => {
      await expect(
        gold.fetchIsGoldBuyer(sdkThatFails(401), { goldSettings: goldOn })
      ).resolves.toBe(false);
      await expect(
        gold.fetchIsGoldBuyer(sdkThatFails(403), { goldSettings: goldOn })
      ).resolves.toBe(false);
    });

    it('stops the request when Sharetribe cannot say who the user is', async () => {
      await expect(
        gold.fetchIsGoldBuyer(sdkThatFails(500), { goldSettings: goldOn })
      ).rejects.toEqual({ status: 500 });
    });

    it('asks only for a step a buyer takes', async () => {
      const sdk = sdkFor(goldUser);
      const ask = transition => gold.fetchIsGoldBuyer(sdk, { transition, goldSettings: goldOn });
      await expect(ask('transition/make-offer')).resolves.toBe(false);
      await expect(ask('transition/accept')).resolves.toBe(false);
      expect(sdk.currentUser.show).not.toHaveBeenCalled();
      await expect(ask('transition/request-payment')).resolves.toBe(true);
      await expect(ask('transition/request-payment-after-inquiry')).resolves.toBe(true);
      expect(sdk.currentUser.show).toHaveBeenCalledTimes(2);
    });
  });

  describe('with the switch off, nothing changes', () => {
    it('gives no savings, also to a user marked as Gold', async () => {
      expect(goldSavings(await linesFor(500000, goldUser, goldOff))).toBe(null);
      expect(buyerTotal(await linesFor(500000, goldUser, goldOff))).toBe(505000);
    });

    it('does not ask Sharetribe anything', async () => {
      const sdk = sdkFor(goldUser);
      await expect(gold.fetchIsGoldBuyer(sdk, { goldSettings: goldOff })).resolves.toBe(false);
      await expect(
        gold.fetchIsGoldBuyer(sdk, {
          transition: 'transition/request-payment',
          goldSettings: goldOff,
        })
      ).resolves.toBe(false);
      expect(sdk.currentUser.show).not.toHaveBeenCalled();
    });

    it('stays off when the Gold percent is missing or mistyped', async () => {
      for (const bad of [undefined, null, '3', NaN, -1, 100, 250]) {
        const settings = { ...goldOn, goldDiscountPercent: bad };
        expect(core.isGoldOn(settings)).toBe(false);
        expect(goldSavings(await linesFor(500000, goldUser, settings))).toBe(null);
      }
    });
  });

  describe('CapeSwap Rewards', () => {
    it('a Gold member earns none', () => {
      expect(core.canEarnRewards(goldUser, goldOn)).toBe(false);
      expect(core.canEarnRewards(regularUser, goldOn)).toBe(true);
    });
  });
});
