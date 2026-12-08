/**
 * CapeSwap money rules, checked to the cent.
 *
 * The cases a to h are the owner's table (December 2026). Each one is priced by the same
 * function the checkout uses (transactionLineItems), with Console's commission set the way
 * CONSOLE-TODO.md asks: seller 10%, no buyer fee. The buyer fee test also passes Console's old
 * 5% buyer fee, to show the server leaves it out.
 */
// This file checks the real settings: undo the "offer off" stand-in of src/setupTests.js
jest.unmock('../../src/config/heroDropPromo');

const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('./lineItems');
const {
  calculateTotalForCustomer,
  calculateTotalForProvider,
  calculateLineTotal,
} = require('./lineItemHelpers');
const capeswapMoney = require('./capeswapMoney');
const moneySettings = require('../../src/config/configMoney');
const core = require('../../src/util/capeswapMoneyCore');
const promoCore = require('../../src/util/heroDropPromoCore');
const promoSettings = require('../../src/config/heroDropPromo');
const goldSettings = require('../../src/config/configHeroDropGold');
const premiumSettings = require('../../src/config/configHeroDropPremium');

const { Money } = types;

// Console, as CONSOLE-TODO.md asks for it
const PROVIDER_COMMISSION = { percentage: 10 };
const CUSTOMER_COMMISSION = { percentage: 0 };
// Console as it was before the change: the server must not charge this buyer fee
const OLD_CUSTOMER_COMMISSION = { percentage: 5, minimum_amount: 200 };

const listing = (priceInCents, shippingInCents) => ({
  attributes: {
    price: new Money(priceInCents, 'USD'),
    publicData: {
      unitType: 'item',
      shippingPriceInSubunitsOneItem: shippingInCents,
      shippingPriceInSubunitsAdditionalItems: shippingInCents,
    },
  },
});

const orderData = { stockReservationQuantity: 1, deliveryMethod: 'shipping', currency: 'USD' };

/**
 * Price one order and read what the buyer pays, what the seller gets and what CapeSwap keeps.
 */
const price = (priceInCents, shippingInCents, buyer = {}, customerCommission) => {
  const lineItems = transactionLineItems(
    listing(priceInCents, shippingInCents),
    orderData,
    PROVIDER_COMMISSION,
    customerCommission === undefined ? CUSTOMER_COMMISSION : customerCommission,
    { goldBuyer: buyer.gold === true, heroDropPromo: buyer.firstPurchase === true }
  );
  const buyerPays = calculateTotalForCustomer(lineItems).amount;
  const sellerGets = calculateTotalForProvider(lineItems).amount;
  const itemLine = lineItems.find(l => l.code === 'line-item/item');
  const earnsBack = core.rewardsInCents(
    moneySettings,
    calculateLineTotal(itemLine).amount,
    buyer.premium === true
  );
  return {
    lineItems,
    codes: lineItems.map(l => l.code),
    buyerPays,
    sellerGets,
    capeSwapKeeps: buyerPays - sellerGets,
    earnsBack,
  };
};

describe("configMoney.js holds the owner's numbers", () => {
  it('has every number of the rules', () => {
    expect(moneySettings).toMatchObject({
      sellerFeePercent: 10,
      minimumSellerFeeInCents: 0,
      buyerFeePercent: 0,
      goldDiscountPercent: 3,
      goldYearlyPriceUsd: 300,
      premiumRewardsPercent: 2,
      grandOpeningPercentOff: 10,
      grandOpeningMaxDiscountInCents: 4000,
      grandOpeningEndDate: '2027-07-31',
    });
  });

  it('is the one place the other settings files read their numbers from', () => {
    expect(promoSettings.percentOff).toBe(moneySettings.grandOpeningPercentOff);
    expect(promoSettings.maxDiscountInCents).toBe(moneySettings.grandOpeningMaxDiscountInCents);
    expect(promoSettings.endDate).toBe(moneySettings.grandOpeningEndDate);
    expect(goldSettings.goldDiscountPercent).toBe(moneySettings.goldDiscountPercent);
    expect(goldSettings.yearlyPriceUsd).toBe(moneySettings.goldYearlyPriceUsd);
    expect(premiumSettings.rewardsRatePercent.premium).toBe(moneySettings.premiumRewardsPercent);
  });
});

