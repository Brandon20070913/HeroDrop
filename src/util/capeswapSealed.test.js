import { claimResultOf, claimsRefusalOf, isClaimFormRefusal } from './capeswapSealed';

describe('capeswapSealed claim refusals', () => {
  it('reads the reason from the stored error', () => {
    expect(claimsRefusalOf({ statusText: 'capeswapClaims/video-needed' })).toEqual('video-needed');
    expect(claimsRefusalOf({ reason: 'tracking-delivered' })).toEqual('tracking-delivered');
    expect(claimsRefusalOf(null)).toEqual(null);
  });

  it('knows a refused claim from other failures', () => {
    expect(isClaimFormRefusal({ statusText: 'capeswapClaims/video-needed' })).toEqual(true);
    expect(isClaimFormRefusal({ statusText: 'capeswapClaims/tracking-delivered' })).toEqual(true);
    // The ship step's refusal stays under the seller's button
    expect(isClaimFormRefusal({ statusText: 'capeswapClaims/box-photos-needed' })).toEqual(false);
    expect(isClaimFormRefusal({ status: 500, statusText: 'Internal Server Error' })).toEqual(false);
    expect(isClaimFormRefusal(null)).toEqual(false);
  });
});

describe('capeswapSealed claim results', () => {
  const result = claim => claimResultOf({ capeswapClaim: claim });

  it('names the results the order page explains', () => {
    expect(result({ outcome: 'won', why: 'return-matches' })).toEqual('return-matches');
    expect(result({ outcome: 'won', why: 'timer' })).toEqual('timer');
    expect(result({ outcome: 'lost', why: 'return-not-shipped' })).toEqual('return-not-shipped');
    expect(result({ outcome: 'lost', why: 'deny-swap' })).toEqual('deny-swap');
  });

  it("treats any other decision as CapeSwap's", () => {
    expect(result({ outcome: 'won', why: 'refund-no-return' })).toEqual('refunded');
    expect(result({ outcome: 'lost', why: 'deny' })).toEqual('denied');
    // Orders decided before the reason was kept apart from the admin's note
    expect(result({ outcome: 'lost', why: 'other figure inside' })).toEqual('denied');
    expect(result({ outcome: 'won' })).toEqual('refunded');
  });

  it('shows nothing while the claim is open', () => {
    expect(result({ reason: 'damaged', at: '2026-12-20T07:21:07.555Z' })).toEqual(null);
    expect(claimResultOf({})).toEqual(null);
    expect(claimResultOf(null)).toEqual(null);
  });
});
