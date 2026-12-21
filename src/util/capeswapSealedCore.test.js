const sealedCore = require('./capeswapSealedCore');
const claimsCore = require('./capeswapClaimsCore');

const T = name => `transition/${name}`;
const order = (steps, metadata = {}) => ({
  attributes: { transitions: steps.map(s => ({ transition: T(s) })), metadata },
});

describe('isFactorySealed (Fix 1)', () => {
  it('is sealed when the box is sealed', () => {
    expect(sealedCore.isFactorySealed({ box: 'sealed' })).toBe(true);
  });
  it('is sealed when the condition is new and sealed and no box answer was given', () => {
    expect(sealedCore.isFactorySealed({ condition: 'new-sealed' })).toBe(true);
  });
  it('is never sealed with an opened box or no box', () => {
    expect(sealedCore.isFactorySealed({ box: 'opened', condition: 'new-sealed' })).toBe(false);
    expect(sealedCore.isFactorySealed({ box: 'no-box', condition: 'new-sealed' })).toBe(false);
  });
  it('is not sealed without answers', () => {
    expect(sealedCore.isFactorySealed(null)).toBe(false);
    expect(sealedCore.isFactorySealed({ condition: 'used' })).toBe(false);
  });
});

describe('videoLinkOf', () => {
  it('keeps links from the allowed sites, as https', () => {
    expect(sealedCore.videoLinkOf('https://youtu.be/abc123')).toBe('https://youtu.be/abc123');
    expect(sealedCore.videoLinkOf('www.youtube.com/watch?v=abc')).toBe(
      'https://www.youtube.com/watch?v=abc'
    );
    expect(sealedCore.videoLinkOf('http://drive.google.com/file/d/x/view')).toBe(
      'https://drive.google.com/file/d/x/view'
    );
    expect(sealedCore.videoLinkOf('https://www.icloud.com/photos/#0abc')).toMatch(/^https:/);
  });
  it('refuses other sites, spaces, passwords and empty text', () => {
    expect(sealedCore.videoLinkOf('https://example.com/video.mp4')).toBeNull();
    expect(sealedCore.videoLinkOf('https://youtube.com.evil.com/x')).toBeNull();
    expect(sealedCore.videoLinkOf('https://user:pw@youtube.com/x')).toBeNull();
    expect(sealedCore.videoLinkOf('youtube .com')).toBeNull();
    expect(sealedCore.videoLinkOf('')).toBeNull();
    expect(sealedCore.videoLinkOf(null)).toBeNull();
    expect(sealedCore.videoLinkOf('javascript:alert(1)')).toBeNull();
  });
});

describe('claimRefusalOf (Fix 1)', () => {
  const video = 'https://youtu.be/abc';
  it('refuses a sealed claim without a video', () => {
    ['missing-parts', 'damaged', 'wrong-item', 'fake', 'not-as-described', 'other'].forEach(r =>
      expect(
        sealedCore.claimRefusalOf({ sealed: true, reasonType: r, videoUrl: '' })
      ).toBe('video-needed')
    );
  });
  it('files a sealed claim with a video', () => {
    expect(
      sealedCore.claimRefusalOf({ sealed: true, reasonType: 'missing-parts', videoUrl: video })
    ).toBeNull();
  });
  it('files a claim on an item that is not sealed without a video', () => {
    expect(sealedCore.claimRefusalOf({ sealed: false, reasonType: 'damaged' })).toBeNull();
  });
  it('goes by tracking for "never arrived", video or not', () => {
    expect(
      sealedCore.claimRefusalOf({ sealed: true, reasonType: 'not-arrived', trackingDelivered: true })
    ).toBe('tracking-delivered');
    expect(
      sealedCore.claimRefusalOf({ sealed: true, reasonType: 'not-arrived', trackingDelivered: false })
    ).toBeNull();
  });
});

