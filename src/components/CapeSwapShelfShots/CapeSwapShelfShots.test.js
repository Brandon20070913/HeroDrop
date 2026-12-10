import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createUser } from '../../util/testData';
import messages from '../../translations/en.json';
import { safetyFetch } from '../../util/capeswapFeatures22';
import {
  cleanShots,
  loadFreshShots,
  sendShelfShots,
  shotFileProblem,
  shotsOfSeller,
  shotsStateOf,
} from '../../util/capeswapShelfShots';
import SectionFreshOnShelves from '../../containers/PageBuilder/SectionBuilder/SectionFreshOnShelves';

import ShelfShotsPanel from './ShelfShotsPanel';
import ShopShelfShots from './ShopShelfShots';

jest.mock('../../util/capeswapFeatures22', () => ({
  ...jest.requireActual('../../util/capeswapFeatures22'),
  safetyFetch: jest.fn(),
}));

const { screen, userEvent, waitFor, within, fireEvent } = testingLibrary;

const ORDER = '00000000-0000-4000-8000-0000000000c3';
const SELLER = '00000000-0000-4000-8000-0000000000b2';
const off = { capeswapFeatures22: { switches: { shelfShots: false } } };
const done = [{ transition: 'transition/auto-complete' }];
const reviewed = [...done, { transition: 'transition/review-1-by-customer' }];
const shot = n => ({
  url: `https://sharetribe.imgix.net/m/shot-${n}`,
  tx: `order-${n}`,
  by: 'Bea',
  title: `Statue ${n}`,
  listing: `listing-${n}`,
  seller: SELLER,
});
const jpg = (name = 'shelf.jpg') => new window.File(['x'], name, { type: 'image/jpeg' });

beforeEach(() => {
  safetyFetch.mockReset();
  let n = 0;
  window.URL.createObjectURL = jest.fn(() => {
    n += 1;
    return `blob:preview-${n}`;
  });
  window.URL.revokeObjectURL = jest.fn();
});

describe('Shelf shot reviews (22 features, 22): the rules', () => {
  it('opens for the buyer once they have left their review', () => {
    expect(shotsStateOf({ transitions: done })).toBe('none');
    expect(shotsStateOf({ transitions: reviewed })).toBe('open');
    expect(
      shotsStateOf({ transitions: [...done, { transition: 'transition/review-2-by-customer' }] })
    ).toBe('open');
    const meta = status => ({ capeswapShelfShots: { status } });
    expect(shotsStateOf({ transitions: reviewed, metadata: meta('waiting') })).toBe('waiting');
    expect(shotsStateOf({ transitions: reviewed, metadata: meta('approved') })).toBe('approved');
    expect(shotsStateOf({ transitions: reviewed, metadata: meta('rejected') })).toBe('rejected');
  });

  it('shows only Sharetribe photos', () => {
    const user = createUser('seller');
    user.attributes.profile.metadata = {
      capeswapShelfShots: [shot(1), { url: 'https://elsewhere.example/a.jpg', tx: 'x' }, null],
    };
    expect(shotsOfSeller(user)).toEqual([
      {
        url: 'https://sharetribe.imgix.net/m/shot-1',
        by: 'Bea',
        title: 'Statue 1',
        listing: 'listing-1',
        seller: SELLER,
      },
    ]);
    expect(cleanShots('x')).toEqual([]);
  });

  it('takes JPG and PNG photos up to 20 MB', () => {
    expect(shotFileProblem(jpg())).toBeNull();
    expect(shotFileProblem(new window.File(['x'], 'a.gif', { type: 'image/gif' }))).toBe('type');
    const big = jpg();
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
    expect(shotFileProblem(big)).toBe('size');
  });

  it('keeps the photos in a holder that is never published, then tells the server', async () => {
    const calls = [];
    const sdk = {
      images: {
        upload: body => {
          calls.push(['upload', body.image.name]);
          return Promise.resolve({ data: { data: { id: { uuid: `img-${calls.length}` } } } });
        },
      },
      ownListings: {
        createDraft: body => {
          calls.push(['createDraft', body]);
          return Promise.resolve({ data: { data: { id: { uuid: 'holder-1' } } } });
        },
        discardDraft: body => {
          calls.push(['discardDraft', body.id.uuid]);
          return Promise.resolve({});
        },
      },
    };
    safetyFetch.mockResolvedValueOnce({ ok: true, count: 2 });
    const files = [jpg('one.jpg'), jpg('two.jpg'), jpg('three.jpg')];
    expect(await sendShelfShots(ORDER, files)(jest.fn(), () => ({}), sdk)).toEqual({
      ok: true,
      count: 2,
    });
    // 2 photos at most, in the order they were picked
    expect(calls.filter(c => c[0] === 'upload').map(c => c[1])).toEqual(['one.jpg', 'two.jpg']);
    expect(calls.find(c => c[0] === 'createDraft')[1]).toEqual({
      title: 'CapeSwap shelf shots',
      images: [{ uuid: 'img-1' }, { uuid: 'img-2' }],
      publicData: { capeswapHolder: 'shelf-shot', transactionId: ORDER },
    });
    expect(safetyFetch).toHaveBeenCalledWith('/api/capeswap/shelf-shots/submit', {
      transactionId: ORDER,
      holderId: 'holder-1',
    });

    // Not taken by the server: the photos are thrown away again
    safetyFetch.mockResolvedValueOnce({ ok: false, error: 'conflict', reason: 'already' });
    expect(await sendShelfShots(ORDER, [jpg()])(jest.fn(), () => ({}), sdk)).toEqual({
      ok: false,
      error: 'already',
    });
    expect(calls.filter(c => c[0] === 'discardDraft')).toEqual([['discardDraft', 'holder-1']]);
  });

  it('reads the home page row from the server', async () => {
    safetyFetch.mockResolvedValueOnce({ ok: true, shots: [shot(1), { url: 'javascript:x' }] });
    expect(await loadFreshShots()).toHaveLength(1);
    safetyFetch.mockResolvedValueOnce({ ok: false });
    expect(await loadFreshShots()).toEqual([]);
  });
});

