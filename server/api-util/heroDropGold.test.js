const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('./lineItems');
const { constructValidLineItems } = require('./lineItemHelpers');
const gold = require('./heroDropGold');
const promo = require('./heroDropPromo');
const core = require('../../src/util/heroDropGoldCore');

const { Money } = types;

// The tests bring their own settings, so they never depend on the real switch.
const goldOn = {
  goldOn: true,
  goldBuyerFeePercent: 2,
  regularBuyerFeePercent: 5,
  minimumBuyerFeeInCents: 200,
  memberMetadataKey: 'gold',
};
const goldOff = { ...goldOn, goldOn: false };

// The commission as it is set in Console today
const sellerCommission = { percentage: 5 };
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
 * who is Gold comes from fetchIsGoldBuyer(), the percent from buyerCommission().
 */
const linesFor = async (priceInCents, user, settings = goldOn) => {
  const isGoldBuyer = await gold.fetchIsGoldBuyer(sdkFor(user), { goldSettings: settings });
  const lines = transactionLineItems(
    listingFor(priceInCents),
    orderData,
    sellerCommission,
    gold.buyerCommission(buyerCommissionFromConsole, isGoldBuyer, settings)
  );
  return constructValidLineItems(lines);
};

const amountOf = (lines, code) => {
  const line = lines.find(item => item.code === code);
  return line ? line.lineTotal.amount : null;
};
const buyerFee = lines => amountOf(lines, 'line-item/customer-commission');
const sellerFee = lines => amountOf(lines, 'line-item/provider-commission');
const buyerTotal = lines =>
  lines
    .filter(item => item.includeFor.includes('customer'))
    .reduce((sum, item) => sum + item.lineTotal.amount, 0);
const sellerTotal = lines =>
  lines
    .filter(item => item.includeFor.includes('provider'))
    .reduce((sum, item) => sum + item.lineTotal.amount, 0);