describe('boxPhotosStateOf (Fix 2)', () => {
  const all = ['front', 'back', 'left', 'right', 'top', 'bottom', 'seal', 'barcode'];
  const saved = slots => ({
    photos: slots.reduce((o, s) => ({ ...o, [s]: { photoKey: `k/${s}` } }), {}),
  });
  it('needs six sides, the seal and the barcode', () => {
    const state = sealedCore.boxPhotosStateOf(saved(all.slice(0, 6)));
    expect(state.done).toBe(false);
    expect(state.missing).toEqual(['seal', 'barcode']);
  });
  it('is done with all eight when the item has no edition number', () => {
    expect(sealedCore.boxPhotosStateOf(saved(all)).done).toBe(true);
  });
  it('needs the edition photo when the listing has an edition number', () => {
    const state = sealedCore.boxPhotosStateOf(saved(all), { hasEdition: true });
    expect(state.missing).toEqual(['edition']);
  });
  it('reads the tamper sticker number', () => {
    expect(sealedCore.boxPhotosStateOf({ sticker: ' AB-123 ' }).sticker).toBe('AB-123');
    expect(sealedCore.stickerOf('AB 123')).toBe('AB 123');
    expect(sealedCore.stickerOf('<script>')).toBeNull();
    expect(sealedCore.stickerOf('')).toBe('');
  });
});

describe('buyerRecordOf and trusted buyers (Fix 4, Fix 5)', () => {
  const done = order(['request-payment', 'confirm-payment', 'mark-delivered', 'mark-received']);
  const won = order(['request-payment', 'confirm-payment', 'mark-delivered', 'dispute', 'operator-approve-return', 'add-return-label', 'mark-return-shipped', 'mark-return-received', 'refund-after-return-check']);
  const lost = order(['request-payment', 'confirm-payment', 'mark-delivered', 'dispute', 'mark-received-from-disputed']);
  const swapped = order(['request-payment', 'confirm-payment', 'mark-delivered', 'dispute', 'operator-approve-return', 'add-return-label', 'mark-return-shipped', 'mark-return-received', 'decline-return', 'operator-deny-after-return']);
  const notShipped = order(['request-payment', 'confirm-payment', 'mark-delivered', 'dispute', 'operator-approve-return', 'add-return-label', 'expire-return-shipping']);
  const refusedAtDoor = order(['request-payment', 'confirm-payment', 'mark-delivered', 'mark-received'], {
    capeswapClaim: { refused: [{ reason: 'video-needed' }] },
  });

  it('counts completed purchases, claims filed and claims lost', () => {
    const record = sealedCore.buyerRecordOf([done, done, won, lost, swapped, notShipped, refusedAtDoor], [5, 4]);
    expect(record.completedPurchases).toBe(3);
    expect(record.claimsFiled).toBe(4);
    expect(record.claimsLost).toBe(3);
    expect(record.rating).toEqual({ average: 4.5, count: 2 });
  });
  it('counts a claim marked lost on the order', () => {
    const marked = order(['request-payment'], { capeswapClaim: { outcome: 'lost' } });
    expect(sealedCore.buyerRecordOf([marked]).claimsLost).toBe(1);
  });
  it('is trusted with 3 completed purchases and no lost claims', () => {
    expect(sealedCore.isTrustedRecord(sealedCore.buyerRecordOf([done, done, done]))).toBe(true);
    expect(sealedCore.isTrustedRecord(sealedCore.buyerRecordOf([done, done]))).toBe(false);
    expect(sealedCore.isTrustedRecord(sealedCore.buyerRecordOf([done, done, done, lost]))).toBe(false);
    expect(sealedCore.trustedGapOf(sealedCore.buyerRecordOf([done]))).toEqual({
      purchasesNeeded: 2,
      hasLostClaim: false,
    });
  });
  it('applies only from $500, in US dollars, when the seller turned it on', () => {
    const on = { capeswapTrustedOnly: true };
    expect(sealedCore.trustedOnlyApplies({ publicData: on, price: { amount: 50000, currency: 'USD' } })).toBe(true);
    expect(sealedCore.trustedOnlyApplies({ publicData: on, price: { amount: 49999, currency: 'USD' } })).toBe(false);
    expect(sealedCore.trustedOnlyApplies({ publicData: {}, price: { amount: 90000, currency: 'USD' } })).toBe(false);
    expect(sealedCore.trustedOnlyApplies({ publicData: on, price: { amount: 90000, currency: 'EUR' } })).toBe(false);
  });
});

