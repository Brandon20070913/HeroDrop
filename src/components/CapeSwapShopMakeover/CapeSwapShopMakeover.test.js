import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser, createListing, createUser } from '../../util/testData';
import messages from '../../translations/en.json';
import { HOLDER_KEY, isHolderListing, isOwnPhotoUrl } from '../../util/capeswapPhotoHolder';
import {
  cleanNotice,
  cleanPinned,
  noticeHasContact,
  removeShopBanner,
  saveShopLook,
  saveShopBanner,
  shopLookOf,
  withPinnedFirst,
} from '../../util/capeswapShopMakeover';

import ShopBanner from './ShopBanner';
import ShopNotice from './ShopNotice';
import ShopMakeoverSettings from './ShopMakeoverSettings';

const { screen, userEvent, waitFor, within, fireEvent } = testingLibrary;

const ID = n => `00000000-0000-4000-8000-00000000000${n}`;
const PHOTO = 'https://sharetribe.imgix.net/market/photo?w=1600&h=400';
const SMALL = 'https://sharetribe.imgix.net/market/photo?w=800&h=200';
const SOCIAL = 'https://sharetribe.imgix.net/market/photo?w=1200&h=630';
const banner = { url: PHOTO, small: SMALL, social: SOCIAL, holderId: ID(9) };

const seller = shop => {
  const user = createUser('seller-1');
  user.attributes.profile.publicData = shop ? { capeswapShopLook: shop } : {};
  return user;
};
const me = shop => {
  const user = createCurrentUser('seller-1');
  user.attributes.profile.publicData = shop ? { capeswapShopLook: shop } : {};
  return user;
};
const signedIn = shop => ({ user: { currentUser: me(shop) } });
const off = { capeswapFeatures22: { switches: { shopMakeover: false } } };
const own = [
  { id: ID(1), title: 'Iron Man statue' },
  { id: ID(2), title: 'Batman comic' },
  { id: ID(3), title: 'Spider-Man figure' },
  { id: ID(4), title: 'Thor hammer' },
  { id: ID(5), title: 'Hulk bust' },
];

describe('Shop makeover (22 features, 16): the rules', () => {
  it('keeps a notice to one line of at most 80 characters', () => {
    expect(cleanNotice('  New drops\n every   Friday ')).toBe('New drops every Friday');
    expect(cleanNotice('x'.repeat(200))).toHaveLength(80);
    expect(cleanNotice(null)).toBe('');
  });

  it('spots a notice that sends buyers off CapeSwap', () => {
    expect(noticeHasContact('New drops every Friday')).toBe(false);
    expect(noticeHasContact('Free shipping on orders over $50')).toBe(false);
    expect(noticeHasContact('Text me at 555 123 4567')).toBe(true);
    expect(noticeHasContact('DM me on Instagram @capes')).toBe(true);
    expect(noticeHasContact('Pay with Venmo and save')).toBe(true);
  });

  it('keeps at most 4 pinned listings, real IDs, each once', () => {
    expect(cleanPinned([ID(1), ID(1), 'nope', 7, ID(2), ID(3), ID(4), ID(5)])).toEqual([
      ID(1),
      ID(2),
      ID(3),
      ID(4),
    ]);
    expect(cleanPinned('x')).toEqual([]);
  });

  it('shows only a Sharetribe photo as the banner, and no notice that breaks the rule', () => {
    expect(isOwnPhotoUrl(PHOTO)).toBe(true);
    expect(isOwnPhotoUrl('https://elsewhere.example/photo.jpg')).toBe(false);
    expect(shopLookOf(seller({ notice: 'Hello', pinned: [ID(1)], banner }))).toEqual({
      notice: 'Hello',
      pinned: [ID(1)],
      banner,
    });
    expect(
      shopLookOf(
        seller({
          notice: 'call 555 123 4567',
          banner: { url: 'https://elsewhere.example/a.jpg' },
        })
      )
    ).toEqual({ notice: '', pinned: [], banner: null });
    expect(shopLookOf(seller(null))).toEqual({ notice: '', pinned: [], banner: null });
  });

  it('puts the pinned listings first, in the order they were pinned', () => {
    const listings = [1, 2, 3, 4].map(n => createListing(ID(n)));
    const sorted = withPinnedFirst(listings, [ID(3), ID(8), ID(1)]);
    expect(sorted.listings.map(l => l.id.uuid)).toEqual([ID(3), ID(1), ID(2), ID(4)]);
    // A pinned listing that is not in the shop any more (sold, or someone else's) is skipped
    expect(sorted.pinnedIds).toEqual([ID(3), ID(1)]);
    expect(withPinnedFirst(listings, []).listings).toBe(listings);
  });

  it('knows a photo holder from a listing for sale', () => {
    const holder = createListing(ID(9), { publicData: { [HOLDER_KEY]: 'shop-banner' } });
    expect(isHolderListing(holder)).toBe(true);
    expect(isHolderListing(createListing(ID(1)))).toBe(false);
  });
});

