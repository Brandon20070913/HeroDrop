/**
 * CapeSwap new 12, feature 9: photos inside "Report a problem".
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import DisputeModal from '../../containers/TransactionPage/DisputeModal/DisputeModal';
import DisputePhotosCard from '../../containers/CapeSwapReviewPage/DisputePhotosCard';
import { prepareProofPhoto } from '../../util/capeswapPhotos';
import DisputePhotos from './DisputePhotos';

jest.mock('../../util/capeswapPhotos', () => {
  const actual = jest.requireActual('../../util/capeswapPhotos');
  return {
    ...actual,
    // The real one draws on a canvas, which the test page doesn't have
    prepareProofPhoto: jest.fn(),
  };
});

const { screen, userEvent, waitFor, fireEvent } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const on = {
  initialState: { capeswapNew12: { switches: { disputePhotos: true } } },
  messages,
};
const reply = body => ({ ok: true, status: 200, json: async () => body });
const photo = n => ({ addedAt: '2026-12-18T15:00:00Z', url: `https://x.test/${n}.jpg` });
const jpeg = name => new File([new Uint8Array([0xff, 0xd8, 0xff])], name, { type: 'image/jpeg' });

beforeAll(() => {
  const root = document.createElement('div');
  root.id = 'portal-root';
  document.body.appendChild(root);
});
beforeEach(() => {
  // The test settings clear mock answers before every test
  prepareProofPhoto.mockImplementation(async file => ({ file }));
});
afterEach(() => {
  delete window.fetch;
});

describe('Photos in "Report a problem"', () => {
  it('shows nothing and asks nothing while the feature is off', () => {
    window.fetch = jest.fn();
    render(<DisputePhotos transactionId={TX} />, { messages });
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.queryByText('Add photos')).not.toBeInTheDocument();
  });

  it('sends several photos one at a time and shows them', async () => {
    const sent = [];
    let saved = [];
    window.fetch = jest.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        sent.push(url);
        saved = [...saved, photo(saved.length + 1)];
      }
      return reply({ ok: true, canAdd: true, max: 6, photos: saved });
    });
    const counts = [];
    render(<DisputePhotos transactionId={TX} onCountChange={n => counts.push(n)} />, on);

    const input = await screen.findByLabelText('Add photos');
    expect(input).toHaveAttribute('multiple');
    expect(screen.getByText(/Only you and our team can see them/)).toBeInTheDocument();

    fireEvent.change(input, { target: { files: [jpeg('a.jpg'), jpeg('b.jpg')] } });
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2));
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain(`/api/capeswap/dispute-photos?transactionId=${TX}`);
    expect(screen.getByRole('img', { name: 'Your photo 2' })).toHaveAttribute(
      'src',
      'https://x.test/2.jpg'
    );
    expect(screen.getByText('2 of 6 photos added.')).toBeInTheDocument();
    expect(screen.getByLabelText('Add more photos')).toBeInTheDocument();
    expect(counts[counts.length - 1]).toBe(2);
  });

  it('leaves out the photos past the limit and says so', async () => {
    let saved = [1, 2, 3, 4, 5].map(photo);
    window.fetch = jest.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        saved = [...saved, photo(6)];
        return reply({ ok: true, canAdd: false, max: 6, photos: saved });
      }
      return reply({ ok: true, canAdd: true, max: 6, photos: saved });
    });
    render(<DisputePhotos transactionId={TX} />, on);
    const input = await screen.findByLabelText('Add more photos');
    fireEvent.change(input, { target: { files: [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')] } });
    expect(
      await screen.findByText('Only 6 photos fit, so 2 photos were left out.')
    ).toBeInTheDocument();
    expect(window.fetch.mock.calls.filter(([, o]) => o?.method === 'POST')).toHaveLength(1);
    // Full now: no more button
    expect(screen.queryByLabelText('Add more photos')).not.toBeInTheDocument();
  });

  it('says what went wrong when a photo is turned away', async () => {
    window.fetch = jest.fn(async (url, options = {}) =>
      options.method === 'POST'
        ? { ok: false, status: 409, json: async () => ({ ok: false, error: 'conflict' }) }
        : reply({ ok: true, canAdd: true, max: 6, photos: [] })
    );
    render(<DisputePhotos transactionId={TX} />, on);
    fireEvent.change(await screen.findByLabelText('Add photos'), {
      target: { files: [jpeg('a.jpg')] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Photos can't be added to this order now."
    );
  });

  it('shows nothing when there are no photos and none can be added', async () => {
    window.fetch = jest.fn(async () => reply({ ok: true, canAdd: false, max: 6, photos: [] }));
    const { container } = render(<DisputePhotos transactionId={TX} />, on);
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('The dispute form with photos', () => {
  const modal = (extra = {}) => (
    <DisputeModal
      id="DisputeModal"
      isOpen
      orderId={TX}
      onCloseModal={() => {}}
      onManageDisableScrolling={() => {}}
      onDisputeOrder={() => {}}
      {...extra}
    />
  );

  it('keeps the old "this form can\'t take photos" line while off', () => {
    window.fetch = jest.fn();
    render(modal(), { messages });
    expect(screen.getByText(/This form can't take photos/)).toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('takes photos while on, and the sent message says they went with it', async () => {
    window.fetch = jest.fn(async () =>
      reply({ ok: true, canAdd: true, max: 6, photos: [photo(1), photo(2)] })
    );
    const { rerender } = render(modal(), on);
    expect(screen.getByText(/Add photos below, or email them to/)).toBeInTheDocument();
    expect(await screen.findByText('2 of 6 photos added.')).toBeInTheDocument();

    rerender(modal({ disputeSubmitted: true }));
    expect(screen.getByText('Your 2 photos were sent with it.')).toBeInTheDocument();
  });

  it('asks for nothing while the form is closed', () => {
    window.fetch = jest.fn();
    render(modal({ isOpen: false }), on);
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

describe('The admin card', () => {
  it('finds the order ID in a pasted link and shows its photos', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(async () =>
      reply({ ok: true, canAdd: false, max: 6, photos: [photo(1)] })
    );
    render(<DisputePhotosCard />, on);
    await user.type(
      screen.getByLabelText('Order link or ID'),
      `https://console.example.com/transactions/${TX}?tab=x`
    );
    await user.click(screen.getByRole('button', { name: 'Show photos' }));
    expect(await screen.findByRole('img', { name: 'Photo 1 from the buyer' })).toHaveAttribute(
      'src',
      'https://x.test/1.jpg'
    );
    expect(window.fetch.mock.calls[0][0]).toContain(`dispute-photos?transactionId=${TX}`);
  });

  it('says when the text has no order ID, without asking the server', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn();
    render(<DisputePhotosCard />, on);
    await user.type(screen.getByLabelText('Order link or ID'), 'hello');
    await user.click(screen.getByRole('button', { name: 'Show photos' }));
    expect(screen.getByText("That doesn't look like an order link or ID.")).toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('is not on the admin page while the feature is off', () => {
    render(<DisputePhotosCard />, { messages });
    expect(screen.queryByText('Photos sent with a report')).not.toBeInTheDocument();
  });
});
