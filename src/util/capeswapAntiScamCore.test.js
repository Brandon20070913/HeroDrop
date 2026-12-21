const core = require('./capeswapAntiScamCore');

describe('anti-scam layer 1: weights', () => {
  it('reads the ways people write a weight', () => {
    expect(core.parseWeightOz('35')).toBe(35);
    expect(core.parseWeightOz('35 oz')).toBe(35);
    expect(core.parseWeightOz('2.2 lb')).toBe(35.2);
    expect(core.parseWeightOz('2 lb 3 oz')).toBe(35);
    expect(core.parseWeightOz('2lbs 3oz')).toBe(35);
    expect(core.parseWeightOz('1 kg')).toBe(35.3);
    expect(core.parseWeightOz('500 g')).toBe(17.6);
    expect(core.parseWeightOz(12.25)).toBe(12.3);
  });

  it('refuses what is not a weight', () => {
    ['', ' ', 'heavy', '0', '-3', '3 stones', '99999 lb', null, undefined, NaN].forEach(value =>
      expect(core.parseWeightOz(value)).toBeNull()
    );
  });

  it('flags a return only when it is more than 15% and more than 4 oz off', () => {
    // 10 oz lighter on 40 oz: 25% and 10 oz
    expect(core.isWeightMismatch(40, 30)).toBe(true);
    // 3 oz on 10 oz: 30%, but not over 4 oz
    expect(core.isWeightMismatch(10, 13)).toBe(false);
    // 5 oz on 100 oz: over 4 oz, but only 5%
    expect(core.isWeightMismatch(100, 95)).toBe(false);
    // heavier counts too
    expect(core.isWeightMismatch(20, 30)).toBe(true);
    expect(core.isWeightMismatch(null, 30)).toBe(false);
  });

  it('keeps one reading per side and source, and the seller receipt over the label', () => {
    let saved = core.withWeightReading(null, { side: 'outbound', source: 'label', oz: 32 });
    saved = core.withWeightReading(saved, { side: 'outbound', source: 'seller-receipt', oz: 30 });
    saved = core.withWeightReading(saved, { side: 'outbound', source: 'seller-receipt', oz: 31 });
    const state = core.weightsStateOf(saved);
    expect(state.readings.filter(r => r.side === 'outbound')).toHaveLength(2);
    expect(state.outboundWeightOz).toBe(31);
    expect(state.outboundSource).toBe('seller-receipt');
    expect(state.weightMismatchFlag).toBe(false);
    expect(saved.outboundWeightOz).toBe(31);
  });

  it('compares the return reading furthest from the outbound weight', () => {
    let saved = core.withWeightReading(null, { side: 'outbound', source: 'label', oz: 40 });
    saved = core.withWeightReading(saved, { side: 'return', source: 'buyer-receipt', oz: 39 });
    saved = core.withWeightReading(saved, { side: 'return', source: 'seller-arrival', oz: 24 });
    const state = core.weightsStateOf(saved);
    expect(state.returnWeightOz).toBe(24);
    expect(state.returnSource).toBe('seller-arrival');
    expect(state.weightMismatchFlag).toBe(true);
    expect(state.diffOz).toBe(-16);
    expect(state.diffPercent).toBe(40);
    expect(saved.weightMismatchFlag).toBe(true);
  });

  it('ignores readings it does not know', () => {
    const state = core.weightsStateOf({
      readings: [
        { side: 'outbound', source: 'buyer-receipt', oz: 10 },
        { side: 'sideways', source: 'label', oz: 10 },
        { side: 'return', source: 'seller-arrival', oz: 'ten' },
      ],
    });
    expect(state.readings).toHaveLength(0);
    expect(state.weightMismatchFlag).toBe(false);
  });

  it('takes the label weight from a Shippo parcel', () => {
    expect(core.ozFromParcel({ weight: '2', mass_unit: 'lb' })).toBe(32);
    expect(core.ozFromParcel({ weight: '20', mass_unit: 'oz' })).toBe(20);
    expect(core.ozFromParcel({ weight: '1', mass_unit: 'kg' })).toBe(35.3);
    expect(core.ozFromParcel({})).toBeNull();
  });
});