describe('Shop makeover: saving', () => {
  const world = shop => {
    const calls = [];
    const holder = {
      data: {
        data: {
          id: { uuid: ID(9) },
          type: 'ownListing',
          attributes: {},
          relationships: { images: { data: [{ id: { uuid: 'img-1' }, type: 'image' }] } },
        },
        included: [
          {
            id: { uuid: 'img-1' },
            type: 'image',
            attributes: {
              variants: {
                'shop-banner': { url: PHOTO },
                'shop-banner-small': { url: SMALL },
                'shop-social': { url: SOCIAL },
              },
            },
          },
        ],
      },
    };
    const sdk = {
      images: {
        upload: body => {
          calls.push(['upload', body.image]);
          return Promise.resolve({ data: { data: { id: { uuid: 'img-1' } } } });
        },
      },
      ownListings: {
        createDraft: (body, query) => {
          calls.push(['createDraft', body, query]);
          return Promise.resolve(holder);
        },
        update: body => {
          calls.push(['update', body]);
          return Promise.resolve(holder);
        },
        discardDraft: body => {
          calls.push(['discardDraft', body]);
          return Promise.resolve({});
        },
      },
      currentUser: {
        updateProfile: body => {
          calls.push(['updateProfile', body]);
          return Promise.resolve({});
        },
      },
    };
    const dispatch = jest.fn(() => Promise.resolve());
    const getState = () => ({ user: { currentUser: me(shop) } });
    return { calls, sdk, dispatch, getState, named: name => calls.filter(c => c[0] === name) };
  };

  it('saves the notice and the pins next to the banner that is there', async () => {
    const w = world({ banner, notice: 'Old' });
    const answer = await saveShopLook({
      notice: ' New drops  every Friday ',
      pinned: [ID(1), ID(1)],
    })(w.dispatch, w.getState, w.sdk);
    expect(answer).toEqual({ ok: true });
    expect(w.named('updateProfile')[0][1]).toEqual({
      publicData: {
        capeswapShopLook: { banner, notice: 'New drops every Friday', pinned: [ID(1)] },
      },
    });
  });

  it('does not save a notice with a phone number', async () => {
    const w = world(null);
    const answer = await saveShopLook({ notice: 'Text 555 123 4567', pinned: [] })(
      w.dispatch,
      w.getState,
      w.sdk
    );
    expect(answer).toEqual({ ok: false, error: 'contact' });
    expect(w.calls).toEqual([]);
  });

  it('keeps a first banner in a new photo holder: a draft that is never published', async () => {
    const w = world({ notice: 'Hello' });
    const file = new window.File(['x'], 'banner.jpg', { type: 'image/jpeg' });
    expect(await saveShopBanner(file)(w.dispatch, w.getState, w.sdk)).toEqual({ ok: true });
    expect(w.named('upload')[0][1]).toBe(file);
    const [, draft, query] = w.named('createDraft')[0];
    expect(draft).toEqual({
      title: 'CapeSwap shop banner',
      images: [{ uuid: 'img-1' }],
      publicData: { capeswapHolder: 'shop-banner' },
    });
    expect(query['imageVariant.shop-banner']).toBe('w:1600;h:400;fit:crop');
    expect(query['imageVariant.shop-social']).toBe('w:1200;h:630;fit:crop');
    expect(w.named('updateProfile')[0][1]).toEqual({
      publicData: { capeswapShopLook: { notice: 'Hello', banner } },
    });
  });

  it('puts a new banner in the same holder, and removes a banner with its photo', async () => {
    const w = world({ banner });
    const file = new window.File(['x'], 'banner.png', { type: 'image/png' });
    await saveShopBanner(file)(w.dispatch, w.getState, w.sdk);
    expect(w.named('createDraft')).toHaveLength(0);
    expect(w.named('update')[0][1].id.uuid).toBe(ID(9));

    expect(await removeShopBanner()(w.dispatch, w.getState, w.sdk)).toEqual({ ok: true });
    expect(w.named('updateProfile')[1][1]).toEqual({
      publicData: { capeswapShopLook: { banner: null } },
    });
    expect(w.named('discardDraft')[0][1].id.uuid).toBe(ID(9));
  });

  it('says so when the photo could not be saved', async () => {
    const w = world(null);
    w.sdk.images.upload = () => Promise.reject(Object.assign(new Error('big'), { status: 413 }));
    const file = new window.File(['x'], 'banner.jpg', { type: 'image/jpeg' });
    expect(await saveShopBanner(file)(w.dispatch, w.getState, w.sdk)).toEqual({
      ok: false,
      error: 'too-large',
    });
  });
});

