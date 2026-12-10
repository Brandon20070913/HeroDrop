import React from 'react';
import '@testing-library/jest-dom';
import { HelmetProvider } from 'react-helmet-async';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';
import {
  SHARE_IMAGE_HEIGHT,
  SHARE_IMAGE_WIDTH,
  coverCrop,
  drawShareImage,
  shareFileName,
  sharePhotoUrlOf,
  sharePriceText,
  wrapText,
} from '../../util/capeswapShareKit';

import ShareKit from './ShareKit';
import SharePreviewTags from './SharePreviewTags';

const { Money } = sdkTypes;
const { screen, userEvent, waitFor } = testingLibrary;

// Every letter is 10 wide
const measure = text => text.length * 10;

const picture = () => ({
  blob: new window.Blob(['picture'], { type: 'image/jpeg' }),
  file: null,
  fileName: 'capeswap-iron-man.jpg',
});
const kit = (props = {}) => (
  <ShareKit
    title="Iron Man statue"
    price="$250"
    photoUrl="https://sharetribe.imgix.net/photo.jpg"
    url="https://capeswap.com/l/iron-man-statue/123"
    onManageDisableScrolling={() => {}}
    {...props}
  />
);

beforeEach(() => {
  window.URL.createObjectURL = jest.fn(() => 'blob:capeswap-picture');
  window.URL.revokeObjectURL = jest.fn();
});

describe('Share kit (22 features, 18): the picture', () => {
  it('is 1080 by 1920, the size of an Instagram Story and a TikTok', () => {
    expect([SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT]).toEqual([1080, 1920]);
  });

  it('breaks a title into lines that fit, and ends a long one with "…"', () => {
    expect(wrapText(measure, 'Iron Man statue', 200, 2)).toEqual(['Iron Man statue']);
    expect(wrapText(measure, 'Hot Toys Iron Man Mark 85 statue', 170, 2)).toEqual([
      'Hot Toys Iron Man',
      'Mark 85 statue',
    ]);
    const long = wrapText(measure, 'one two three four five six seven eight nine ten', 120, 2);
    expect(long).toHaveLength(2);
    expect(long[1].endsWith('…')).toBe(true);
    long.forEach(line => expect(measure(line)).toBeLessThanOrEqual(120));
    // One word wider than a line is cut, not left to run off the picture
    const word = wrapText(measure, 'Supercalifragilisticexpialidocious', 100, 2);
    word.forEach(line => expect(measure(line)).toBeLessThanOrEqual(100));
    expect(wrapText(measure, '   ', 100, 2)).toEqual([]);
  });

  it('cuts a photo to fill the frame without stretching it', () => {
    expect(coverCrop(1600, 800, 780, 780)).toEqual({ sx: 400, sy: 0, sw: 800, sh: 800 });
    expect(coverCrop(800, 1600, 780, 780)).toEqual({ sx: 0, sy: 400, sw: 800, sh: 800 });
    expect(coverCrop(1000, 1000, 780, 780)).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 1000 });
  });

  it('names the file after the listing', () => {
    expect(shareFileName('Hot Toys: Iron Man (Mark 85)')).toBe(
      'capeswap-hot-toys-iron-man-mark-85.jpg'
    );
    expect(shareFileName('')).toBe('capeswap-listing.jpg');
  });

  it('reads the price and the main photo from the listing', () => {
    const intl = { formatNumber: (n, o) => `$${n.toFixed(o.maximumFractionDigits)}` };
    expect(sharePriceText(intl, new Money(25000, 'USD'))).toBe('$250');
    expect(sharePriceText(intl, null)).toBe('');
    expect(sharePriceText(intl, { amount: 5 })).toBe('');
    const listing = {
      images: [
        {
          attributes: {
            variants: { 'scaled-large': { url: 'large' }, 'scaled-medium': { url: 'm' } },
          },
        },
        { attributes: { variants: { 'scaled-large': { url: 'second' } } } },
      ],
    };
    expect(sharePhotoUrlOf(listing)).toBe('large');
    expect(sharePhotoUrlOf({ images: [] })).toBeNull();
  });

  it('draws the logo, the photo, the title, the price and capeswap.com', () => {
    const written = [];
    const ctx = {
      save: jest.fn(),
      restore: jest.fn(),
      translate: jest.fn(),
      rotate: jest.fn(),
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      arcTo: jest.fn(),
      closePath: jest.fn(),
      clip: jest.fn(),
      fill: jest.fn(),
      stroke: jest.fn(),
      fillRect: jest.fn(),
      drawImage: jest.fn(),
      measureText: text => ({ width: text.length * 20 }),
      fillText: (text, x, y) => written.push({ text, x, y }),
    };
    const photo = { width: 1600, height: 800 };
    drawShareImage(ctx, {
      photo,
      title: 'Iron Man statue',
      price: '$250',
      site: 'capeswap.com',
      wordmark: 'CAPESWAP',
    });
    expect(written.map(w => w.text)).toEqual([
      'CAPESWAP',
      'Iron Man statue',
      '$250',
      'capeswap.com',
    ]);
    expect(ctx.drawImage).toHaveBeenCalledWith(photo, 400, 0, 800, 800, 150, 455, 780, 780);
    // Everything stays clear of the top and bottom strips the apps cover
    written.slice(1).forEach(w => {
      expect(w.y).toBeGreaterThan(250);
      expect(w.y).toBeLessThan(1700);
    });
  });
});

