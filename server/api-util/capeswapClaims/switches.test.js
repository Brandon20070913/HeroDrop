const { browserSealedSettings, isGuaranteePromiseOn } = require('./switches');

const ON = { SEALED_PROTECTION: 'true', CLAIMS_FROM_PROCESS_VERSION: '5' };

describe('the promise line by the Guarantee button (GUARANTEE_PROMISE_LINE)', () => {
  it('is off unless its own setting is "true": it waits for the lawyer', () => {
    expect(isGuaranteePromiseOn(ON)).toBe(false);
    expect(browserSealedSettings(ON)).not.toHaveProperty('guaranteePromise');
    expect(isGuaranteePromiseOn({ ...ON, GUARANTEE_PROMISE_LINE: 'yes' })).toBe(false);
  });

  it('is told to the browser while it is on, together with the sealed protection', () => {
    const env = { ...ON, GUARANTEE_PROMISE_LINE: 'true' };
    expect(browserSealedSettings(env).guaranteePromise).toBe(true);
    expect(isGuaranteePromiseOn({ GUARANTEE_PROMISE_LINE: 'true' })).toBe(false);
  });
});
