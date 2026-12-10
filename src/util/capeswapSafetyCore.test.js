import configFeatures22 from '../config/configFeatures22';
import {
  approvedLinksOf,
  isFarBelowRetail,
  isNewSeller,
  limitProblem,
  linksOf,
  parseLink,
} from './capeswapSafetyCore';

describe('Verified collector links: reading what a seller typed', () => {
  it.each([
    [
      'instagram',
      'https://www.instagram.com/Sam.Collects/',
      'sam.collects',
      'https://www.instagram.com/sam.collects/',
    ],
    [
      'instagram',
      'instagram.com/sam_collects?igshid=abc',
      'sam_collects',
      'https://www.instagram.com/sam_collects/',
    ],
    ['instagram', '@samcollects', 'samcollects', 'https://www.instagram.com/samcollects/'],
    ['instagram', 'samcollects', 'samcollects', 'https://www.instagram.com/samcollects/'],
    [
      'reddit',
      'https://www.reddit.com/user/Sam_Collects/',
      'Sam_Collects',
      'https://www.reddit.com/user/Sam_Collects',
    ],
    [
      'reddit',
      'old.reddit.com/u/Sam-Collects',
      'Sam-Collects',
      'https://www.reddit.com/user/Sam-Collects',
    ],
    ['reddit', 'u/Sam_Collects', 'Sam_Collects', 'https://www.reddit.com/user/Sam_Collects'],
    ['discord', 'sam.collects', 'sam.collects', null],
    ['discord', '@SamCollects', 'samcollects', null],
    [
      'discord',
      'https://discord.com/users/123456789012345678',
      '123456789012345678',
      'https://discord.com/users/123456789012345678',
    ],
    [
      'whatnot',
      'https://www.whatnot.com/user/samcollects',
      'samcollects',
      'https://www.whatnot.com/user/samcollects',
    ],
    ['whatnot', 'samcollects', 'samcollects', 'https://www.whatnot.com/user/samcollects'],
  ])('%s: %s', (platform, input, handle, url) => {
    expect(parseLink(platform, input)).toEqual({ handle, url });
  });

  it.each([
    ['instagram', ''],
    ['instagram', 'https://evil.example/instagram.com/sam'],
    ['instagram', 'facebook.com/sam'],
    ['instagram', 'sam collects'],
    ['instagram', 'sam<script>'],
    ['instagram', 'javascript:alert(1)'],
    ['instagram', 'instagram.com/sam/extra'],
    ['reddit', 'ab'],
    ['reddit', 'reddit.com/r/funkopop'],
    ['discord', 'discord.gg/abcdef'],
    ['whatnot', 'whatnot.com/live/abc'],
    ['myspace', 'sam'],
    ['instagram', `${'a'.repeat(31)}`],
  ])('refuses %s: %s', (platform, input) => {
    expect(parseLink(platform, input)).toBe(null);
  });
});

describe('Verified collector links: what a profile may show', () => {
  const metadata = {
    capeswapLinks: {
      instagram: { handle: 'samcollects', status: 'approved', url: 'https://evil.example/' },
      reddit: { handle: 'Sam_Collects', status: 'pending' },
      discord: { handle: 'sam.collects', status: 'approved' },
      whatnot: { handle: 'sam', status: 'rejected' },
      myspace: { handle: 'sam', status: 'approved' },
    },
  };

  it('shows approved links only, with the address built again from the name', () => {
    expect(approvedLinksOf(metadata)).toEqual([
      {
        platform: 'instagram',
        handle: 'samcollects',
        url: 'https://www.instagram.com/samcollects/',
      },
      { platform: 'discord', handle: 'sam.collects', url: null },
    ]);
  });

  it('reads nothing from missing or broken data', () => {
    expect(linksOf(null)).toEqual({});
    expect(linksOf({ capeswapLinks: 'nope' })).toEqual({});
    expect(approvedLinksOf({ capeswapLinks: { instagram: { status: 'approved' } } })).toEqual([]);
  });
});

describe('New seller limits', () => {
  it('counts a seller as new until 3 completed sales, unless they are a founding seller', () => {
    expect(isNewSeller({}, configFeatures22)).toBe(true);
    expect(isNewSeller(null, configFeatures22)).toBe(true);
    expect(isNewSeller({ successfulSales: 2 }, configFeatures22)).toBe(true);
    expect(isNewSeller({ successfulSales: 3 }, configFeatures22)).toBe(false);
    expect(isNewSeller({ successfulSales: 'lots' }, configFeatures22)).toBe(true);
    expect(isNewSeller({ successfulSales: 0, foundingSeller: true }, configFeatures22)).toBe(false);
    expect(isNewSeller({ foundingSeller: 'yes' }, configFeatures22)).toBe(true);
  });

  it('names the limit a listing breaks', () => {
    expect(limitProblem({ priceCents: 50000, openListings: 10 }, configFeatures22)).toBe(null);
    expect(limitProblem({ priceCents: 50001, openListings: 1 }, configFeatures22)).toBe('price');
    expect(limitProblem({ priceCents: 2000, openListings: 11 }, configFeatures22)).toBe('count');
    expect(limitProblem({ priceCents: null, openListings: null }, configFeatures22)).toBe(null);
  });
});

describe('Too-good-to-be-true check', () => {
  it('is far below retail under 40 percent of it', () => {
    expect(isFarBelowRetail(15999, 40000, 40)).toBe(true);
    expect(isFarBelowRetail(16000, 40000, 40)).toBe(false);
    expect(isFarBelowRetail(4500, 40000, 40)).toBe(true);
    expect(isFarBelowRetail(40000, 40000, 40)).toBe(false);
  });

  it('says nothing without both prices', () => {
    expect(isFarBelowRetail(4500, null, 40)).toBe(false);
    expect(isFarBelowRetail(null, 40000, 40)).toBe(false);
    expect(isFarBelowRetail(4500, 0, 40)).toBe(false);
    expect(isFarBelowRetail(4500, 40000, 0)).toBe(false);
  });
});
