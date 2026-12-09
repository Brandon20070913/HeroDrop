const { comparableName, stickerBrandOf } = require('./capeswapProofCore');

const LIST = [
  { name: 'Hot Toys' },
  { name: 'Good Smile Company', tip: 'Look for the hologram on the back.' },
  { name: 'Pop Mart', tip: '  ' },
];

describe('Sticker & Seal Check (5): the brand list', () => {
  it('compares names without caring about capitals, spaces or punctuation', () => {
    expect(comparableName('Good Smile Company')).toBe('goodsmilecompany');
    expect(comparableName('good-smile-company')).toBe(comparableName('GoodSmile  Company'));
    expect(comparableName('Pokémon')).toBe('pokemon');
    expect(comparableName(null)).toBe('');
  });

  it('finds the brand by its option ID or its label, with its tip', () => {
    expect(stickerBrandOf(['hot-toys'], LIST)).toEqual({ name: 'Hot Toys', tip: null });
    expect(stickerBrandOf(['gsc', 'Good Smile Company'], LIST)).toEqual({
      name: 'Good Smile Company',
      tip: 'Look for the hologram on the back.',
    });
    // An empty tip means the default tip
    expect(stickerBrandOf(['pop-mart'], LIST).tip).toBeNull();
  });

  it('answers null for a brand that is not on the list, or no brand', () => {
    expect(stickerBrandOf(['funko', 'Funko'], LIST)).toBeNull();
    expect(stickerBrandOf([], LIST)).toBeNull();
    expect(stickerBrandOf(['hot-toys'], [])).toBeNull();
  });
});

const {
  editionOf,
  checkEditionInput,
  titleWords,
  titleLikeness,
  isSameEdition,
  editionKeyOf,
} = require('./capeswapProofCore');

describe('Edition Number Guard (6): reading the numbers', () => {
  it('reads an edition only when both numbers are there and the number fits', () => {
    expect(editionOf({ editionNumber: 123, editionSize: 1000 })).toEqual({
      number: 123,
      size: 1000,
    });
    expect(editionOf({ editionNumber: 1001, editionSize: 1000 })).toBeNull();
    expect(editionOf({ editionNumber: 5 })).toBeNull();
    expect(editionOf({ editionNumber: '5', editionSize: '10' })).toBeNull();
    expect(editionOf(null)).toBeNull();
    expect(editionKeyOf({ number: 123, size: 1000 })).toBe('123/1000');
  });

  it('checks what the seller typed', () => {
    expect(checkEditionInput('', '')).toEqual({ ok: true, edition: null });
    expect(checkEditionInput('123', '1,000')).toEqual({
      ok: true,
      edition: { number: 123, size: 1000 },
    });
    expect(checkEditionInput('1,001', '1000')).toEqual({ ok: false, error: 'too-large' });
    expect(checkEditionInput('12', '')).toEqual({ ok: false, error: 'both' });
    expect(checkEditionInput('', '500')).toEqual({ ok: false, error: 'both' });
    expect(checkEditionInput('1.5', '10')).toEqual({ ok: false, error: 'whole-number' });
    expect(checkEditionInput('0', '10')).toEqual({ ok: false, error: 'whole-number' });
    expect(checkEditionInput('-3', '10')).toEqual({ ok: false, error: 'whole-number' });
    expect(checkEditionInput('1', '2000000', 1000000)).toEqual({
      ok: false,
      error: 'size-too-large',
    });
  });
});

