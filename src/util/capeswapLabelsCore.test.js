import labelsCore from './capeswapLabelsCore';
import configLabels from '../config/configCapeSwapLabels';

const { checkShipFrom, isShipFromFieldOk, shipFromOf, hasShipFromPhone, SHIP_FROM_KEY } = labelsCore;

const GOOD = {
  name: 'Sam Seller',
  street1: '215 Clayton St',
  street2: '',
  city: 'San Francisco',
  state: 'ca',
  zip: '94117',
  phone: '(415) 555-0100',
};

describe('CapeSwap labels, Build 2: the Ship from address', () => {
  it('takes a US address and tidies it', () => {
    expect(checkShipFrom({ ...GOOD, city: '  San   Francisco ' })).toEqual({
      ok: true,
      address: {
        name: 'Sam Seller',
        street1: '215 Clayton St',
        street2: '',
        city: 'San Francisco',
        state: 'CA',
        zip: '94117',
        phone: '4155550100',
      },
    });
    expect(checkShipFrom({ ...GOOD, zip: '94117-1234' }).ok).toBe(true);
    expect(checkShipFrom({ ...GOOD, phone: '+1 415 555 0100' }).address.phone).toBe('4155550100');
  });

  it('names the first field that is missing or wrong', () => {
    expect(checkShipFrom({ ...GOOD, name: 'S' })).toEqual({ ok: false, field: 'name' });
    expect(checkShipFrom({ ...GOOD, street1: '' })).toEqual({ ok: false, field: 'street1' });
    expect(checkShipFrom({ ...GOOD, city: '' })).toEqual({ ok: false, field: 'city' });
    // Outside the United States
    expect(checkShipFrom({ ...GOOD, state: 'ON' })).toEqual({ ok: false, field: 'state' });
    expect(checkShipFrom({ ...GOOD, zip: 'M5V 2T6' })).toEqual({ ok: false, field: 'zip' });
    expect(checkShipFrom({ ...GOOD, phone: '555-0100' })).toEqual({ ok: false, field: 'phone' });
    // Required since Dec 15, 2026: USPS refuses a sender with no phone
    expect(checkShipFrom({ ...GOOD, phone: '' })).toEqual({ ok: false, field: 'phone' });
    expect(checkShipFrom({ ...GOOD, phone: undefined })).toEqual({ ok: false, field: 'phone' });
    expect(isShipFromFieldOk('phone', '  ')).toBe(false);
    expect(checkShipFrom(null)).toEqual({ ok: false, field: 'name' });
  });

  it('checks one field at a time for the form', () => {
    expect(isShipFromFieldOk('zip', '94117')).toBe(true);
    expect(isShipFromFieldOk('zip', '9411')).toBe(false);
    expect(isShipFromFieldOk('street2', undefined)).toBe(true);
    expect(isShipFromFieldOk('state', 'PR')).toBe(true);
    expect(isShipFromFieldOk('somethingElse', 'x')).toBe(false);
  });

  it('reads the saved address from the account, or null', () => {
    const saved = { ...checkShipFrom(GOOD).address, checkedAt: '2026-12-15T10:00:00.000Z' };
    expect(shipFromOf({ [SHIP_FROM_KEY]: saved })).toEqual(saved);
    expect(shipFromOf({})).toBe(null);
    expect(shipFromOf({ [SHIP_FROM_KEY]: { name: 'x' } })).toBe(null);
    expect(shipFromOf(undefined)).toBe(null);
    expect(hasShipFromPhone(saved)).toBe(true);
  });

  it('still reads an address saved before the phone was required, with phone empty', () => {
    const { phone, ...noPhone } = checkShipFrom(GOOD).address;
    const saved = { ...noPhone, phone: '', checkedAt: '2026-12-14T10:00:00.000Z' };
    const read = shipFromOf({ [SHIP_FROM_KEY]: saved });
    expect(read).toEqual(saved);
    expect(hasShipFromPhone(read)).toBe(false);
    expect(shipFromOf({ [SHIP_FROM_KEY]: noPhone })).toEqual({ ...noPhone, phone: '', checkedAt: null });
    // A wrong phone is still not read
    expect(shipFromOf({ [SHIP_FROM_KEY]: { ...saved, phone: '555-0100' } })).toBe(null);
    expect(hasShipFromPhone(null)).toBe(false);
  });
});