describe('anti-scam layer 2: numbers', () => {
  it('cleans a serial number, and refuses one with other characters', () => {
    expect(core.cleanSerial('  4K7-22019 ')).toBe('4K7-22019');
    expect(core.cleanSerial('')).toBe('');
    expect(core.cleanSerial('<script>')).toBeNull();
    expect(core.cleanSerial('x'.repeat(41))).toBeNull();
  });

  it('reads the numbers a listing has, and freezes a copy', () => {
    const publicData = {
      certNumber: '1234567001',
      gradingCompany: 'cgc',
      editionNumber: 142,
      editionSize: 500,
      capeswapSerialOrBarcode: 'SN-0042',
    };
    expect(core.lockedNumbersOf(publicData)).toEqual({
      certNumber: '1234567001',
      certCompany: 'CGC',
      editionNumber: 142,
      editionSize: 500,
      serialOrBarcode: 'SN-0042',
    });
    const snapshot = core.lockedSnapshotOf(publicData, {
      listingId: 'listing-1',
      at: '2026-12-20T10:00:00.000Z',
    });
    expect(snapshot.listingId).toBe('listing-1');
    expect(core.lockedNumbersStateOf(snapshot)).toEqual({
      certNumber: '1234567001',
      certCompany: 'CGC',
      editionNumber: 142,
      editionSize: 500,
      serialOrBarcode: 'SN-0042',
      lockedAt: '2026-12-20T10:00:00.000Z',
    });
    expect(core.editionText(142, 500)).toBe('142/500');
  });

  it('has nothing to freeze for a listing without numbers, and leaves out "other"', () => {
    expect(core.lockedNumbersOf({})).toBeNull();
    expect(core.lockedSnapshotOf({}, { listingId: 'l', at: 'x' })).toBeNull();
    expect(core.lockedNumbersOf({ certNumber: '9', gradingCompany: 'other' })).toEqual({
      certNumber: '9',
    });
  });
});

describe('anti-scam layer 3: identifiers before hashing', () => {
  it('writes one address the same way however it was typed', () => {
    const a = core.normalizedAddressOf({
      line1: '123 North Main Street',
      line2: 'Apt #4',
      postalCode: '94110-1234',
    });
    const b = core.normalizedAddressOf({
      line1: '123 n. main st.',
      line2: 'Unit 4',
      postalCode: '94110',
    });
    expect(a).toBe(b);
    expect(a).toMatch(/\|94110$/);
    expect(core.normalizedAddressOf({ line1: '', postalCode: '' })).toBeNull();
  });

  it('writes one phone the same way', () => {
    expect(core.normalizedPhoneOf('+1 (415) 555-0100')).toBe('4155550100');
    expect(core.normalizedPhoneOf('415.555.0100')).toBe('4155550100');
    expect(core.normalizedPhoneOf('12')).toBeNull();
  });
});

describe('anti-scam layer 5: who checks their ID', () => {
  const base = {
    on: true,
    itemCents: 30000,
    completedPurchases: 0,
    verified: false,
    minCents: 25000,
  };
  it('asks a buyer with no completed purchases, from $250', () => {
    expect(core.buyerIdCheckNeeded(base)).toBe(true);
    expect(core.buyerIdCheckNeeded({ ...base, itemCents: 24999 })).toBe(false);
    expect(core.buyerIdCheckNeeded({ ...base, completedPurchases: 1 })).toBe(false);
    expect(core.buyerIdCheckNeeded({ ...base, verified: true })).toBe(false);
    expect(core.buyerIdCheckNeeded({ ...base, on: false })).toBe(false);
  });
});