describe('HeroDrop Gold: the buyer fee', () => {
  describe('a regular buyer pays 5%, with the $2 minimum', () => {
    it('pays $250 on a $5,000 item', async () => {
      const lines = await linesFor(500000, regularUser);
      expect(buyerFee(lines)).toBe(25000);
      expect(Number(lines.find(l => l.code === 'line-item/customer-commission').percentage)).toBe(
        5
      );
      // item + shipping + fee
      expect(buyerTotal(lines)).toBe(500000 + 5000 + 25000);
    });

    it('pays $5 on a $100 item and $50 on a $1,000 item', async () => {
      expect(buyerFee(await linesFor(10000, regularUser))).toBe(500);
      expect(buyerFee(await linesFor(100000, regularUser))).toBe(5000);
    });

    it('pays the $2 minimum when 5% would be less', async () => {
      // 5% of $20 is $1 and 5% of $5 is 25 cents: both are under the smallest fee
      expect(buyerFee(await linesFor(2000, regularUser))).toBe(200);
      expect(buyerFee(await linesFor(500, regularUser))).toBe(200);
      // 5% of $40 is exactly $2
      expect(buyerFee(await linesFor(4000, regularUser))).toBe(200);
      // 5% of $41 is $2.05: above the minimum
      expect(buyerFee(await linesFor(4100, regularUser))).toBe(205);
    });

    it('never pays a fee on shipping', async () => {
      const lines = await linesFor(10000, regularUser);
      expect(amountOf(lines, 'line-item/shipping-fee')).toBe(5000);
      expect(buyerFee(lines)).toBe(500);
    });
  });

  describe('a Gold buyer pays 2%, with the same $2 minimum', () => {
    it('pays $100 on a $5,000 item', async () => {
      const lines = await linesFor(500000, goldUser);
      expect(buyerFee(lines)).toBe(10000);
      expect(Number(lines.find(l => l.code === 'line-item/customer-commission').percentage)).toBe(
        2
      );
      expect(buyerTotal(lines)).toBe(500000 + 5000 + 10000);
    });

    it('pays $20 on a $1,000 item', async () => {
      expect(buyerFee(await linesFor(100000, goldUser))).toBe(2000);
    });

    it('pays the $2 minimum when 2% would be less', async () => {
      // 2% of $60 is $1.20, so the smallest fee applies
      const lines = await linesFor(6000, goldUser);
      expect(buyerFee(lines)).toBe(200);
      // the minimum line carries no percent
      expect(lines.find(l => l.code === 'line-item/customer-commission').percentage).toBe(null);
      expect(buyerFee(await linesFor(500, goldUser))).toBe(200);
      // 2% of $100 is exactly $2
      expect(buyerFee(await linesFor(10000, goldUser))).toBe(200);
      // 2% of $101 is $2.02: above the minimum
      expect(buyerFee(await linesFor(10100, goldUser))).toBe(202);
    });

    it('never pays more than a regular buyer', async () => {
      for (const price of [100, 500, 3999, 4000, 4100, 9999, 10000, 10100, 123456, 500000]) {
        const regular = buyerFee(await linesFor(price, regularUser));
        const member = buyerFee(await linesFor(price, goldUser));
        expect(member).toBeLessThanOrEqual(regular);
      }
    });
  });

  describe('the seller fee stays 5% in both cases', () => {
    it('is the same line for a regular buyer and for a Gold buyer', async () => {
      for (const price of [2000, 6000, 100000, 500000]) {
        const regular = await linesFor(price, regularUser);
        const member = await linesFor(price, goldUser);
        const expectedFee = -Math.round(price * 0.05);
        expect(sellerFee(regular)).toBe(expectedFee);
        expect(sellerFee(member)).toBe(expectedFee);
        // What the seller is paid does not depend on who buys
        expect(sellerTotal(member)).toBe(sellerTotal(regular));
        expect(sellerTotal(member)).toBe(price + 5000 + expectedFee);
      }
    });

    it('leaves every line but the buyer fee untouched', async () => {
      const regular = await linesFor(500000, regularUser);
      const member = await linesFor(500000, goldUser);
      const withoutBuyerFee = lines =>
        lines
          .filter(l => l.code !== 'line-item/customer-commission')
          .map(l => ({ code: l.code, total: l.lineTotal.amount, includeFor: l.includeFor }));
      expect(withoutBuyerFee(member)).toEqual(withoutBuyerFee(regular));
      expect(member.map(l => l.code)).toEqual(regular.map(l => l.code));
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
      expect(buyerFee(await linesFor(500000, liar))).toBe(25000);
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

  describe('only the server decides the percent', () => {
    it('gives the Gold percent only on a plain "true" from fetchIsGoldBuyer', () => {
      const from = flag => gold.buyerCommission(buyerCommissionFromConsole, flag, goldOn);
      expect(from(true)).toEqual({ percentage: 2, minimum_amount: 200 });
      for (const flag of [false, null, undefined, 'true', 1, {}, [], 'gold']) {
        expect(from(flag)).toBe(buyerCommissionFromConsole);
      }
    });

    it('does not change the commission it was given', () => {
      const original = { percentage: 5, minimum_amount: 200 };
      gold.buyerCommission(original, true, goldOn);
      expect(original).toEqual({ percentage: 5, minimum_amount: 200 });
    });

    it('never adds a fee and never raises one', () => {
      // No buyer fee in Console: Gold adds none
      expect(gold.buyerCommission(undefined, true, goldOn)).toBe(undefined);
      expect(gold.buyerCommission({}, true, goldOn)).toEqual({});
      expect(gold.buyerCommission({ minimum_amount: 200 }, true, goldOn)).toEqual({
        minimum_amount: 200,
      });
      // A buyer fee that is already as low as Gold's, or lower, stays
      expect(gold.buyerCommission({ percentage: 2 }, true, goldOn)).toEqual({ percentage: 2 });
      expect(gold.buyerCommission({ percentage: 1 }, true, goldOn)).toEqual({ percentage: 1 });
      expect(gold.buyerCommission({ percentage: 0 }, true, goldOn)).toEqual({ percentage: 0 });
    });

    it('keeps the minimum from Console exactly as it is', () => {
      expect(
        gold.buyerCommission({ percentage: 5, minimum_amount: 350 }, true, goldOn).minimum_amount
      ).toBe(350);
      expect(gold.buyerCommission({ percentage: 5 }, true, goldOn)).toEqual({ percentage: 2 });
    });
  });

  describe('with the switch off, nothing changes', () => {
    it('charges $250 on a $5,000 item, also for a user marked as Gold', async () => {
      expect(buyerFee(await linesFor(500000, goldUser, goldOff))).toBe(25000);
      expect(buyerFee(await linesFor(500000, regularUser, goldOff))).toBe(25000);
      expect(sellerFee(await linesFor(500000, goldUser, goldOff))).toBe(-25000);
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

    it('hands back the very same commission', () => {
      expect(gold.buyerCommission(buyerCommissionFromConsole, true, goldOff)).toBe(
        buyerCommissionFromConsole
      );
    });

    it('produces the same lines as the code without Gold', async () => {
      const withGoldCode = await linesFor(500000, goldUser, goldOff);
      const withoutGoldCode = constructValidLineItems(
        transactionLineItems(
          listingFor(500000),
          orderData,
          sellerCommission,
          buyerCommissionFromConsole
        )
      );
      expect(withGoldCode).toEqual(withoutGoldCode);
    });

    it('stays off when the Gold fee is missing or mistyped', async () => {
      for (const bad of [undefined, null, '2', NaN, -1, 100, 250]) {
        const settings = { ...goldOn, goldBuyerFeePercent: bad };
        expect(core.isGoldOn(settings)).toBe(false);
        expect(buyerFee(await linesFor(500000, goldUser, settings))).toBe(25000);
      }
    });
  });

  describe('the fees the website shows match the fees the server charges', () => {
    it('for a row of prices, with and without Gold', async () => {
      const prices = [100, 500, 1999, 2000, 3999, 4000, 4001, 4010, 4030, 9999, 10000, 10025];
      prices.push(10050, 10075, 100010, 100030, 123456, 500000, 999999, 1234567);
      for (const price of prices) {
        expect(core.regularFeeInCents(goldOn, price)).toBe(
          buyerFee(await linesFor(price, regularUser))
        );
        expect(core.goldFeeInCents(goldOn, price)).toBe(buyerFee(await linesFor(price, goldUser)));
        expect(core.goldSavingInCents(goldOn, price)).toBe(
          buyerFee(await linesFor(price, regularUser)) - buyerFee(await linesFor(price, goldUser))
        );
      }
    });

    it('a Gold member saves $150 on a $5,000 item', () => {
      expect(core.goldSavingInCents(goldOn, 500000)).toBe(15000);
      expect(core.goldSavingInCents(goldOff, 500000)).toBe(0);
    });
  });

  describe('a Gold buyer who also uses the grand opening code', () => {
    // The offer as it stands today: 10% off the item, $40 at most (it was $25 until 2026-12-06)
    const offer = { on: true, code: 'GRANDOPENING', percentOff: 10, maxDiscountInCents: 4000 };
    const linesWithCode = async (priceInCents, user) => {
      const isGoldBuyer = await gold.fetchIsGoldBuyer(sdkFor(user), { goldSettings: goldOn });
      const lines = transactionLineItems(
        listingFor(priceInCents),
        orderData,
        sellerCommission,
        gold.buyerCommission(buyerCommissionFromConsole, isGoldBuyer, goldOn)
      );
      return constructValidLineItems([...lines, ...promo.promoLineItems(lines, 'USD', offer)]);
    };
    const owedToSeller = lines => Math.abs(amountOf(lines, promo.LINE_ITEM_OWED_TO_SELLER) || 0);

    it('gets both on a $5,000 item: the 2% fee and $40 off', async () => {
      const lines = await linesWithCode(500000, goldUser);
      expect(buyerFee(lines)).toBe(10000);
      expect(amountOf(lines, promo.LINE_ITEM_DISCOUNT)).toBe(-4000);
      // $5,000 + $50 shipping + $100 fee - $40
      expect(buyerTotal(lines)).toBe(511000);
      // The seller gets what a normal sale gives: $5,000 - $250 + $50
      expect(sellerFee(lines)).toBe(-25000);
      expect(sellerTotal(lines)).toBe(480000);
      expect(owedToSeller(lines)).toBe(0);
    });

    it('leaves the seller with the same money on a small order too', async () => {
      // $100 item, $50 shipping. A normal sale pays the seller $100 - $5 + $50.
      const normalPayout = 14500;

      const regular = await linesWithCode(10000, regularUser);
      expect(buyerTotal(regular)).toBe(14500);
      expect(sellerTotal(regular) + owedToSeller(regular)).toBe(normalPayout);
      expect(owedToSeller(regular)).toBe(0);

      // The Gold buyer pays $3 less fee, so the payment holds $3 less than the seller is due.
      // The code's own rule covers it: HeroDrop owes the seller the $3 by hand.
      const withGold = await linesWithCode(10000, goldUser);
      expect(buyerFee(withGold)).toBe(200);
      expect(buyerTotal(withGold)).toBe(14200);
      expect(sellerTotal(withGold)).toBe(14200);
      expect(owedToSeller(withGold)).toBe(300);
      expect(sellerTotal(withGold) + owedToSeller(withGold)).toBe(normalPayout);
    });

    it('owes the seller by hand at most $12, on a $400 item bought by a Gold buyer', async () => {
      // A regular buyer's 5% fee and the seller's 5% always cover the 10% discount: nothing owed
      expect(owedToSeller(await linesWithCode(40000, regularUser))).toBe(0);
      expect(owedToSeller(await linesWithCode(100000, regularUser))).toBe(0);

      // Gold: $400 + $50 shipping + $8 fee - $40 = $418 paid; the seller is due $400 - $20 + $50
      const withGold = await linesWithCode(40000, goldUser);
      expect(amountOf(withGold, promo.LINE_ITEM_DISCOUNT)).toBe(-4000);
      expect(buyerTotal(withGold)).toBe(41800);
      expect(owedToSeller(withGold)).toBe(1200);
      expect(sellerTotal(withGold) + owedToSeller(withGold)).toBe(43000);

      // From about $572 up the fees cover the $40 again
      expect(owedToSeller(await linesWithCode(57200, goldUser))).toBe(0);
    });
  });

  describe('HeroDrop Rewards', () => {
    it('a Gold member earns none', () => {
      expect(core.canEarnRewards(goldUser, goldOn)).toBe(false);
      expect(core.canEarnRewards(regularUser, goldOn)).toBe(true);
    });
  });
});
