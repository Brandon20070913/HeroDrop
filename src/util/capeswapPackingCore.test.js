import { packingKind, packingSteps, shipDaysFor } from './capeswapPackingCore';

describe('the packing steps', () => {
  it('follows the shipping rules for comics, slabs and statues', () => {
    expect(packingKind({ categoryLevel1: 'comics' }, 'Amazing Spider-Man 300')).toBe('comic');
    expect(packingKind({ categoryLevel1: 'comics', grade: 'grade-9-8' }, 'ASM 300')).toBe('graded');
    expect(packingKind({ categoryLevel1: 'trading-cards' }, 'PSA 10 Charizard')).toBe('graded');
    expect(packingKind({ categoryLevel1: 'statues' }, 'Sideshow Vader')).toBe('statue');
    expect(packingKind({ categoryLevel1: 'lego-sets' }, 'LEGO 75192')).toBe('boxed');
    expect(packingSteps('statue', {}).map(s => s.id)).toEqual([
      'statue',
      'noMovement',
      'tracking',
      'shipDays',
    ]);
    expect(
      packingSteps('comic', { signatureAndInsurance: true })
        .filter(s => s.rule)
        .map(s => s.id)
    ).toEqual(['comic', 'signature', 'tracking', 'shipDays']);
  });

  it("ships within the seller's promise, never more than 3 business days", () => {
    expect(shipDaysFor(1)).toBe(1);
    expect(shipDaysFor(5)).toBe(3);
    expect(shipDaysFor(undefined)).toBe(3);
  });

  describe('the days to ship within', () => {
    const lastStep = promisedShipDays =>
      packingSteps('boxed', promisedShipDays === 'none' ? {} : { promisedShipDays }).pop();

    it('is the 3 business day rule for a seller who promised nothing shorter', () => {
      const rule = { id: 'shipDays', rule: true };
      expect(lastStep('none')).toEqual(rule);
      expect(lastStep(undefined)).toEqual(rule);
      expect(lastStep(null)).toEqual(rule);
      expect(lastStep(3)).toEqual(rule);
      // Not a number the shop setup offers
      expect(lastStep(0)).toEqual(rule);
      expect(lastStep(5)).toEqual(rule);
      expect(packingSteps('boxed').pop()).toEqual(rule);
    });

    it("is the seller's own promise, and not marked as a rule, when they told buyers fewer days", () => {
      const promise = { id: 'shipPromise', rule: false };
      expect(lastStep(1)).toEqual(promise);
      expect(lastStep(2)).toEqual(promise);
    });

    it('never shows both lines, and changes no other step', () => {
      const ids = options => packingSteps('comic', options).map(s => s.id);
      expect(ids({ signatureAndInsurance: true, promisedShipDays: 1 })).toEqual([
        'comic',
        'noMovement',
        'signature',
        'tracking',
        'shipPromise',
      ]);
      expect(ids({ signatureAndInsurance: true })).toEqual([
        'comic',
        'noMovement',
        'signature',
        'tracking',
        'shipDays',
      ]);
    });
  });
});
