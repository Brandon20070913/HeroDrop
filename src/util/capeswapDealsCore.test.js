import configFeatures22 from '../config/configFeatures22';
import configMoney from '../config/configMoney';
import {
  BUNDLE_KEY,
  FEE_BREAK_KEY,
  SALE_KEY,
  activeSalePercent,
  bundleShippingCents,
  chooseDeal,
  codeTextProblem,
  creatorCodeOffInCents,
  extendedFeeBreakUntil,
  feeBreakPercent,
  feePercentToUse,
  findShopCode,
  normalizeCode,
  priceAfterPercent,
  readBundle,
  readSale,
  readShopCodes,
  saleState,
  today,
} from './capeswapDealsCore';

const settings = configFeatures22;
// Noon in Los Angeles on December 15, 2026
const now = new Date('2026-12-15T20:00:00Z');

describe('CapeSwap deals: a sale on a listing (22 features, 14)', () => {
  const sale = { percent: 20, startsAt: '2026-12-10', endsAt: '2026-12-20' };

  it('reads a sale that follows the rules and refuses one that does not', () => {
    expect(readSale(sale, settings)).toEqual(sale);
    expect(readSale({ ...sale, extra: 'x' }, settings)).toEqual(sale);
    expect(readSale({ ...sale, percent: 4 }, settings)).toBe(null);
    expect(readSale({ ...sale, percent: 71 }, settings)).toBe(null);
    expect(readSale({ ...sale, percent: 12.5 }, settings)).toBe(null);
    expect(readSale({ ...sale, percent: '20' }, settings)).toBe(null);
    expect(readSale({ ...sale, startsAt: '2026-12-21' }, settings)).toBe(null);
    expect(readSale({ ...sale, endsAt: '2026-02-30' }, settings)).toBe(null);
    expect(readSale({ ...sale, endsAt: '2027-03-01' }, settings)).toBe(null);
    expect(readSale(null, settings)).toBe(null);
  });

  it('knows whether a sale is running, on Pacific days', () => {
    expect(today(now)).toBe('2026-12-15');
    expect(saleState(sale, settings, now)).toBe('on');
    expect(saleState(sale, settings, new Date('2026-12-10T07:59:00Z'))).toBe('upcoming');
    expect(saleState(sale, settings, new Date('2026-12-10T08:01:00Z'))).toBe('on');
    // The last day runs until midnight in Los Angeles
    expect(saleState(sale, settings, new Date('2026-12-21T07:59:00Z'))).toBe('on');
    expect(saleState(sale, settings, new Date('2026-12-21T08:01:00Z'))).toBe('ended');
    expect(saleState({ percent: 200 }, settings, now)).toBe('none');
    expect(activeSalePercent({ [SALE_KEY]: sale }, settings, now)).toBe(20);
    expect(activeSalePercent({ [SALE_KEY]: sale }, settings, new Date('2027-01-01'))).toBe(0);
    expect(activeSalePercent({}, settings, now)).toBe(0);
  });

  it('works out the sale price to the cent', () => {
    expect(priceAfterPercent(10000, 20)).toBe(8000);
    expect(priceAfterPercent(999, 15)).toBe(849);
    expect(priceAfterPercent(1, 50)).toBe(0);
  });
});

describe('CapeSwap deals: a seller’s codes (22 features, 14)', () => {
  const codes = [
    { code: 'figurefan10', percent: 10, endsAt: '2026-12-31', limit: 3 },
    { code: 'FOREVER5', percent: 5, endsAt: null, limit: null },
    { code: 'OLDCODE', percent: 10, endsAt: '2026-12-01', limit: null },
    { code: 'FOREVER5', percent: 50 },
    { code: 'no', percent: 10 },
  ];

  it('cleans a code and says what is wrong with its text', () => {
    expect(normalizeCode('  figure fan10 ')).toBe('FIGUREFAN10');
    expect(codeTextProblem('abc', settings)).toBe('short');
    expect(codeTextProblem('A'.repeat(21), settings)).toBe('long');
    expect(codeTextProblem('FAN-10', settings)).toBe('letters');
    expect(codeTextProblem('FAN10', settings)).toBe(null);
  });

  it('keeps the codes that follow the rules, the first of each name', () => {
    expect(readShopCodes(codes, settings)).toEqual([
      { code: 'FIGUREFAN10', percent: 10, endsAt: '2026-12-31', limit: 3 },
      { code: 'FOREVER5', percent: 5, endsAt: null, limit: null },
      { code: 'OLDCODE', percent: 10, endsAt: '2026-12-01', limit: null },
    ]);
    expect(readShopCodes('nope', settings)).toEqual([]);
  });

  it('finds a typed code, or says why it can’t be used', () => {
    expect(findShopCode(codes, {}, 'FigureFan10', settings, now).code.percent).toBe(10);
    expect(findShopCode(codes, { FIGUREFAN10: 2 }, 'FIGUREFAN10', settings, now).problem).toBe(
      null
    );
    expect(findShopCode(codes, { FIGUREFAN10: 3 }, 'FIGUREFAN10', settings, now)).toEqual({
      code: null,
      problem: 'usedUp',
    });
    expect(findShopCode(codes, null, 'OLDCODE', settings, now).problem).toBe('ended');
    expect(findShopCode(codes, null, 'NOPE', settings, now).problem).toBe('invalid');
    expect(findShopCode(codes, null, '', settings, now).problem).toBe('invalid');
  });
});

