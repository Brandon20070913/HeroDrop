import { createIntl } from './reactIntl';
import en from '../translations/en.json';
import { openGraphMetaProps } from './seo';
import {
  SHARE_IMAGE_PATH,
  formatBuyingOpensWithYear,
  homeSharing,
  shareImageURL,
  shareImages,
} from './capeswapSharePreview';

const intl = createIntl({ locale: 'en', messages: en });
const ROOT = 'https://www.capeswap.com';

describe('CapeSwap link preview', () => {
  it('serves the picture from the site address', () => {
    expect(SHARE_IMAGE_PATH).toEqual('/static/capeswap-share-image.png');
    expect(shareImageURL(ROOT)).toEqual('https://www.capeswap.com/static/capeswap-share-image.png');
    expect(shareImageURL(`${ROOT}/`)).toEqual(
      'https://www.capeswap.com/static/capeswap-share-image.png'
    );
  });

  it('describes the picture as 1200 x 630 with its alt text', () => {
    expect(shareImages(ROOT, intl)).toEqual([
      {
        name: 'capeswapShare',
        url: 'https://www.capeswap.com/static/capeswap-share-image.png',
        width: 1200,
        height: 630,
        alt: 'CapeSwap logo',
      },
    ]);
  });

  it('writes the day buying opens with its year', () => {
    expect(formatBuyingOpensWithYear(intl, '2027-01-20')).toEqual('January 20, 2027');
    // a missing or impossible day falls back to the default day
    expect(formatBuyingOpensWithYear(intl, null)).toEqual('January 20, 2027');
    expect(formatBuyingOpensWithYear(intl, '2027-02-31')).toEqual('January 20, 2027');
  });

  it('shows the sellers texts while buying is closed (sellers_only)', () => {
    const sharing = homeSharing(intl, ROOT, { buyingClosed: true, buyingOpens: '2027-01-20' });
    expect(sharing.title).toEqual('CapeSwap is now open for sellers!');
    expect(sharing.description).toEqual(
      'List your superhero collectibles for free. Buyers arrive January 20, 2027.'
    );
    expect(sharing.images1200[0].url).toEqual(
      'https://www.capeswap.com/static/capeswap-share-image.png'
    );
    expect(sharing.images600).toEqual(sharing.images1200);
  });

  it('shows the open texts with LAUNCH_MODE=open', () => {
    const sharing = homeSharing(intl, ROOT, { buyingClosed: false, buyingOpens: '2027-01-20' });
    expect(sharing.title).toEqual('CapeSwap is open! Suit up your shelf.');
    expect(sharing.description).toEqual('The marketplace for superhero collectibles.');
  });

  it('adds og:image:alt only for a picture with alt text', () => {
    const base = {
      openGraphType: 'website',
      socialSharingTitle: 'Title',
      socialSharingDescription: 'Description',
      url: ROOT,
      locale: 'en',
    };
    const withAlt = openGraphMetaProps({ ...base, facebookImages: shareImages(ROOT, intl) });
    expect(withAlt).toContainEqual({ property: 'og:image:alt', content: 'CapeSwap logo' });
    expect(withAlt).toContainEqual({ property: 'og:image:width', content: 1200 });
    expect(withAlt).toContainEqual({ property: 'og:image:height', content: 630 });

    const listingPhoto = [{ name: 'facebook', url: 'https://img/x.jpg', width: 1200, height: 630 }];
    const withoutAlt = openGraphMetaProps({ ...base, facebookImages: listingPhoto });
    expect(withoutAlt.some(tag => tag.property === 'og:image:alt')).toBe(false);
  });
});