describe('Edition Number Guard (6): alike titles', () => {
  it('leaves out punctuation and the words that say nothing about the piece', () => {
    expect(titleWords('Batman 1/4 Scale Statue - Exclusive Edition!')).toEqual([
      'batman',
      '1',
      '4',
    ]);
  });

  it('counts the share of words in common, out of the longer title', () => {
    expect(titleLikeness('Batman Arkham Knight statue', 'Arkham Knight Batman figure')).toBe(1);
    // 3 of 5 words in common: 60%
    expect(
      titleLikeness('Batman Arkham Knight premium format', 'Batman Arkham Knight')
    ).toBeCloseTo(0.6);
    expect(titleLikeness('Iron Man Mark 85', 'Spider-Man No Way Home')).toBeCloseTo(0.2);
    expect(titleLikeness('', 'Batman')).toBe(0);
  });

  const listing = (title, publicData) => ({
    title,
    publicData: { editionNumber: 123, editionSize: 1000, ...publicData },
  });

  it('calls two listings the same piece at 60% alike or more, with the same numbers', () => {
    const a = listing('Batman Arkham Knight premium format statue');
    // 3 of 5 words: exactly 60%
    expect(isSameEdition(a, listing('Batman Arkham Knight 1/4 scale'))).toBe(true);
    expect(isSameEdition(a, listing('Arkham Knight Batman premium format exclusive'))).toBe(true);
    expect(isSameEdition(a, listing('Batman Arkham Knight premium'))).toBe(true);
    // 3 of 6 words: 50%
    expect(isSameEdition(a, listing('Batman Arkham Knight deluxe bust set'))).toBe(false);
  });

  it('needs the same number, size and brand (when both have a brand)', () => {
    const a = listing('Batman Arkham Knight', { brand: 'hot-toys' });
    expect(isSameEdition(a, listing('Batman Arkham Knight', { editionNumber: 124 }))).toBe(false);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { editionSize: 500 }))).toBe(false);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { brand: 'sideshow' }))).toBe(false);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { brand: 'Hot Toys' }))).toBe(true);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { brand: 'hot-toys' }))).toBe(true);
    expect(isSameEdition(a, listing('Batman Arkham Knight'))).toBe(true);
    expect(isSameEdition(a, { title: 'Batman Arkham Knight', publicData: {} })).toBe(false);
  });
});

const {
  photoNoteError,
  photoRequestsOf,
  photoRequestClosesAt,
  photoRequestLabel,
  photoRequestAngleOf,
  myPhotoRequestsOf,
  addPhotoRequest,
} = require('./capeswapProofCore');

describe('Photo Request (2): the note', () => {
  it('allows a short plain note', () => {
    expect(photoNoteError('')).toBeNull();
    expect(photoNoteError('The scuff on the left foot')).toBeNull();
    expect(photoNoteError('Set 75192, base with the number')).toBeNull();
    expect(photoNoteError('x'.repeat(60))).toBeNull();
    expect(photoNoteError('x'.repeat(61))).toBe('too-long');
  });

  it('blocks emails, phone numbers, links, @handles and other apps', () => {
    [
      'mail me at a.b@example.com',
      'call 555-123-4567',
      '(555) 123 4567',
      'see https://example.com',
      'photos on mysite.shop',
      'ask @shelf_king',
      'find me on Instagram',
      'whatsapp me',
    ].forEach(note => expect(photoNoteError(note)).toBe('contact'));
  });
});

