const { createSpellingWords, REFRESH_MS } = require('./spellingWords');

const page = (titles, totalPages = 1) => ({
  data: { data: titles.map(title => ({ attributes: { title } })), meta: { totalPages } },
});

describe('CapeSwap new 12 (5): the words the spelling help knows', () => {
  it('reads the listing titles once, then answers from what it read', async () => {
    const query = jest.fn(() => Promise.resolve(page(['Batman cowl'])));
    let time = 0;
    const words = createSpellingWords({
      getSdk: () => ({ listings: { query } }),
      now: () => time,
      pause: () => Promise.resolve(),
      settings: { typoWords: ['wolverine'], nicknames: { spidey: 'spider-man' } },
    });
    const first = await words.vocabulary();
    expect(first.has('batman')).toBe(true);
    expect(first.has('wolverine')).toBe(true);
    expect(first.has('spider-man')).toBe(true);
    await words.vocabulary();
    expect(query).toHaveBeenCalledTimes(1);
    // An hour later the old words answer while new ones are read
    time = REFRESH_MS;
    await words.vocabulary();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('reads up to 5 pages, only public titles', async () => {
    const query = jest.fn(({ page: n }) => Promise.resolve(page([`Title ${n}`], 9)));
    const words = createSpellingWords({
      getSdk: () => ({ listings: { query } }),
      pause: () => Promise.resolve(),
      settings: {},
    });
    await words.vocabulary();
    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls[0][0]['fields.listing']).toEqual(['title']);
  });

  it('answers null when nothing could be read', async () => {
    const words = createSpellingWords({
      getSdk: () => ({ listings: { query: () => Promise.reject(new Error('down')) } }),
      settings: {},
    });
    await expect(words.vocabulary()).resolves.toBe(null);
  });
});
