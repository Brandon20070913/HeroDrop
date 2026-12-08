import { createFakeDispatch } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';

import { clearMegaMenuPhotos, loadMegaMenuPhoto, peekMegaMenuPhoto } from './megaMenuPhoto';

const { UUID } = sdkTypes;

const comics = { id: 'comics', shopAllLink: '/s?pub_categoryLevel1=comics' };
const config = { listing: { listingTypes: [] }, layout: { listingImage: {} } };

// A search answer: listing a has no photo, listing b has one
const answer = {
  data: {
    data: [
      { id: new UUID('a'), type: 'listing', attributes: { title: 'No photo' } },
      {
        id: new UUID('b'),
        type: 'listing',
        attributes: { title: 'With photo' },
        relationships: { images: { data: [{ id: new UUID('img'), type: 'image' }] } },
      },
    ],
    included: [{ id: new UUID('img'), type: 'image', attributes: { variants: {} } }],
  },
};

describe('loadMegaMenuPhoto()', () => {
  beforeEach(() => clearMegaMenuPhotos());

  it('asks for the newest listings of the category once, and picks the first with a photo', async () => {
    const sdk = { listings: { query: jest.fn(() => Promise.resolve(answer)) } };
    const dispatch = createFakeDispatch(() => ({}), sdk);

    expect(peekMegaMenuPhoto('comics')).toEqual({ done: false, listing: null });
    const listing = await dispatch(loadMegaMenuPhoto({ menu: comics, config }));
    expect(listing.id.uuid).toEqual('b');

    const params = sdk.listings.query.mock.calls[0][0];
    expect(params).toMatchObject({ pub_categoryLevel1: 'comics', sort: 'createdAt' });

    // Opening the menu again asks for nothing, and the photo is there at once
    await dispatch(loadMegaMenuPhoto({ menu: comics, config }));
    expect(sdk.listings.query).toHaveBeenCalledTimes(1);
    expect(peekMegaMenuPhoto('comics').listing.id.uuid).toEqual('b');
  });

  it('gives null when the search fails, and tries again the next time', async () => {
    const sdk = { listings: { query: jest.fn(() => Promise.reject(new Error('offline'))) } };
    const dispatch = createFakeDispatch(() => ({}), sdk);

    expect(await dispatch(loadMegaMenuPhoto({ menu: comics, config }))).toBeNull();
    await dispatch(loadMegaMenuPhoto({ menu: comics, config }));
    expect(sdk.listings.query).toHaveBeenCalledTimes(2);
  });
});
