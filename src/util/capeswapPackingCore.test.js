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
});
