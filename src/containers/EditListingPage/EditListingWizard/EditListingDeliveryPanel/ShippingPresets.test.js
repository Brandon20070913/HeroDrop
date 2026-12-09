import { shippingPresets } from './ShippingPresets';
import configCapeSwapShipping from '../../../../config/configCapeSwapShipping';

describe('shipping presets (fix #38)', () => {
  it('come from the config, in cents', () => {
    expect(shippingPresets()).toEqual([
      { id: 'comicCard', cents: 500 },
      { id: 'smallFigure', cents: 800 },
      { id: 'boxedFigure', cents: 1200 },
      { id: 'statue', cents: 2500 },
      { id: 'largeStatue', cents: 4500 },
    ]);
    expect(configCapeSwapShipping.presets).toHaveLength(5);
  });

  it('skip a preset with a missing or wrong amount', () => {
    expect(
      shippingPresets([{ id: 'a', usd: 0 }, { id: 'b' }, { id: 'c', usd: 7.5 }, null])
    ).toEqual([{ id: 'c', cents: 750 }]);
  });

  it('every preset has a name in the words file', () => {
    const words = require('../../../../translations/en.json');
    shippingPresets().forEach(p => expect(words[`HeroDrop.shippingPresets.${p.id}`]).toBeTruthy());
  });
});