describe('the label on the order and the box (Build 3)', () => {
  const { checkParcel, labelOf, labelOrderProblem, startingParcel } = labelsCore;

  it('checks the box: numbers from 0.1 up to 108 in a side and 150 lb', () => {
    expect(
      checkParcel({ lengthIn: '12', widthIn: '9', heightIn: '2.25', weightLb: '1,5' })
    ).toEqual({ ok: true, parcel: { lengthIn: 12, widthIn: 9, heightIn: 2.3, weightLb: 1.5 } });
    expect(checkParcel({ lengthIn: '', widthIn: '9', heightIn: '2', weightLb: '1' })).toEqual({
      ok: false,
      field: 'lengthIn',
    });
    expect(checkParcel({ lengthIn: '109', widthIn: '9', heightIn: '2', weightLb: '1' }).field).toBe(
      'lengthIn'
    );
    expect(
      checkParcel({ lengthIn: '12', widthIn: '9', heightIn: '2', weightLb: '151' }).field
    ).toBe('weightLb');
    expect(
      checkParcel({ lengthIn: '12', widthIn: 'abc', heightIn: '2', weightLb: '1' }).field
    ).toBe('widthIn');
  });

  it('starts from the listing box, else the last box used, else empty', () => {
    expect(
      startingParcel({ boxLengthIn: 12, boxWidthIn: 9, boxHeightIn: 2, boxWeightLb: 1.5 }, {})
    ).toEqual({ lengthIn: '12', widthIn: '9', heightIn: '2', weightLb: '1.5', from: 'listing' });
    const last = startingParcel({}, { capeswapShipping: { box: 'small', weightPounds: 2 } });
    expect(last.from).toBe('lastBox');
    expect(last.weightLb).toBe('2');
    expect(startingParcel({}, {})).toEqual({
      lengthIn: '',
      widthIn: '',
      heightIn: '',
      weightLb: '',
      from: null,
    });
  });

  it('reads a saved label, and ignores anything else', () => {
    const saved = {
      labelId: 'lbl_1',
      carrier: 'usps',
      service: 'Priority Mail',
      trackingNumber: '9400100000000000000000',
      costCents: 845,
      currency: 'USD',
      boughtAt: '2026-12-15T20:00:00.000Z',
      test: true,
    };
    expect(labelOf({ capeswapLabel: saved })).toEqual({ ...saved, extras: null, account: null });
    expect(labelOf({ capeswapLabel: { ...saved, account: 'acct_0123456789' } }).account).toBe(
      'acct_0123456789'
    );
    expect(labelOf({ capeswapLabel: { ...saved, account: 'bad id!' } }).account).toBe(null);
    const extras = {
      signature: 'STANDARD',
      insuredCents: 65000,
      signatureCents: 395,
      insuranceCents: 910,
    };
    expect(labelOf({ capeswapLabel: { ...saved, extras } }).extras).toEqual(extras);
    expect(labelOf({ capeswapLabel: { ...saved, carrier: 'fedex' } })).toBe(null);
    expect(labelOf({ capeswapLabel: { ...saved, trackingNumber: '' } })).toBe(null);
    expect(labelOf({})).toBe(null);
    expect(labelOf(null)).toBe(null);
  });

  it('only paid, not yet shipped US orders can get a label', () => {
    const order = (last, country = 'US', deliveryMethod = 'shipping') => ({
      lastTransition: last,
      protectedData: { deliveryMethod, shippingDetails: { address: { country } } },
    });
    expect(labelOrderProblem(order('transition/confirm-payment'))).toBe(null);
    expect(labelOrderProblem(order('transition/confirm-payment', 'us'))).toBe(null);
    expect(labelOrderProblem(order('transition/mark-delivered'))).toBe('not-open');
    expect(labelOrderProblem(order('transition/request-payment'))).toBe('not-open');
    expect(labelOrderProblem(order('transition/confirm-payment', 'CA'))).toBe('not-us');
    expect(labelOrderProblem(order('transition/confirm-payment', 'US', 'pickup'))).toBe(
      'not-shipping'
    );
  });
});