describe('Share kit: the Share button on a listing', () => {
  it('opens a window with the picture, Download image and Copy link', async () => {
    const user = userEvent.setup();
    const makeImage = jest.fn(() => Promise.resolve(picture()));
    render(kit({ makeImage }), { messages, withPortals: true });
    await user.click(screen.getByRole('button', { name: 'Share this listing' }));
    expect(makeImage).toHaveBeenCalledWith({
      photoUrl: 'https://sharetribe.imgix.net/photo.jpg',
      title: 'Iron Man statue',
      price: '$250',
      site: 'capeswap.com',
      wordmark: 'CAPESWAP',
    });
    const image = await screen.findByRole('img', {
      name: /Iron Man statue, \$250 and capeswap.com/,
    });
    expect(image).toHaveAttribute('src', 'blob:capeswap-picture');
    const download = screen.getByRole('link', { name: 'Download image' });
    expect(download).toHaveAttribute('download', 'capeswap-iron-man.jpg');
    expect(download).toHaveAttribute('href', 'blob:capeswap-picture');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    // This browser has no share sheet for pictures, so no Share button
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it('offers Share where the browser can hand a picture to its share sheet', async () => {
    const user = userEvent.setup();
    const share = jest.fn(() => Promise.resolve());
    const file = new window.File(['picture'], 'capeswap-iron-man.jpg', { type: 'image/jpeg' });
    Object.defineProperty(window.navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(window.navigator, 'canShare', {
      value: data => !!data.files,
      configurable: true,
    });
    const makeImage = () => Promise.resolve({ ...picture(), file });
    render(kit({ makeImage }), { messages, withPortals: true });
    await user.click(screen.getByRole('button', { name: 'Share this listing' }));
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledWith({
      files: [file],
      title: 'Iron Man statue',
      text: 'Iron Man statue, $250 on CapeSwap',
      url: 'https://capeswap.com/l/iron-man-statue/123',
    });
    delete window.navigator.share;
    delete window.navigator.canShare;
  });

  it('says so when the picture could not be made, and still offers the link', async () => {
    const user = userEvent.setup();
    const makeImage = () => Promise.reject(new Error('photo-failed'));
    render(kit({ makeImage }), { messages, withPortals: true });
    await user.click(screen.getByRole('button', { name: 'Share this listing' }));
    expect(await screen.findByText(/We couldn't make the picture/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Download image' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });

  it('shows nothing while the feature is off', () => {
    const { container } = render(kit(), {
      messages,
      initialState: { capeswapFeatures22: { switches: { shareKit: false } } },
    });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Share kit: the price in link previews', () => {
  const tags = async props => {
    const context = {};
    render(
      <HelmetProvider context={context}>
        <SharePreviewTags {...props} />
      </HelmetProvider>,
      { messages }
    );
    await waitFor(() =>
      expect(document.head.querySelector('meta[name="twitter:data1"]')).not.toBeNull()
    );
    const read = selector => document.head.querySelector(selector)?.getAttribute('content');
    return {
      amount: read('meta[property="product:price:amount"]'),
      currency: read('meta[property="product:price:currency"]'),
      availability: read('meta[property="product:availability"]'),
      label: read('meta[name="twitter:label1"]'),
      data: read('meta[name="twitter:data1"]'),
    };
  };

  it('adds the price and the stock', async () => {
    expect(
      await tags({ price: new Money(25000, 'USD'), formattedPrice: '$250', inStock: false })
    ).toEqual({
      amount: '250.00',
      currency: 'USD',
      availability: 'out of stock',
      label: 'Price',
      data: '$250',
    });
  });
});
