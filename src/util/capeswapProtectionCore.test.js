const core = require('./capeswapProtectionCore');

const ALL_ON = {
  on: { proofCode: true, editionLock: true, flatLay: true, certPhoto: true },
  numbers: { proofCodeMinCents: 15000, proofCodeSalesBelow: 10 },
};
const only = (...names) => ({
  ...ALL_ON,
  on: names.reduce((all, n) => ({ ...all, [n]: true }), {}),
});
const needs = (input, rules = ALL_ON) =>
  core.protectionNeedsOf({ imageIds: [], priceCents: 5000, sales: 50, ...input }, rules);

describe('CapeSwap protection suite: the code on paper', () => {
  it('writes the code as CS- and 4 characters', () => {
    expect(core.paperCodeOf('K7QXM')).toBe('CS-K7QX');
    expect(core.paperCodeOf('')).toBe(null);
  });

  it('puts a handwritten S read as 5 right', () => {
    expect(core.cleanPaperCodeRead('c5-k7qx')).toBe('CSK7QX');
    expect(core.cleanPaperCodeRead('CS K7QX')).toBe('CSK7QX');
  });
});

describe('CapeSwap protection suite: who needs the code photo', () => {
  const listing = { publicData: { categoryLevel1: 'vinyl-figures', box: 'sealed' } };

  it('asks a Hero seller from $150 up only', () => {
    expect(needs({ ...listing, priceCents: 14999, sales: 10 })).toEqual([]);
    expect(needs({ ...listing, priceCents: 15000, sales: 10 })).toEqual(['proof']);
  });

  it('asks a seller below 10 sales at any price', () => {
    expect(needs({ ...listing, priceCents: 2000, sales: 9 })).toEqual(['proof']);
  });

  it('is done with a passed photo that is still on the listing, and waits with a pending one', () => {
    const passed = { photoProof: { imageId: 'a' } };
    const pending = { photoProofPending: { imageId: 'a' } };
    expect(needs({ ...listing, sales: 0, metadata: passed, imageIds: ['a'] })).toEqual([]);
    expect(needs({ ...listing, sales: 0, metadata: passed, imageIds: ['b'] })).toEqual(['proof']);
    expect(needs({ ...listing, sales: 0, metadata: pending, imageIds: ['a'] })).toEqual([
      'proof-waiting',
    ]);
  });

  it('asks nothing while the switch is off, and nothing of a collection item', () => {
    expect(needs({ ...listing, sales: 0 }, only('flatLay'))).toEqual([]);
    expect(needs({ publicData: { listingType: 'capeswap-collection' }, sales: 0 })).toEqual([]);
  });
});

describe('CapeSwap protection suite: numbered statues', () => {
  const rules = only('editionLock');
  const statue = extra => ({ categoryLevel1: 'statues', box: 'opened', ...extra });

  it('finds the maker in the title, whole words only', () => {
    expect(core.namesNumberedMaker('Prime-1 Studio Batman 1/3')).toBe(true);
    expect(core.namesNumberedMaker('Iron Studios Hulk')).toBe(true);
    expect(core.namesNumberedMaker('Iron Man statue')).toBe(false);
  });

  it('needs the number and its photo for a numbered maker or a numbered edition', () => {
    const title = 'Sideshow Premium Format Batman';
    expect(needs({ title, publicData: statue() }, rules)).toEqual(['edition-number']);
    expect(needs({ title: 'Batman', publicData: statue() }, rules)).toEqual([]);
    expect(
      needs({ title: 'Batman', publicData: statue({ editionType: ['numbered'] }) }, rules)
    ).toEqual(['edition-number']);
    const numbered = statue({ editionNumber: 142, editionSize: 500 });
    expect(needs({ title, publicData: numbered }, rules)).toEqual(['edition-photo']);
    expect(
      needs(
        {
          title,
          publicData: { ...numbered, capeswapProtectionPhotos: { edition: 'p1' } },
          imageIds: ['p1'],
        },
        rules
      )
    ).toEqual([]);
  });

  it('takes "it has no number", and the photo already in the edition number slot', () => {
    const title = 'XM Studios Thor';
    expect(needs({ title, publicData: statue({ capeswapNotNumbered: true }) }, rules)).toEqual([]);
    const withSlot = statue({
      editionNumber: 1,
      editionSize: 999,
      photoSlots: { p2: 'edition-number' },
    });
    expect(needs({ title, publicData: withSlot, imageIds: ['p1', 'p2'] }, rules)).toEqual([]);
    expect(needs({ title, publicData: withSlot, imageIds: ['p1'] }, rules)).toEqual([
      'edition-photo',
    ]);
  });
});