describe('signature and insurance (Build 4)', () => {
  const { isTooValuableToInsure, needsSignatureAndInsurance } = labelsCore;

  it('is over $500, not at $500', () => {
    expect(needsSignatureAndInsurance(50000)).toBe(false);
    expect(needsSignatureAndInsurance(50001)).toBe(true);
    expect(needsSignatureAndInsurance(4500)).toBe(false);
  });

  it('offers no label when the item is worth more than $10,000', () => {
    expect(isTooValuableToInsure(1000000)).toBe(false);
    expect(isTooValuableToInsure(1000001)).toBe(true);
    expect(isTooValuableToInsure(4500)).toBe(false);
  });
});

describe('"Our pick", what the buyer paid and the listing box (Build 3)', () => {
  const {
    pickRate,
    buyerPaidShippingCents,
    compareToBuyerPaid,
    listingHasBox,
    listingBoxData,
  } = labelsCore;
  const rate = (rateId, amountCents, days, serviceToken = 'usps_priority') => ({
    rateId,
    amountCents,
    days,
    serviceToken,
  });

  it('picks the cheapest, and the faster one when two cost the same', () => {
    expect(pickRate([rate('a', 1210, 4), rate('b', 845, 2), rate('c', 900, 1)]).rateId).toBe('b');
    expect(pickRate([rate('slow', 845, 5), rate('fast', 845, 2)]).rateId).toBe('fast');
    // A price with no days counts as the slowest
    expect(pickRate([rate('unknown', 845, null), rate('known', 845, 3)]).rateId).toBe('known');
    expect(pickRate([])).toBe(null);
    expect(pickRate(null)).toBe(null);
  });

  it('never picks USPS Media Mail, even when it is the cheapest', () => {
    expect(configLabels.pickSkipsServices).toEqual(['usps_media_mail']);
    const picked = pickRate([
      rate('media', 400, 5, 'usps_media_mail'),
      rate('ground', 650, 4, 'usps_ground_advantage'),
    ]);
    expect(picked.rateId).toBe('ground');
    // Only Media Mail offered: no pick (the seller can still choose it under "See other options")
    expect(pickRate([rate('media', 400, 5, 'usps_media_mail')])).toBe(null);
  });

  it("reads what the buyer paid for shipping from the order's lines", () => {
    const line = (code, amount, extra = {}) => ({
      code,
      lineTotal: { amount, currency: 'USD' },
      includeFor: ['customer', 'provider'],
      ...extra,
    });
    expect(
      buyerPaidShippingCents([line('line-item/item', 4500), line('line-item/shipping-fee', 900)])
    ).toBe(900);
    // Several shipping lines add up; a reversal and a seller-only line don't count
    expect(
      buyerPaidShippingCents([
        line('line-item/shipping-fee', 600),
        line('line-item/shipping-fee', 300),
        line('line-item/shipping-fee', 900, { reversal: true }),
        line('line-item/shipping-fee', 900, { includeFor: ['provider'] }),
      ])
    ).toBe(900);
    // No shipping line: the buyer paid nothing for shipping
    expect(buyerPaidShippingCents([line('line-item/item', 4500)])).toBe(0);
    expect(buyerPaidShippingCents(undefined)).toBe(null);
  });

  it('compares the label price with what the buyer paid', () => {
    expect(compareToBuyerPaid(900, 845)).toEqual({ kind: 'less', cents: 55 });
    expect(compareToBuyerPaid(500, 845)).toEqual({ kind: 'more', cents: 345 });
    expect(compareToBuyerPaid(845, 845)).toEqual({ kind: 'same', cents: 0 });
    expect(compareToBuyerPaid(null, 845)).toBe(null);
  });

  it('knows when a listing has its own box, and writes one with the sell form keys', () => {
    expect(
      listingHasBox({ boxLengthIn: 12, boxWidthIn: 9, boxHeightIn: 2, boxWeightLb: 1.5 })
    ).toBe(true);
    expect(listingHasBox({ boxLengthIn: 12 })).toBe(false);
    expect(listingHasBox(undefined)).toBe(false);
    expect(listingBoxData({ lengthIn: 12, widthIn: 9, heightIn: 2, weightLb: 1.5 })).toEqual({
      boxLengthIn: 12,
      boxWidthIn: 9,
      boxHeightIn: 2,
      boxWeightLb: 1.5,
    });
  });
});