describe("the owner's table, to the cent", () => {
  // [case, item, shipping, buyer, buyer pays, seller gets, CapeSwap keeps, earns back]
  const table = [
    ['a. $105 item, $8 shipping, regular buyer', 10500, 800, {}, 11300, 10250, 1050, 0],
    ['b. same, Gold member', 10500, 800, { gold: true }, 10985, 10250, 735, 0],
    ['c. same, first purchase', 10500, 800, { firstPurchase: true }, 10250, 10250, 0, 0],
    [
      "d. same, Gold member's first purchase",
      10500,
      800,
      { gold: true, firstPurchase: true },
      10250,
      10250,
      0,
      0,
    ],
    [
      'e. $500 item, free shipping, first purchase',
      50000,
      0,
      { firstPurchase: true },
      46000,
      45000,
      1000,
      0,
    ],
    ['f. $500 item, free shipping, Gold member', 50000, 0, { gold: true }, 48500, 45000, 3500, 0],
    ['g. $9.99 item, $5 shipping, regular buyer', 999, 500, {}, 1499, 1399, 100, 0],
    [
      'h. $105 item, $8 shipping, Premium member',
      10500,
      800,
      { premium: true },
      11300,
      10250,
      1050,
      210,
    ],
  ];

  test.each(table)('%s', (name, item, ship, buyer, pays, gets, keeps, back) => {
    const result = price(item, ship, buyer);
    expect(result.buyerPays).toBe(pays);
    expect(result.sellerGets).toBe(gets);
    expect(result.capeSwapKeeps).toBe(keeps);
    expect(result.earnsBack).toBe(back);
    // Sharetribe's rules: the buyer pays more than 0 and never less than the seller gets
    expect(result.buyerPays).toBeGreaterThan(0);
    expect(result.buyerPays).toBeGreaterThanOrEqual(result.sellerGets);
    // Every amount is in whole cents
    result.lineItems.forEach(line => {
      expect(Number.isInteger(calculateLineTotal(line).amount)).toBe(true);
    });
  });

  it('a: the lines are item, shipping and the seller fee, and no buyer fee', () => {
    const { codes, lineItems } = price(10500, 800);
    expect(codes).toEqual([
      'line-item/item',
      'line-item/shipping-fee',
      'line-item/provider-commission',
    ]);
    const fee = lineItems.find(l => l.code === 'line-item/provider-commission');
    expect(calculateLineTotal(fee).amount).toBe(-1050);
    expect(fee.includeFor).toEqual(['provider']);
  });

  it("b: the Gold savings line is the buyer's only and is $3.15", () => {
    const { lineItems } = price(10500, 800, { gold: true });
    const gold = lineItems.find(l => l.code === capeswapMoney.LINE_ITEM_GOLD_SAVINGS);
    expect(calculateLineTotal(gold).amount).toBe(-315);
    expect(gold.includeFor).toEqual(['customer']);
    expect(lineItems.some(l => l.code === 'line-item/grand-opening-discount')).toBe(false);
  });

  it("d: a Gold member's first purchase gets the grand opening only", () => {
    const { codes } = price(10500, 800, { gold: true, firstPurchase: true });
    expect(codes).toContain('line-item/grand-opening-discount');
    expect(codes).not.toContain(capeswapMoney.LINE_ITEM_GOLD_SAVINGS);
  });

  it('e: the grand opening stops at $40 off', () => {
    const { lineItems } = price(50000, 0, { firstPurchase: true });
    const discount = lineItems.find(l => l.code === 'line-item/grand-opening-discount');
    expect(calculateLineTotal(discount).amount).toBe(-4000);
  });

  it('g: 10% of $9.99 rounds to $1.00', () => {
    const { lineItems } = price(999, 500);
    const fee = lineItems.find(l => l.code === 'line-item/provider-commission');
    expect(calculateLineTotal(fee).amount).toBe(-100);
  });

  it('no order ever carries the old "owed to seller" line', () => {
    table.forEach(([, item, ship, buyer]) => {
      expect(price(item, ship, buyer).codes).not.toContain('line-item/herodrop-owes-seller');
    });
  });
});

describe('rule 1: no buyer fee line at all', () => {
  it("leaves out Console's buyer fee while the buyer fee setting is 0", () => {
    const { codes, buyerPays } = price(10500, 800, {}, OLD_CUSTOMER_COMMISSION);
    expect(codes).not.toContain('line-item/customer-commission');
    expect(buyerPays).toBe(11300);
  });

  it('customerCommissionToUse gives nothing while the buyer fee is 0', () => {
    expect(capeswapMoney.customerCommissionToUse(OLD_CUSTOMER_COMMISSION)).toBe(null);
    expect(
      capeswapMoney.customerCommissionToUse(OLD_CUSTOMER_COMMISSION, {
        ...moneySettings,
        buyerFeePercent: 5,
      })
    ).toBe(OLD_CUSTOMER_COMMISSION);
  });
});