describe('Photo Request (2): the requests and their limits', () => {
  const NOW = Date.parse('2026-12-08T12:00:00.000Z');
  const hoursAgo = h => new Date(NOW - h * 3600 * 1000).toISOString();
  const request = (id, angle, extra = {}) => ({
    id,
    angle,
    note: '',
    count: 1,
    createdAt: hoursAgo(1),
    status: 'open',
    ...extra,
  });
  const ask = (requests, mine, angle, newId = 'new000') =>
    addPhotoRequest({ requests, mine, listingId: 'L', angle, note: '', newId, now: NOW });

  it('reads the saved requests and closes the ones older than 7 days', () => {
    const saved = {
      photoRequests: [
        request('a00001', 'feet'),
        request('a00002', 'back', { createdAt: hoursAgo(24 * 7) }),
        request('a00003', 'flaw', { status: 'answered', createdAt: hoursAgo(24 * 9) }),
        { id: 'bad', angle: 'feet' },
        null,
      ],
    };
    expect(photoRequestsOf(saved, { now: NOW }).map(r => [r.id, r.status])).toEqual([
      ['a00001', 'open'],
      ['a00002', 'closed'],
      ['a00003', 'answered'],
    ]);
    expect(
      photoRequestClosesAt(request('a', 'feet', { createdAt: '2026-12-01T00:00:00.000Z' }))
    ).toBe('2026-12-08T00:00:00.000Z');
  });

  it('labels a photo added on request, and reads the angle back', () => {
    expect(photoRequestLabel('box-bottom', 'abc123')).toBe('request:box-bottom:abc123');
    expect(photoRequestAngleOf('request:box-bottom:abc123')).toBe('box-bottom');
    expect(photoRequestAngleOf('sticker')).toBeNull();
  });

  it('adds a new request for a new angle', () => {
    const result = ask([request('a00001', 'feet')], [], 'back');
    expect(result.ok).toBe(true);
    expect(result.joined).toBe(false);
    expect(result.requests.map(r => r.angle)).toEqual(['feet', 'back']);
    expect(result.mine).toEqual([
      { listingId: 'L', requestId: 'new000', angle: 'back', createdAt: hoursAgo(0) },
    ]);
  });

  it('adds 1 to an open request for the same angle, once per buyer', () => {
    const result = ask([request('a00001', 'feet')], [], 'feet');
    expect(result.joined).toBe(true);
    expect(result.requests).toEqual([request('a00001', 'feet', { count: 2 })]);
    expect(ask(result.requests, result.mine, 'feet')).toEqual({
      ok: false,
      error: 'already-asked',
    });
    // An answered request for that angle doesn't count: a new one opens
    const answered = ask([request('a00001', 'feet', { status: 'answered' })], [], 'feet');
    expect(answered.joined).toBe(false);
    expect(answered.requests).toHaveLength(2);
  });

  it('allows 3 requests per buyer in 24 hours', () => {
    const mine = [1, 10, 23].map(h => ({
      listingId: 'other',
      requestId: `r${h}`,
      angle: 'feet',
      createdAt: hoursAgo(h),
    }));
    expect(ask([], mine, 'feet')).toEqual({ ok: false, error: 'daily-limit' });
    mine[2].createdAt = hoursAgo(24);
    expect(ask([], mine, 'feet').ok).toBe(true);
  });

  it('allows 10 open requests per listing', () => {
    const tenOpen = Array.from({ length: 10 }, (_, i) => request(`a0000${i}`, `angle${i}`));
    expect(ask(tenOpen, [], 'feet')).toEqual({ ok: false, error: 'listing-full' });
    const nineOpen = tenOpen.map((r, i) => (i === 0 ? { ...r, status: 'closed' } : r));
    expect(ask(nineOpen, [], 'feet').ok).toBe(true);
  });

  it("keeps a buyer's own list tidy", () => {
    const privateData = {
      myPhotoRequests: [
        { listingId: 'L', requestId: 'a1', angle: 'feet', createdAt: hoursAgo(1) },
        { listingId: 'L', requestId: 'a2', angle: 'feet', createdAt: hoursAgo(24 * 40) },
        { listingId: 'L' },
      ],
    };
    const mine = myPhotoRequestsOf(privateData);
    expect(mine).toHaveLength(2);
    // Over 30 days old: left out when the list is saved again
    expect(ask([], mine, 'back').mine.map(r => r.requestId)).toEqual(['a1', 'new000']);
  });
});

const {
  checkReceiptInput,
  receiptMonthOf,
  receiptStatusOf,
  receiptShownOf,
} = require('./capeswapProofCore');

describe('Receipt on File (7)', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z');

  it('checks the store and the month bought', () => {
    expect(
      checkReceiptInput({ store: '  Sideshow   Collectibles ', month: '3', year: '2021' }, { now })
    ).toEqual({ ok: true, store: 'Sideshow Collectibles', month: '2021-03' });
    expect(checkReceiptInput({ store: 'S', month: 12, year: 2026 }, { now }).ok).toBe(true);
    expect(checkReceiptInput({ store: 'S', month: 1, year: 2027 }, { now }).error).toBe('future');
    expect(checkReceiptInput({ store: '', month: 1, year: 2020 }, { now }).error).toBe('store');
    expect(checkReceiptInput({ store: 'x'.repeat(61), month: 1, year: 2020 }, { now }).error).toBe(
      'store'
    );
    expect(checkReceiptInput({ store: 'S', month: '', year: 2020 }, { now }).error).toBe('month');
    expect(checkReceiptInput({ store: 'S', month: 2, year: '20' }, { now }).error).toBe('month');
  });

  it('shows the store and month only after approval', () => {
    expect(receiptMonthOf('2021-03')).toEqual({ year: 2021, month: 3 });
    expect(receiptMonthOf('2021-13')).toBeNull();
    const approved = { receipt: { status: 'approved', store: 'Sideshow', month: '2021-03' } };
    expect(receiptStatusOf(approved)).toBe('approved');
    expect(receiptShownOf(approved)).toEqual({ store: 'Sideshow', year: 2021, month: 3 });
    expect(
      receiptShownOf({ receipt: { status: 'pending', store: 'Sideshow', month: '2021-03' } })
    ).toBeNull();
    expect(receiptShownOf({ receipt: { status: 'approved' } })).toBeNull();
    expect(receiptStatusOf({})).toBeNull();
  });
});