describe('Shipping price helper: the CapeSwap label price on the Delivery step', () => {
  const { estimatePlaceFor, estimateKeyOf, savedEstimate, startingParcel } = labelsCore;

  it('prices western sellers to Maine and everyone else to Washington state', () => {
    expect(estimatePlaceFor('94117')).toBe('maine');
    expect(estimatePlaceFor('80202')).toBe('maine');
    expect(estimatePlaceFor('04101')).toBe('washington');
    expect(estimatePlaceFor('78701')).toBe('washington');
    expect(estimatePlaceFor('')).toBe('washington');
    expect(configLabels.estimateTo.maine).toMatchObject({ state: 'ME', zip: '04101' });
    expect(configLabels.estimateTo.washington).toMatchObject({ state: 'WA', zip: '98104' });
  });

  it('keys a price on the box, weight, insured price and ZIP', () => {
    const parcel = { lengthIn: '14', widthIn: 10, heightIn: '4.0', weightLb: '2' };
    expect(estimateKeyOf({ parcel, zip: '94117-1234' })).toBe('14x10x4|2|0|94117');
    expect(estimateKeyOf({ parcel, insuredCents: 65000, zip: '94117' })).toBe(
      '14x10x4|2|65000|94117'
    );
    expect(estimateKeyOf({ parcel: { ...parcel, heightIn: '' }, zip: '94117' })).toBe(null);
    expect(estimateKeyOf({ parcel, zip: '' })).toBe(null);
  });

  it('uses a saved price only for the same key', () => {
    const saved = { cents: 845, key: '14x10x4|2|0|94117' };
    const data = { capeswapShippingEstimate: saved };
    expect(savedEstimate(data, '14x10x4|2|0|94117')).toEqual(saved);
    expect(savedEstimate(data, '14x10x4|3|0|94117')).toBe(null);
    expect(savedEstimate({}, '14x10x4|2|0|94117')).toBe(null);
    expect(savedEstimate(data, null)).toBe(null);
  });

  it("starts the label box from the seller's own box size in the helper", () => {
    const own = { box: 'custom', weightPounds: 3, lengthIn: 20, widthIn: 16, heightIn: 6 };
    expect(startingParcel({}, { capeswapShipping: own })).toEqual({
      lengthIn: '20',
      widthIn: '16',
      heightIn: '6',
      weightLb: '3',
      from: 'lastBox',
    });
    // The listing's own box still comes first
    expect(
      startingParcel(
        { boxLengthIn: 12, boxWidthIn: 9, boxHeightIn: 2, boxWeightLb: 1.5 },
        { capeswapShipping: own }
      ).from
    ).toBe('listing');
  });
});

describe("CapeSwap labels: the Shipping price helper's box for a listing", () => {
  const { startingParcel, helperBoxOf, sameParcel } = labelsCore;
  const helper = { lengthIn: 14, widthIn: 10, heightIn: 4, weightLb: 2 };

  it("comes after the listing's own box and before the seller's last box", () => {
    const last = { capeswapShipping: { box: 'small', weightPounds: 1 } };
    expect(startingParcel({ capeswapHelperBox: helper }, last)).toEqual({
      lengthIn: '14',
      widthIn: '10',
      heightIn: '4',
      weightLb: '2',
      from: 'helper',
    });
    expect(
      startingParcel(
        {
          boxLengthIn: 12,
          boxWidthIn: 9,
          boxHeightIn: 2,
          boxWeightLb: 1.5,
          capeswapHelperBox: helper,
        },
        last
      ).from
    ).toBe('listing');
    expect(startingParcel({ capeswapHelperBox: { ...helper, weightLb: 0 } }, last).from).toBe(
      'lastBox'
    );
  });

  it('is read only when whole, and compared by its numbers', () => {
    expect(helperBoxOf({ capeswapHelperBox: helper })).toEqual(helper);
    expect(helperBoxOf({ capeswapHelperBox: { lengthIn: 14 } })).toBe(null);
    expect(helperBoxOf(null)).toBe(null);
    expect(
      sameParcel({ lengthIn: '14', widthIn: '10.0', heightIn: '4', weightLb: '2' }, helper)
    ).toBe(true);
    expect(sameParcel({ ...helper, weightLb: 3 }, helper)).toBe(false);
    expect(sameParcel(helper, null)).toBe(false);
  });
});
