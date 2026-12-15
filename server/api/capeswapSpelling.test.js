const { suggest } = require('./capeswapSpelling');
const { buildVocabulary } = require('../../src/util/capeswapSpellingCore');

const response = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  return res;
};

const ON = { NEW12_SPELLING_HELP_ENABLED: 'true' };
const words = { vocabulary: () => Promise.resolve(buildVocabulary(['Batman figure'])) };

describe('GET /api/capeswap/spelling', () => {
  it('is not there while the switch is off', async () => {
    const res = response();
    await suggest({ query: { q: 'batmn' } }, res, { env: {}, words });
    expect(res.statusCode).toBe(404);
  });

  it('answers the fixed words', async () => {
    const res = response();
    await suggest({ query: { q: 'batmn figure' } }, res, { env: ON, words });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, suggestion: 'batman figure' });
  });

  it('answers null when there is nothing to fix or no words are known', async () => {
    const res = response();
    await suggest({ query: { q: 'batman' } }, res, { env: ON, words });
    expect(res.body.suggestion).toBe(null);
    const res2 = response();
    await suggest({ query: { q: 'batmn' } }, res2, {
      env: ON,
      words: { vocabulary: () => Promise.resolve(null) },
    });
    expect(res2.body.suggestion).toBe(null);
  });

  it('refuses no words or too many letters', async () => {
    const res = response();
    await suggest({ query: {} }, res, { env: ON, words });
    expect(res.statusCode).toBe(400);
    const res2 = response();
    await suggest({ query: { q: 'a'.repeat(201) } }, res2, { env: ON, words });
    expect(res2.statusCode).toBe(400);
  });
});
