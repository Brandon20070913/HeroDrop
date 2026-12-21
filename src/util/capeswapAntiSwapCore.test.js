/**
 * CapeSwap anti-swap round 2: the rules for open items of $150 or more and claim photo records.
 */
const core = require('./capeswapAntiSwapCore');

const txOf = cents => ({
  attributes: {
    lineItems: [
      { code: 'line-item/item', lineTotal: { amount: cents, currency: 'USD' } },
      { code: 'line-item/shipping-fee', lineTotal: { amount: 1500, currency: 'USD' } },
    ],
  },
});

describe('$150 or more', () => {
  it('counts the item price, not shipping', () => {
    expect(core.itemCentsOf(txOf(14000))).toBe(14000);
    expect(core.isAntiSwapValue(core.itemCentsOf(txOf(14000)))).toBe(false);
    expect(core.isAntiSwapValue(15000)).toBe(true);
    expect(core.isAntiSwapValue(NaN)).toBe(false);
  });

  it('asks for packing photos on an open item that ships, while the switch is on', () => {
    const base = { on: true, sealed: false, pickup: false, itemCents: 15000 };
    expect(core.needsPackingPhotos(base)).toBe(true);
    expect(core.needsPackingPhotos({ ...base, on: false })).toBe(false);
    expect(core.needsPackingPhotos({ ...base, sealed: true })).toBe(false);
    expect(core.needsPackingPhotos({ ...base, pickup: true })).toBe(false);
    expect(core.needsPackingPhotos({ ...base, itemCents: 14999 })).toBe(false);
  });

  it('needs the unboxing video for sealed items always, and $150 or more while on', () => {
    expect(core.claimNeedsVideoFor({ on: false, sealed: true, itemCents: 100 })).toBe(true);
    expect(core.claimNeedsVideoFor({ on: true, sealed: false, itemCents: 15000 })).toBe(true);
    expect(core.claimNeedsVideoFor({ on: false, sealed: false, itemCents: 90000 })).toBe(false);
    expect(core.claimNeedsVideoFor({ on: true, sealed: false, itemCents: 14999 })).toBe(false);
  });

  it('starts trusted-only listings at $150 while on, $500 while off', () => {
    expect(core.trustedMinCents(true)).toBe(15000);
    expect(core.trustedMinCents(false)).toBe(50000);
  });

  it('knows which packing photos are in, and the tag', () => {
    expect(core.packingPhotosStateOf(null)).toEqual({
      slots: [
        { slot: 'front', saved: false },
        { slot: 'back', saved: false },
        { slot: 'accessories', saved: false },
        { slot: 'packed', saved: false },
      ],
      missing: ['front', 'back', 'accessories', 'packed'],
      done: false,
      tag: null,
    });
    const all = ['front', 'back', 'accessories', 'packed'].reduce(
      (o, s) => ({ ...o, [s]: { photoKey: `k/${s}` } }),
      {}
    );
    expect(core.packingPhotosStateOf({ photos: all, tag: ' TT-9 ' })).toMatchObject({
      done: true,
      missing: [],
      tag: 'TT-9',
    });
  });
});

describe('original photo details', () => {
  const SHA = 'c'.repeat(64);

  it('keeps only clean, known fields, and never a place or a file name', () => {
    const got = core.originalDetailsOf(
      JSON.stringify({
        sha256: SHA,
        bytes: 2048,
        type: 'image/jpeg',
        kind: 'jpeg',
        lastModified: '2026-12-20T10:00:00.000Z',
        make: 'Apple',
        model: 'iPhone 15',
        software: '18.1',
        hasLocation: true,
        latitude: 40.7,
        name: 'IMG_1.JPG',
        details: ['exif', 'xmp', 'evil'],
        aiSource: 'yes',
      })
    );
    expect(got).toEqual({
      sha256: SHA,
      bytes: 2048,
      type: 'image/jpeg',
      kind: 'jpeg',
      lastModified: '2026-12-20T10:00:00.000Z',
      make: 'Apple',
      model: 'iPhone 15',
      software: '18.1',
      editedBy: null,
      takenText: null,
      savedText: null,
      hasLocation: true,
      aiSource: false,
      c2pa: false,
      details: ['exif', 'xmp'],
    });
  });

  it('refuses a report without a real fingerprint, too long, or not JSON', () => {
    expect(core.originalDetailsOf(JSON.stringify({ sha256: 'abc' }))).toBeNull();
    expect(core.originalDetailsOf('{')).toBeNull();
    expect(core.originalDetailsOf(`{"sha256":"${SHA}","x":"${'a'.repeat(2000)}"}`)).toBeNull();
    expect(core.originalDetailsOf(null)).toBeNull();
  });

  it('says a photo looks edited from an AI mark or an editing program only', () => {
    expect(core.looksEdited({ aiSource: true })).toBe(true);
    expect(core.looksEdited({ software: 'Adobe Photoshop Lightroom Classic 13.1' })).toBe(true);
    expect(core.looksEdited({ editedBy: 'Snapseed 2.0' })).toBe(true);
    // Some phones add content credentials to every photo
    expect(core.looksEdited({ c2pa: true, software: '18.1' })).toBe(false);
    expect(core.looksEdited({ software: 'Pixel Camera' })).toBe(false);
    expect(core.looksEdited(null)).toBe(false);
  });

  it('builds the stored record', () => {
    expect(
      core.photoRecordOf({
        reported: null,
        receivedSha256: SHA,
        receivedBytes: 10,
        storedSha256: 'd'.repeat(64),
        at: '2026-12-20T10:00:00.000Z',
      })
    ).toEqual({
      at: '2026-12-20T10:00:00.000Z',
      received: { sha256: SHA, bytes: 10 },
      storedSha256: 'd'.repeat(64),
    });
  });
});