describe('Shelf shot reviews: the buyer’s order page', () => {
  const panel = (props = {}) => (
    <ShelfShotsPanel
      transactionId={ORDER}
      transactionRole="customer"
      transitions={reviewed}
      metadata={{}}
      {...props}
    />
  );

  it('offers "Add shelf photos to your review" after the review, for 2 photos at most', async () => {
    const user = userEvent.setup();
    const send = jest.fn(() => Promise.resolve({ ok: true, count: 2 }));
    render(panel({ send }), { messages });
    expect(
      screen.getByRole('heading', { name: 'Add shelf photos to your review' })
    ).toBeInTheDocument();
    const input = screen.getByLabelText('Choose photos');
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png');
    const files = [jpg('one.jpg'), jpg('two.jpg'), jpg('three.jpg')];
    fireEvent.change(input, { target: { files } });
    expect(await screen.findByRole('img', { name: 'Photo 2 to send' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Photo 3 to send' })).toBeNull();
    // Full: no more can be added until one is removed
    expect(screen.getByLabelText('Add another')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove photo 2' }));
    expect(screen.getByLabelText('Add another')).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Send 1 photo' }));
    expect(send).toHaveBeenCalledWith(ORDER, [files[0]]);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your photos are waiting for approval.'
    );
  });

  it('says why photos could not be sent', async () => {
    const user = userEvent.setup();
    render(panel({ send: () => Promise.resolve({ ok: false, error: 'failed' }) }), { messages });
    fireEvent.change(screen.getByLabelText('Choose photos'), {
      target: { files: [new window.File(['x'], 'a.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Pick JPG or PNG photos.');
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [jpg()] } });
    await user.click(await screen.findByRole('button', { name: 'Send 1 photo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't send your photos/);
  });

  it('says where sent photos stand', () => {
    const meta = status => ({ capeswapShelfShots: { status } });
    const first = render(panel({ metadata: meta('waiting') }), { messages });
    expect(screen.getByRole('status')).toHaveTextContent('waiting for approval');
    first.unmount();
    const second = render(panel({ metadata: meta('approved') }), { messages });
    expect(screen.getByRole('status')).toHaveTextContent("on the seller's shop now");
    second.unmount();
    render(panel({ metadata: meta('rejected') }), { messages });
    expect(screen.getByText(/weren't approved/)).toBeInTheDocument();
    expect(screen.getByLabelText('Choose photos')).toBeEnabled();
  });

  it('shows nothing before the review, to the seller, or while the feature is off', () => {
    expect(render(panel({ transitions: done }), { messages }).container).toBeEmptyDOMElement();
    expect(
      render(panel({ transactionRole: 'provider' }), { messages }).container
    ).toBeEmptyDOMElement();
    expect(render(panel(), { messages, initialState: off }).container).toBeEmptyDOMElement();
  });
});

describe('Shelf shot reviews: on the seller’s shop', () => {
  const seller = shots => {
    const user = createUser('seller');
    user.attributes.profile.metadata = shots ? { capeswapShelfShots: shots } : {};
    return user;
  };

  it('shows the approved photos with alt text, the title and the buyer’s name', () => {
    render(<ShopShelfShots user={seller([shot(1), shot(2)])} />, { messages });
    expect(screen.getByRole('heading', { name: 'Shelf shots' })).toBeInTheDocument();
    const image = screen.getByRole('img', { name: "Bea's shelf photo of Statue 1" });
    expect(image).toHaveAttribute('src', 'https://sharetribe.imgix.net/m/shot-1');
    expect(screen.getAllByText('From Bea')).toHaveLength(2);
    // On the shop itself the tiles are not links
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows nothing without photos, or while the feature is off', () => {
    expect(
      render(<ShopShelfShots user={seller(null)} />, { messages }).container
    ).toBeEmptyDOMElement();
    expect(
      render(<ShopShelfShots user={seller([shot(1)])} />, { messages, initialState: off }).container
    ).toBeEmptyDOMElement();
  });
});

describe('Shelf shot reviews: "Fresh on shelves" on the home page', () => {
  const row = shots => (
    <SectionFreshOnShelves sectionId="fresh-on-shelves" load={() => Promise.resolve(shots)} />
  );

  it('stays hidden until there are 4 approved photos', async () => {
    const { container } = render(row([shot(1), shot(2), shot(3)]), { messages });
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('shows the photos, each a link to the seller’s shop', async () => {
    render(row([1, 2, 3, 4, 5].map(shot)), { messages });
    expect(await screen.findByRole('heading', { name: 'Fresh on shelves' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Fresh on shelves' });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(5);
    expect(links[0]).toHaveAttribute('href', `/u/${SELLER}`);
    expect(within(links[0]).getByRole('img')).toHaveAttribute(
      'alt',
      "Bea's shelf photo of Statue 1"
    );
  });

  it('shows nothing while the feature is off', async () => {
    const load = jest.fn(() => Promise.resolve([1, 2, 3, 4].map(shot)));
    const { container } = render(
      <SectionFreshOnShelves sectionId="fresh-on-shelves" load={load} />,
      { messages, initialState: off }
    );
    expect(container).toBeEmptyDOMElement();
    expect(load).not.toHaveBeenCalled();
  });
});