describe('CapeSwap deals: bundles (22 features, 7)', () => {
  it('reads a seller’s bundle settings', () => {
    const saved = { [BUNDLE_KEY]: { percent: 10, extraShippingCents: 200 } };
    expect(readBundle(saved, settings)).toEqual({ percent: 10, extraShippingCents: 200 });
    expect(readBundle({ [BUNDLE_KEY]: { percent: 0, extraShippingCents: 0 } }, settings)).toEqual({
      percent: 0,
      extraShippingCents: 0,
    });
    expect(readBundle({ [BUNDLE_KEY]: { percent: 51, extraShippingCents: 0 } }, settings)).toBe(
      null
    );
    expect(readBundle({ [BUNDLE_KEY]: { percent: 10, extraShippingCents: 5001 } }, settings)).toBe(
      null
    );
    expect(readBundle({}, settings)).toBe(null);
  });

  it('charges the highest shipping fee once, plus the extra-item fee for the others', () => {
    expect(bundleShippingCents([800, 1200, 500], 200)).toBe(1600);
    expect(bundleShippingCents([800], 200)).toBe(800);
    expect(bundleShippingCents([0, 0], 0)).toBe(0);
    expect(bundleShippingCents([], 200)).toBe(null);
    expect(bundleShippingCents([800, null], 200)).toBe(null);
  });
});

describe('CapeSwap deals: the seller invite reward (22 features, 29)', () => {
  it('gives the lower fee only while the reward runs', () => {
    const running = { [FEE_BREAK_KEY]: { until: '2027-01-15T00:00:00.000Z' } };
    const over = { [FEE_BREAK_KEY]: { until: '2026-12-01T00:00:00.000Z' } };
    expect(feeBreakPercent(running, settings, now)).toBe(5);
    expect(feeBreakPercent(over, settings, now)).toBe(null);
    expect(feeBreakPercent({ [FEE_BREAK_KEY]: { until: 'soon' } }, settings, now)).toBe(null);
    expect(feeBreakPercent({}, settings, now)).toBe(null);
    expect(feePercentToUse(10, 5)).toBe(5);
    expect(feePercentToUse(10, null)).toBe(10);
    expect(feePercentToUse(3, 5)).toBe(3);
  });

  it('adds the days after a reward that is still running', () => {
    const running = { [FEE_BREAK_KEY]: { until: '2027-01-15T00:00:00.000Z' } };
    expect(extendedFeeBreakUntil(running, settings, now)).toBe('2027-03-16T00:00:00.000Z');
    expect(extendedFeeBreakUntil({}, settings, now)).toBe('2027-02-13T20:00:00.000Z');
  });
});

describe('CapeSwap deals: one discount per order', () => {
  const order = { itemTotalInCents: 10000, feeInCents: 1000 };

  it('gives none when nothing applies', () => {
    expect(chooseDeal(configMoney, order)).toEqual({ kind: null, amountInCents: 0, paidBy: null });
    expect(chooseDeal(configMoney, { ...order, itemTotalInCents: 0, saleInCents: 5 }).kind).toBe(
      null
    );
  });

  it('picks the one that saves the most', () => {
    const all = {
      ...order,
      saleInCents: 2000,
      shopCodeInCents: 1500,
      bundleInCents: 1000,
      grandOpening: true,
      creatorCodeInCents: 500,
      isGold: true,
    };
    expect(chooseDeal(configMoney, all)).toEqual({
      kind: 'sale',
      amountInCents: 2000,
      paidBy: 'seller',
    });
    expect(chooseDeal(configMoney, { ...all, saleInCents: 0 }).kind).toBe('shopCode');
    expect(chooseDeal(configMoney, { ...all, saleInCents: 0, shopCodeInCents: 0 })).toEqual({
      kind: 'bundle',
      amountInCents: 1000,
      paidBy: 'seller',
    });
  });

  it('never lets a CapeSwap offer be more than CapeSwap’s fee', () => {
    // 10% grand opening on $100 is $10; with a 5% seller fee CapeSwap only has $5 to give
    expect(chooseDeal(configMoney, { ...order, feeInCents: 500, grandOpening: true })).toEqual({
      kind: 'grandOpening',
      amountInCents: 500,
      paidBy: 'capeswap',
    });
    expect(chooseDeal(configMoney, { ...order, feeInCents: 200, creatorCodeInCents: 500 })).toEqual(
      { kind: 'creatorCode', amountInCents: 200, paidBy: 'capeswap' }
    );
    expect(chooseDeal(configMoney, { ...order, isGold: true })).toEqual({
      kind: 'gold',
      amountInCents: 300,
      paidBy: 'capeswap',
    });
  });

  it('uses the seller’s own offer on a tie, then the grand opening, the creator code, Gold', () => {
    expect(chooseDeal(configMoney, { ...order, saleInCents: 300, isGold: true }).kind).toBe('sale');
    expect(
      chooseDeal(configMoney, { ...order, bundleInCents: 1000, grandOpening: true }).kind
    ).toBe('bundle');
    expect(chooseDeal(configMoney, { ...order, creatorCodeInCents: 300, isGold: true }).kind).toBe(
      'creatorCode'
    );
    expect(chooseDeal(configMoney, { ...order, saleInCents: 200, isGold: true }).kind).toBe('gold');
  });

  it('gives a creator code only on an order that is large enough', () => {
    expect(creatorCodeOffInCents(settings, 5000)).toBe(500);
    expect(creatorCodeOffInCents(settings, 4999)).toBe(0);
    expect(creatorCodeOffInCents(null, 9000)).toBe(0);
  });
});