const {
  fingerprintSpotsOf,
  isFingerprintKey,
  isFingerprintRequired,
  isReturnPhotoKey,
  returnLabelDueBy,
  returnStateOf,
} = require('./capeswapProofCore');

describe('Return Fingerprint (16)', () => {
  const fp = c => `fingerprint/${c.repeat(32)}.jpg`;
  const rp = c => `return-photo/${c.repeat(32)}.png`;

  it('knows its private photo names', () => {
    expect(isFingerprintKey(fp('a'))).toBe(true);
    expect(isFingerprintKey(rp('a'))).toBe(false);
    expect(isFingerprintKey('fingerprint/../receipt.jpg')).toBe(false);
    expect(isReturnPhotoKey(rp('b'))).toBe(true);
    expect(isReturnPhotoKey(`receipt/${'b'.repeat(32)}.jpg`)).toBe(false);
    expect(isReturnPhotoKey(null)).toBe(false);
  });

  it('reads the 2 spots only when both have a name and a photo', () => {
    const both = [
      { name: ' Base number ', photoKey: fp('a') },
      { name: 'Left boot scuff', photoKey: fp('b') },
    ];
    expect(fingerprintSpotsOf({ fingerprint: both })).toEqual([
      { name: 'Base number', photoKey: fp('a') },
      { name: 'Left boot scuff', photoKey: fp('b') },
    ]);
    expect(fingerprintSpotsOf({ fingerprint: [both[0]] })).toEqual([]);
    expect(fingerprintSpotsOf({ fingerprint: [both[0], { name: '', photoKey: fp('b') }] })).toEqual(
      []
    );
    expect(
      fingerprintSpotsOf({ fingerprint: [both[0], { name: 'x', photoKey: rp('b') }] })
    ).toEqual([]);
    expect(fingerprintSpotsOf(undefined)).toEqual([]);
  });

  it('is required from $100', () => {
    expect(isFingerprintRequired({ amount: 10000 })).toBe(true);
    expect(isFingerprintRequired({ amount: 9999 })).toBe(false);
    expect(isFingerprintRequired({ amount: 5000 }, 5000)).toBe(true);
    expect(isFingerprintRequired(null)).toBe(false);
    expect(isFingerprintRequired({ amount: '20000' })).toBe(false);
  });

  it('reads where a return stands, and drops what is not its own', () => {
    expect(returnStateOf({})).toBeNull();
    expect(returnStateOf({ returnFingerprint: { status: 'refunded' } })).toBeNull();
    expect(returnStateOf({ returnFingerprint: 'label-due' })).toBeNull();
    const state = returnStateOf({
      returnFingerprint: {
        status: 'label-due',
        spots: ['Base', 3, 'Boot'],
        buyerPhotos: [{ photoKey: rp('c') }, { photoKey: fp('d') }],
        labelDueBy: '2026-12-09T12:00:00.000Z',
        photosAt: '2026-12-08T12:00:00.000Z',
      },
    });
    expect(state).toEqual({
      status: 'label-due',
      spots: ['Base', 'Boot'],
      buyerPhotos: [{ photoKey: rp('c') }],
      labelDueBy: '2026-12-09T12:00:00.000Z',
      photosAt: '2026-12-08T12:00:00.000Z',
    });
    expect(returnStateOf({ returnFingerprint: { status: 'declined' } })).toEqual({
      status: 'declined',
      spots: [],
      buyerPhotos: [],
      labelDueBy: null,
    });
  });

  it('gives the seller 1 day for the label', () => {
    const now = Date.UTC(2026, 11, 8, 12);
    expect(returnLabelDueBy(now)).toBe('2026-12-09T12:00:00.000Z');
    expect(returnLabelDueBy(now, 2)).toBe('2026-12-10T12:00:00.000Z');
  });
});
