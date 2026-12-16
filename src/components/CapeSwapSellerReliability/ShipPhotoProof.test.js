import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import { prepareProofPhoto } from '../../util/capeswapPhotos';
import ShipPhotoProof from './ShipPhotoProof';

// Getting the photo ready needs a real browser's canvas: here it hands the file back
jest.mock('../../util/capeswapPhotos', () => ({
  ...jest.requireActual('../../util/capeswapPhotos'),
  prepareProofPhoto: jest.fn(),
}));

const { screen, fireEvent } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const KEY = `ship-proof/${'a'.repeat(32)}.jpg`;
const lineItems = [{ code: 'line-item/item', lineTotal: { amount: 35000, currency: 'USD' } }];
const props = (role, extra = {}) => ({
  transactionId: { uuid: TX },
  transactionRole: role,
  waitsToShip: true,
  lineItems,
  protectedData: { deliveryMethod: 'shipping' },
  metadata: {},
  ...extra,
});
const on = {
  initialState: { capeswapSellerReliability: { switches: { shipPhotoProof: true } } },
  messages,
};
const answer = body => ({ ok: true, status: 200, json: async () => body });

afterEach(() => {
  delete window.fetch;
});

describe('Seller reliability, Build 3: photo proof before shipping', () => {
  it('shows nothing while the build is off, or under $300', () => {
    window.fetch = jest.fn();
    render(<ShipPhotoProof {...props('provider')} />, { messages });
    render(
      <ShipPhotoProof
        {...props('provider', {
          lineItems: [{ code: 'line-item/item', lineTotal: { amount: 30000 } }],
        })}
      />,
      on
    );
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.queryByText(/Code:/)).not.toBeInTheDocument();
  });

  it('gives the seller the code and the photo button', async () => {
    window.fetch = jest.fn(async () =>
      answer({ ok: true, needed: true, code: 'K7QXM', photo: null })
    );
    render(<ShipPhotoProof {...props('provider')} />, on);
    expect(await screen.findByText('K7QXM', { selector: 'strong' })).toBeInTheDocument();
    // The three steps, with the example picture showing the seller's own code
    expect(screen.getByText('Write this code on paper.')).toBeInTheDocument();
    expect(screen.getByText('Put the paper next to the item.')).toBeInTheDocument();
    expect(screen.getByText('Take the photo.')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Example: the item with the code written on paper next to it',
      })
    ).toHaveTextContent('K7QXM');
    expect(
      screen.getByText(
        'This order is over $300. Before you mark it shipped, take one photo of the item next to this code.'
      )
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Add the photo')).toHaveAttribute('type', 'file');
  });

  it("tells the seller why the AI check didn't take the photo, in Photo proof's words", async () => {
    // The test settings clear mocks before every test
    prepareProofPhoto.mockImplementation(async file => ({ file }));
    const sent = [];
    window.fetch = jest.fn(async (url, options) => {
      if (options?.method === 'POST') {
        sent.push(url);
        return {
          ok: false,
          status: 422,
          json: async () => ({
            ok: false,
            error: sent.length === 1 ? 'mismatch' : 'unreadable',
            code: 'K7QXM',
          }),
        };
      }
      return answer({ ok: true, needed: true, code: 'K7QXM', photo: null });
    });
    render(<ShipPhotoProof {...props('provider')} />, on);
    const input = await screen.findByLabelText('Add the photo');
    const photo = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });

    fireEvent.change(input, { target: { files: [photo] } });
    expect(
      await screen.findByText("That code doesn't match. Your code is K7QXM.")
    ).toBeInTheDocument();

    fireEvent.change(input, { target: { files: [photo] } });
    expect(
      await screen.findByText("We couldn't read the code. Try a closer photo with more light.")
    ).toBeInTheDocument();
    expect(sent).toHaveLength(2);
    // Not saved: still the button to add it
    expect(screen.getByLabelText('Add the photo')).toBeInTheDocument();
  });

  it('shows the buyer the photo, labeled "Photo taken before shipping"', async () => {
    window.fetch = jest.fn(async () =>
      answer({
        ok: true,
        needed: true,
        photo: { takenAt: '2026-12-18T15:00:00Z', code: 'K7QX2M', url: 'https://x.test/p.jpg' },
      })
    );
    render(
      <ShipPhotoProof
        {...props('customer', {
          metadata: { capeswapShipPhoto: { photoKey: KEY, code: 'K7QX2M', takenAt: 'x' } },
        })}
      />,
      on
    );
    expect(await screen.findByText('Photo taken before shipping')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://x.test/p.jpg');
    expect(screen.getByText('Taken Dec 18, with code K7QX2M')).toBeInTheDocument();
    expect(screen.queryByText('Add the photo')).not.toBeInTheDocument();
  });
});