describe('Shop makeover: on the shop', () => {
  it('shows the banner with alt text, and the notice', () => {
    render(
      <>
        <ShopBanner user={seller({ banner, notice: 'New drops every Friday' })} />
        <ShopNotice user={seller({ banner, notice: 'New drops every Friday' })} />
      </>,
      { messages }
    );
    const image = screen.getByRole('img', { name: "seller-1 display name's shop banner" });
    expect(image).toHaveAttribute('src', PHOTO);
    expect(image.getAttribute('srcset')).toContain(SMALL);
    expect(screen.getByText('Shop notice')).toBeInTheDocument();
    expect(screen.getByText('New drops every Friday')).toBeInTheDocument();
  });

  it('hides a banner that does not load', () => {
    render(<ShopBanner user={seller({ banner })} />, { messages });
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows nothing without a banner or a notice, or while the feature is off', () => {
    const both = user => (
      <>
        <ShopBanner user={user} />
        <ShopNotice user={user} />
      </>
    );
    expect(render(both(seller(null)), { messages }).container).toBeEmptyDOMElement();
    expect(
      render(both(seller({ banner, notice: 'Hello' })), { messages, initialState: off }).container
    ).toBeEmptyDOMElement();
  });
});

describe('Shop makeover in profile settings', () => {
  const settings = (shop, listings = own) =>
    render(<ShopMakeoverSettings loadListings={() => Promise.resolve(listings)} />, {
      messages,
      initialState: signedIn(shop),
    });

  it('has the banner, the notice and the pinned listings', async () => {
    settings({ banner, notice: 'Hello', pinned: [ID(2)] });
    expect(screen.getByRole('heading', { name: 'Shop makeover' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Your shop banner' })).toHaveAttribute('src', SMALL);
    expect(screen.getByLabelText('Change banner')).toHaveAttribute('type', 'file');
    expect(screen.getByRole('button', { name: 'Remove banner' })).toBeInTheDocument();
    expect(screen.getByLabelText('Shop notice')).toHaveValue('Hello');
    expect(screen.getByText(/5 of 80 characters/)).toBeInTheDocument();
    const pins = screen.getByRole('group', { name: 'Pinned listings' });
    expect(await within(pins).findByLabelText('Batman comic')).toBeChecked();
    expect(within(pins).getByLabelText('Iron Man statue')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Save shop' })).toBeDisabled();
  });

  it('lets 4 listings be pinned and no more', async () => {
    const user = userEvent.setup();
    settings(null);
    const pins = screen.getByRole('group', { name: 'Pinned listings' });
    for (const title of ['Iron Man statue', 'Batman comic', 'Spider-Man figure', 'Thor hammer']) {
      await user.click(await within(pins).findByLabelText(title));
    }
    expect(within(pins).getByText(/4 of 4 picked/)).toBeInTheDocument();
    expect(within(pins).getByLabelText('Hulk bust')).toBeDisabled();
    expect(within(pins).getByLabelText('Thor hammer')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save shop' })).toBeEnabled();
  });

  it('stops a notice with contact details before it is saved', async () => {
    const user = userEvent.setup();
    settings(null);
    await user.type(screen.getByLabelText('Shop notice'), 'Text me at 555 123 4567');
    expect(screen.getByRole('alert')).toHaveTextContent(/Leave out phone numbers/);
    expect(screen.getByRole('button', { name: 'Save shop' })).toBeDisabled();
  });

  it('turns down a file that is not a JPG or PNG', async () => {
    settings(null);
    const file = new window.File(['x'], 'banner.gif', { type: 'image/gif' });
    fireEvent.change(screen.getByLabelText('Add a banner'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText('Pick a JPG or PNG photo.')).toBeInTheDocument());
  });

  it('says so when there is nothing to pin, and shows nothing signed out or switched off', async () => {
    settings(null, []);
    expect(await screen.findByText('You have no listings for sale yet.')).toBeInTheDocument();
    const load = () => Promise.resolve(own);
    expect(
      render(<ShopMakeoverSettings loadListings={load} />, { messages }).container
    ).toBeEmptyDOMElement();
    expect(
      render(<ShopMakeoverSettings loadListings={load} />, {
        messages,
        initialState: { ...signedIn(null), ...off },
      }).container
    ).toBeEmptyDOMElement();
  });
});
