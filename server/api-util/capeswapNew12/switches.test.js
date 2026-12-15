const configNew12 = require('../../../src/config/configNew12');
const { envNameOf, isNew12On, new12Switches, READY_CHECKS } = require('./switches');

describe('the new 12 features: switches', () => {
  it('names each setting after the feature id', () => {
    expect(envNameOf('shipsFrom')).toBe('NEW12_SHIPS_FROM_ENABLED');
    expect(envNameOf('currencyEveryDevice')).toBe('NEW12_CURRENCY_EVERY_DEVICE_ENABLED');
    expect(envNameOf('languages')).toBe('NEW12_LANGUAGES_ENABLED');
    expect(envNameOf('rightToLeft')).toBe('NEW12_RIGHT_TO_LEFT_ENABLED');
  });

  it('starts every feature off', () => {
    configNew12.features.forEach(f => {
      expect(f.enabled).toBe(false);
      expect(isNew12On(f.id, {})).toBe(false);
    });
    expect(Object.values(new12Switches({})).every(v => v === false)).toBe(true);
  });

  it('turns a feature on with its setting, and "false" always wins', () => {
    const id = configNew12.features[0].id;
    const name = envNameOf(id);
    const ready = READY_CHECKS[id];
    if (!ready) {
      expect(isNew12On(id, { [name]: 'true' })).toBe(true);
      expect(isNew12On(id, { [name]: ' TRUE ' })).toBe(true);
    }
    expect(isNew12On(id, { [name]: 'false' })).toBe(false);
    expect(isNew12On(id, { [name]: 'yes' })).toBe(false);
  });

  it('knows nothing of unknown features', () => {
    expect(isNew12On('noSuchFeature', { NEW12_NO_SUCH_FEATURE_ENABLED: 'true' })).toBe(false);
  });

  it('gives every feature a unique id and number', () => {
    const ids = configNew12.features.map(f => f.id);
    const numbers = configNew12.features.map(f => f.number);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});