describe('CapeSwap protection suite: opened sets and 1/6 figures', () => {
  const rules = only('flatLay');
  const lego = extra => ({ categoryLevel1: 'lego-sets', box: 'opened', ...extra });

  it('asks only opened LEGO sets and 1/6 figures', () => {
    expect(needs({ publicData: lego() }, rules)).toEqual(['parts-answer', 'flat-lay']);
    expect(needs({ publicData: lego({ box: 'sealed' }) }, rules)).toEqual([]);
    const figure = scale => ({
      categoryLevel1: 'action-figures',
      box: 'no-box',
      figureScale: scale,
      contents: 'complete',
    });
    expect(needs({ publicData: figure('sixth-scale') }, rules)).toEqual(['flat-lay']);
    expect(needs({ publicData: figure('6-inch') }, rules)).toEqual([]);
    expect(
      needs({ publicData: { ...figure('sixth-scale'), gradingCompany: 'afa' } }, rules)
    ).toEqual([]);
  });

  it('never lets "complete" through without the photo', () => {
    expect(needs({ publicData: lego({ contents: 'complete' }) }, rules)).toEqual(['flat-lay']);
  });

  it('needs words for what is missing', () => {
    const missing = lego({ contents: 'missing', capeswapProtectionPhotos: { flatLay: 'p' } });
    expect(needs({ publicData: missing, imageIds: ['p'] }, rules)).toEqual(['parts-note']);
    expect(
      needs(
        { publicData: { ...missing, capeswapMissingParts: 'One minifigure' }, imageIds: ['p'] },
        rules
      )
    ).toEqual([]);
  });
});

describe('CapeSwap protection suite: graded items', () => {
  const rules = only('certPhoto');

  it('needs the company, the number and the label photo', () => {
    const graded = extra => ({ categoryLevel1: 'comics', gradingCompany: 'cgc', ...extra });
    expect(needs({ publicData: graded() }, rules)).toEqual(['cert-number', 'cert-photo']);
    expect(needs({ publicData: { categoryLevel1: 'comics', condition: 'graded' } }, rules)).toEqual(
      ['cert-company', 'cert-number', 'cert-photo']
    );
    expect(
      needs(
        {
          publicData: graded({
            certNumber: '4123456001',
            capeswapProtectionPhotos: { certLabel: 'p' },
          }),
          imageIds: ['p'],
        },
        rules
      )
    ).toEqual([]);
    expect(needs({ publicData: { categoryLevel1: 'comics' } }, rules)).toEqual([]);
  });
});

describe('CapeSwap protection suite: the note on a held listing', () => {
  it('reads only what it knows', () => {
    expect(core.protectionHoldOf({ capeswapProtectionHold: { needs: ['proof', 'x'] } })).toEqual({
      needs: ['proof'],
      at: null,
      closed: false,
    });
    expect(core.protectionHoldOf({ capeswapProtectionHold: { needs: ['x'] } })).toBe(null);
    expect(core.protectionHoldOf({})).toBe(null);
  });
});

describe('CapeSwap protection suite: a listing that was for sale before', () => {
  const note = extra => ({
    capeswapProtectionExisting: {
      price: 20000,
      images: ['a', 'b'],
      rules: ['proofCode'],
      ...extra,
    },
  });
  const listing = {
    publicData: { categoryLevel1: 'lego-sets', box: 'opened', contents: 'complete' },
    priceCents: 20000,
    imageIds: ['b', 'a'],
  };

  it('is left alone by the checks on its note only', () => {
    expect(needs({ ...listing, metadata: note() })).toEqual(['flat-lay']);
    expect(needs({ ...listing, metadata: note({ rules: ['proofCode', 'flatLay'] }) })).toEqual([]);
  });

  it('is checked after a new price or other photos', () => {
    expect(needs({ ...listing, metadata: note(), priceCents: 19999 })).toContain('proof');
    expect(needs({ ...listing, metadata: note(), imageIds: ['a'] })).toContain('proof');
    expect(needs({ ...listing, metadata: note(), imageIds: ['a', 'b', 'c'] })).toContain('proof');
  });

  it('ignores a note that makes no sense', () => {
    [null, 'x', { images: 'a' }, { images: ['a', 'b'], price: 20000, rules: ['x'] }].forEach(bad =>
      expect(needs({ ...listing, metadata: { capeswapProtectionExisting: bad } })).toContain(
        'proof'
      )
    );
  });
});