describe('claimsCore', () => {
  it('knows the claim state after each step', () => {
    expect(claimsCore.claimStateAfter(T('dispute'))).toBe('disputed');
    expect(claimsCore.claimStateAfter(T('operator-approve-return'))).toBe('return-label-due');
    expect(claimsCore.claimStateAfter(T('mark-return-shipped'))).toBe('return-shipped');
    expect(claimsCore.claimStateAfter(T('mark-received'))).toBeNull();
  });
  it('knows a claims order by its process version', () => {
    const attrs = v => ({ processName: 'default-purchase', processVersion: v });
    expect(claimsCore.isClaimsOrder(attrs(8), 8)).toBe(true);
    expect(claimsCore.isClaimsOrder(attrs(7), 8)).toBe(false);
    expect(claimsCore.isClaimsOrder(attrs(9), null)).toBe(false);
    expect(claimsCore.isClaimsOrder({ processName: 'default-inquiry', processVersion: 9 }, 8)).toBe(false);
    expect(claimsCore.fromVersionOf(' 8 ')).toBe(8);
    expect(claimsCore.fromVersionOf('x')).toBeNull();
    expect(claimsCore.fromVersionOf('0')).toBeNull();
  });
  it('starts new purchase orders on the claims alias only while on', () => {
    expect(claimsCore.startAliasFor('default-purchase/release-1', { on: true })).toBe(
      'default-purchase/claims-1'
    );
    expect(claimsCore.startAliasFor('default-purchase/release-1', { on: false })).toBe(
      'default-purchase/release-1'
    );
    expect(claimsCore.startAliasFor('default-inquiry/release-1', { on: true })).toBe(
      'default-inquiry/release-1'
    );
  });
  it('lets money move only on refund and payout steps', () => {
    claimsCore.REFUND_STEPS.forEach(n => expect(n).toMatch(/refund/));
    claimsCore.PAYOUT_STEPS.forEach(n => expect(claimsCore.REFUND_STEPS).not.toContain(n));
  });
});

describe('anti-swap round 2 (ANTI_SWAP_PLUS)', () => {
  const on = { capeswapTrustedOnly: true };
  const price = amount => ({ amount, currency: 'USD' });

  it('allows "trusted buyers only" from $150 while on, $500 while off', () => {
    expect(sealedCore.priceAllowsTrustedOnly(price(15000), { antiSwap: true })).toBe(true);
    expect(sealedCore.priceAllowsTrustedOnly(price(14999), { antiSwap: true })).toBe(false);
    expect(sealedCore.priceAllowsTrustedOnly(price(15000))).toBe(false);
    expect(
      sealedCore.trustedOnlyApplies({ publicData: on, price: price(20000) }, { antiSwap: true })
    ).toBe(true);
    expect(sealedCore.trustedOnlyApplies({ publicData: on, price: price(20000) })).toBe(false);
  });

  it('refuses a $150 claim without the video, as for a sealed item', () => {
    expect(
      sealedCore.claimRefusalOf({ sealed: false, videoRequired: true, reasonType: 'wrong-item' })
    ).toBe('video-needed');
    expect(
      sealedCore.claimRefusalOf({
        sealed: false,
        videoRequired: true,
        reasonType: 'wrong-item',
        videoUrl: 'https://youtu.be/abc',
      })
    ).toBeNull();
    expect(
      sealedCore.claimRefusalOf({ sealed: false, videoRequired: true, reasonType: 'not-arrived' })
    ).toBeNull();
  });
});
