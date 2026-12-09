/**
 * CapeSwap Add a Protector (13), checked to the cent with the same function the checkout uses
 * (transactionLineItems) and Console's commission as CONSOLE-TODO.md asks: seller 10%, no
 * buyer fee.
 */
const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('../lineItems');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('../lineItemHelpers');

const { Money } = types;

const PROVIDER_COMMISSION = { percentage: 10 };
const CUSTOMER_COMMISSION = { percentage: 0 };

const listing = (extraPublicData = {}) => ({
  attributes: {
    price: new Money(10500, 'USD'),
    publicData: {
      unitType: 'item',
      shippingPriceInSubunitsOneItem: 800,
      shippingPriceInSubunitsAdditionalItems: 800,
      protectorType: 'pop-protector',
      protectorPrice: 400,
      ...extraPublicData,
    },
  },
});

const price = ({ publicData, protector = true, quantity = 1, gold = false, env = {} } = {}) => {
  const lineItems = transactionLineItems(
    listing(publicData),
    {
      stockReservationQuantity: quantity,
      deliveryMethod: 'shipping',
      currency: 'USD',
      ...(protector === 'not sent' ? {} : { protector }),
    },
    PROVIDER_COMMISSION,
    CUSTOMER_COMMISSION,
    { goldBuyer: gold, heroDropPromo: false, env }
  );
  const buyerPays = calculateTotalForCustomer(lineItems).amount;
  const sellerGets = calculateTotalForProvider(lineItems).amount;
  return {
    lineItems,
    protectorLine: lineItems.find(l => l.code === 'line-item/protector'),
    buyerPays,
    sellerGets,
    capeSwapKeeps: buyerPays - sellerGets,
  };
};

describe('Add a Protector (13): the money', () => {
  it('$105 item, $8 shipping, $4 protector, regular buyer', () => {
    const order = price();
    expect(order.buyerPays).toBe(11700);
    expect(order.sellerGets).toBe(10650);
    expect(order.capeSwapKeeps).toBe(1050);
    expect(order.protectorLine).toEqual({
      code: 'line-item/protector',
      unitPrice: new Money(400, 'USD'),
      quantity: 1,
      includeFor: ['customer', 'provider'],
    });
    // The CapeSwap fee is 10% of the item only
    const fee = order.lineItems.find(l => l.code === 'line-item/provider-commission');
    expect(fee.unitPrice.amount).toBe(10500);
    expect(fee.percentage).toBe(-10);
  });

  it('the same order for a Gold member: the 3% applies to the item price only', () => {
    const order = price({ gold: true });
    expect(order.buyerPays).toBe(11385);
    expect(order.sellerGets).toBe(10650);
    expect(order.capeSwapKeeps).toBe(735);
  });

  it('one protector for each item bought', () => {
    const order = price({ quantity: 2 });
    expect(order.protectorLine.quantity).toBe(2);
    // 2 x $105 + $8 + $8 shipping + 2 x $4
    expect(order.buyerPays).toBe(21000 + 1600 + 800);
  });
});

describe('Add a Protector (13): only from the listing, only when asked', () => {
  it('adds nothing unless the buyer ticked it', () => {
    expect(price({ protector: 'not sent' }).protectorLine).toBeUndefined();
    expect(price({ protector: false }).protectorLine).toBeUndefined();
    expect(price({ protector: 'true' }).protectorLine).toBeUndefined();
    expect(price({ protector: 'not sent' }).buyerPays).toBe(11300);
  });

  it('adds nothing when the listing offers none or its saved values are not valid', () => {
    expect(price({ publicData: { protectorType: null } }).protectorLine).toBeUndefined();
    expect(price({ publicData: { protectorPrice: 1001 } }).protectorLine).toBeUndefined();
    expect(price({ publicData: { protectorPrice: 4.5 } }).protectorLine).toBeUndefined();
    expect(price({ publicData: { protectorType: 'gold-case' } }).protectorLine).toBeUndefined();
    expect(price({ publicData: { protectorPrice: 1000 } }).protectorLine.unitPrice.amount).toBe(
      1000
    );
  });

  it('adds nothing while switched off', () => {
    const off = price({ env: { FIRSTS_PROTECTOR_ENABLED: 'false' } });
    expect(off.protectorLine).toBeUndefined();
    expect(off.buyerPays).toBe(11300);
  });
});