describe('rule 6: one discount per order, the bigger one', () => {
  it('Gold wins when it saves more than the grand opening (an item over $1,333.33)', () => {
    // $2,000: Gold 3% is $60, the grand opening stops at $40
    const { codes, buyerPays } = price(200000, 0, { gold: true, firstPurchase: true });
    expect(codes).toContain(capeswapMoney.LINE_ITEM_GOLD_SAVINGS);
    expect(codes).not.toContain('line-item/grand-opening-discount');
    expect(buyerPays).toBe(194000);
  });

  it('a tie goes to the grand opening', () => {
    // $1,333.33 is 133,333 cents: Gold 3% = 4,000 cents, grand opening capped at 4,000
    const choice = core.chooseDiscount(moneySettings, {
      itemTotalInCents: 133333,
      feeInCents: 13333,
      isGold: true,
      grandOpening: true,
    });
    expect(choice).toEqual({ kind: 'grandOpening', amountInCents: 4000 });
  });
});

describe("rule 7: discounts never more than CapeSwap's fee", () => {
  it('caps the grand opening at the fee when Console charges less', () => {
    const lineItems = transactionLineItems(
      listing(10500, 800),
      orderData,
      { percentage: 4 },
      null,
      {
        heroDropPromo: true,
      }
    );
    const discount = lineItems.find(l => l.code === 'line-item/grand-opening-discount');
    // 4% of $105 is $4.20: the discount is $4.20, not $10.50
    expect(calculateLineTotal(discount).amount).toBe(-420);
    expect(calculateTotalForCustomer(lineItems).amount).toBe(
      calculateTotalForProvider(lineItems).amount
    );
  });

  it('gives no discount at all when there is no fee', () => {
    const lineItems = transactionLineItems(listing(10500, 800), orderData, null, null, {
      heroDropPromo: true,
      goldBuyer: true,
    });
    expect(lineItems.map(l => l.code)).toEqual(['line-item/item', 'line-item/shipping-fee']);
  });

  it('the seller gets the same with or without a discount', () => {
    const plain = price(31700, 1250);
    [{ gold: true }, { firstPurchase: true }, { gold: true, firstPurchase: true }].forEach(b => {
      expect(price(31700, 1250, b).sellerGets).toBe(plain.sellerGets);
    });
  });

  it('holds for every price from $1 to $3,000 (each $1.01 step), for every buyer', () => {
    const buyers = [
      {},
      { gold: true },
      { firstPurchase: true },
      { gold: true, firstPurchase: true },
    ];
    for (let cents = 100; cents <= 300000; cents += 101) {
      buyers.forEach(b => {
        const r = price(cents, 799, b);
        expect(r.capeSwapKeeps).toBeGreaterThanOrEqual(0);
        expect(r.sellerGets).toBe(cents + 799 - core.sellerFeeInCents(moneySettings, cents));
      });
    }
  });
});

describe('the website and the server agree', () => {
  it('the grand opening math of the old offer file matches the new rules below the fee', () => {
    [999, 10500, 39999, 50000, 120000].forEach(cents => {
      expect(core.grandOpeningDiscountInCents(moneySettings, cents)).toBe(
        promoCore.discountInCents(promoSettings, cents)
      );
    });
  });

  it('the Gold price and the grand opening price the item page shows', () => {
    expect(core.goldPriceInCents(moneySettings, 10500)).toBe(10185);
    expect(core.grandOpeningPriceInCents(moneySettings, 10500)).toBe(9450);
    expect(core.grandOpeningPriceInCents(moneySettings, 50000)).toBe(46000);
  });
});

describe('the sell form math', () => {
  it('shows the breakdown for $105', () => {
    expect(core.sellerBreakdown(moneySettings, 10500)).toEqual({
      buyerPaysInCents: 10500,
      feeInCents: 1050,
      sellerGetsInCents: 9450,
    });
  });

  it('finds the price to list at for a take-home amount (amount / 0.90, rounded up)', () => {
    expect(core.listPriceForTakeHome(moneySettings, 9450)).toBe(10500);
    expect(core.listPriceForTakeHome(moneySettings, 10000)).toBe(11112);
    expect(core.listPriceForTakeHome(moneySettings, 100)).toBe(112);
    expect(core.listPriceForTakeHome(moneySettings, 0)).toBe(null);
    expect(core.listPriceForTakeHome(moneySettings, -5)).toBe(null);
  });

  it('the seller always takes home at least the amount', () => {
    for (let want = 1; want <= 200000; want += 37) {
      const p = core.listPriceForTakeHome(moneySettings, want);
      expect(p - core.sellerFeeInCents(moneySettings, p)).toBeGreaterThanOrEqual(want);
    }
  });
});
